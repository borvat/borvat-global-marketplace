import { test } from "node:test";
import assert from "node:assert/strict";
import {
  attributeDelay,
  countTierParcels,
  previousCalendarQuarter,
  priorQuarterVolume,
  quoteTierPrice,
  renderPackingList,
  renderLabelDocument,
  ShippingDesk,
  weeklyInvoice,
  FakeSendcloudAdapter,
  validateShippingOption,
  type ShippingOrder,
} from "../src/lib/shipping/domain.ts";

const order: ShippingOrder = {
  orderId: "daily-a",
  orderNumber: "BV-2026-001",
  seller: { storeId: "store-a", storeName: "Shop A", senderAddress: "Test street, NL" },
  option: "borvat_arranged_from_seller",
  stockLocation: "seller",
  buyerCountry: "NL",
  items: [{ sku: "A-1", title: "Lamp", quantity: 2, weightGrams: 370 }],
  contractPriceCentsExVat: 490,
  purchaseValueCents: 1900,
};
const request = { order, documentChoice: "label_only" as const, previousQuarterParcels: 6000 };
const record = {
  parcelId: "SIM-A",
  option: order.option,
  handedOver: true,
  evidence: "dropoff_receipt" as const,
  cancelled: false,
  unusedLabel: false,
  isReturn: false,
};

test("a return label is charged once per return case, never per click", () => {
  const desk = new ShippingDesk();
  const first = desk.createReturn(order, 100);
  const retry = desk.createReturn(structuredClone(order), 100);
  assert.deepEqual(retry, first);
  assert.equal(desk.chargeLines().length, 1);
  const other = desk.createReturn(order, 100, "R-2");
  assert.notEqual(other.trackingNumber, first.trackingNumber);
  assert.equal(desk.chargeLines().length, 2);
  assert.throws(() => desk.createReturn({ ...order, purchaseValueCents: 33 }, 100), /conflict/);
});

test("replay verifies scope, items, destination, quarter and documents before disclosing a label", () => {
  const desk = new ShippingDesk();
  const issued = desk.confirm(request);
  for (const changed of [
    { ...request, order: { ...order, seller: { ...order.seller, storeId: "store-b" } } },
    { ...request, order: { ...order, buyerCountry: "BE" } },
    {
      ...request,
      order: { ...order, items: order.items.map((item) => ({ ...item, quantity: 3 })) },
    },
    { ...request, previousQuarterParcels: 20 },
    { ...request, documentChoice: "label_and_packing_list" as const },
  ])
    assert.throws(() => desk.confirm(changed), /conflict|scope/);
  assert.ok(Object.isFrozen(issued));
  assert.ok(Object.isFrozen(desk.chargeLines()[0]));
  assert.equal(desk.reprint(order.orderId).trackingNumber, issued.trackingNumber);
  assert.doesNotMatch(JSON.stringify(issued), /contractPrice|marginCents/);
});

test("the simulation never calls a real adapter and rejects invalid quantities or unknown options", () => {
  let calls = 0;
  const fake = new FakeSendcloudAdapter();
  assert.throws(
    () =>
      new ShippingDesk({
        name: "not-a-fake",
        realCarrier: true,
        createLabel(req) {
          calls++;
          return fake.createLabel(req);
        },
        cancelLabel: () => fake.cancelLabel(),
        track: () => fake.track(),
      }).confirm(request),
    /simulation_only/,
  );
  assert.equal(calls, 0);
  for (const quantity of [Number.NaN, 1.5, Number.MAX_SAFE_INTEGER])
    assert.ok(
      validateShippingOption({ ...order, items: [{ ...order.items[0], quantity }] }).length,
    );
  assert.ok(validateShippingOption({ ...order, option: "unknown" as never }).length);
  assert.ok(validateShippingOption({ ...order, buyerCountry: "XX" }).length);
  assert.throws(() => new ShippingDesk().confirm({ ...request, documentChoice: "other" as never }));
  assert.throws(() => quoteTierPrice(Number.MAX_SAFE_INTEGER, 3));
  assert.throws(() => weeklyInvoice([{ orderId: "A", centsExVat: -1, kind: "label" }], 21));
  assert.throws(() => weeklyInvoice([], Number.NaN));
});

test("quarter boundaries follow Amsterdam and invalid carrier proof cannot promote a tier", () => {
  assert.deepEqual(previousCalendarQuarter(new Date("2026-03-31T22:00:00Z")), {
    label: "2026-Q1",
    start: "2025-12-31T23:00:00.000Z",
    end: "2026-03-31T22:00:00.000Z",
  });
  assert.equal(
    countTierParcels([
      { ...record, parcelId: " " },
      { ...record, evidence: "unverified" as never },
      { ...record, option: "unknown" as never },
    ]),
    0,
  );
  assert.equal(countTierParcels([record, { ...record, cancelled: true }]), 0);
});

test("proof instants account for offsets, show the actual winning evidence and hold missing proof for review", () => {
  const evidence = {
    handedOverAt: "2026-12-18T10:00:00Z",
    deadlineAt: "2026-12-18T16:00:00Z",
    promisedDeliveryAt: "2026-12-19T16:00:00Z",
    deliveredAt: "2026-12-21T16:00:00Z",
  };
  const timely = attributeDelay(order.option, {
    ...evidence,
    firstCarrierAcceptanceScanAt: "2026-12-19T08:00:00Z",
    dropoffReceiptAt: "2026-12-18T16:45:00+01:00",
  });
  assert.equal(timely.responsible, "carrier");
  assert.equal(timely.evidence, "dropoff_receipt");
  assert.equal(timely.deductFromSeller, false);
  assert.equal(attributeDelay(order.option, evidence).deductFromSeller, false);
  assert.throws(() =>
    attributeDelay(order.option, {
      ...evidence,
      firstCarrierAcceptanceScanAt: "2026-02-31T00:00:00Z",
    }),
  );
});

test("printable forms cannot insert markup, tracking pixels, contacts from raw links or untrusted SVG", () => {
  const altered = {
    ...order,
    seller: {
      ...order.seller,
      storeName: "A <b>name</b>",
      logoUrl: "https://other.invalid/tracking-pixel.png",
    },
    items: [{ ...order.items[0], title: "<b>One</b>", imageUrl: "data:text/html,private" }],
  };
  const html = renderPackingList(altered, "SIM-1");
  assert.doesNotMatch(html, /<b>|src="https:|data:text|tracking-pixel/);
  assert.match(html, /&lt;b&gt;One/);
  assert.throws(() => renderPackingList({ ...order, orderNumber: 'BVT" unsafe="1' }, "SIM-1"));
  assert.throws(() =>
    renderLabelDocument(
      {
        orderId: order.orderId,
        sender: order.seller,
        destinationCountry: "NL",
        weightGrams: 200,
        service: "test",
      },
      'SIM-1"><b>unverified</b>',
    ),
  );
});

test("quarter includes the first handover exactly once and isolates company, shop and clocks", () => {
  const scope = { storeId: "store-a", companyId: "legal-a" };
  const shipment = { ...scope, ...record, handedOverAt: "2026-03-31T22:00:00Z" };
  const rows = [
    shipment,
    {
      ...shipment,
      evidence: "carrier_acceptance_scan" as const,
      handedOverAt: "2026-04-01T04:20:00Z",
    },
    { ...shipment, parcelId: "b", companyId: "legal-b" },
    { ...shipment, parcelId: "c", storeId: "store-b" },
    { ...shipment, parcelId: "d", handedOverAt: "2026-06-30T22:00:00Z" },
    { ...shipment, parcelId: "e", handedOverAt: "2026-03-31T21:59:59Z" },
    { ...shipment, parcelId: "e", handedOverAt: "2026-04-02T03:00:00Z" },
    { ...shipment, parcelId: "f", isReturn: true },
    { ...shipment, parcelId: "g", unusedLabel: true },
    { ...shipment, parcelId: "h", option: "seller_self_ship" as const },
    { ...shipment, parcelId: "i", evidence: null },
    { ...shipment, parcelId: "j", handedOverAt: "2026-06-30T21:59:59.999Z" },
  ];
  const now = new Date("2026-07-01T00:00:00+02:00");
  const cycle = priorQuarterVolume(rows, scope, now);
  assert.equal(cycle.parcels, 2);
  assert.deepEqual(priorQuarterVolume(rows.reverse(), scope, now), cycle);
  assert.equal(cycle.period.label, "2026-Q2");
  assert.equal(cycle.tier, 1);
  assert.equal(
    priorQuarterVolume([], scope, new Date("2026-12-31T23:00:00Z")).period.label,
    "2026-Q4",
  );
});

test("weekly draft refuses a repeated line but keeps separate return cases and rounds tax once", () => {
  const desk = new ShippingDesk();
  desk.confirm(request);
  desk.createReturn(order, 6000, "R-1");
  desk.createReturn(order, 6000, "R-2");
  const lines = desk.chargeLines();
  assert.throws(() => weeklyInvoice([...lines, lines[1]], 21), /duplicate_invoice_line/);
  const statement = weeklyInvoice(lines, 21);
  assert.deepEqual(
    [statement.subtotalCentsExVat, statement.vatCents, statement.totalCentsIncVat],
    [1560, 328, 1888],
  );
  assert.throws(() => weeklyInvoice([{ ...lines[0], centsExVat: Number.MAX_SAFE_INTEGER }], 21));
});
