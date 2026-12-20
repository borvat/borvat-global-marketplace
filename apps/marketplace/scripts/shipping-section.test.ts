import assert from "node:assert/strict";
import test from "node:test";
import {
  ShippingDesk,
  attributeDelay,
  countTierParcels,
  lossDamageClaim,
  previousCalendarQuarter,
  quoteTierPrice,
  validateShippingOption,
  weeklyInvoice,
  type ShippingOrder,
} from "../src/lib/shipping/domain";

const seller = {
  storeId: "store-1",
  storeName: "Demo Store B.V.",
  senderAddress: "Teststraat 1, 7311 AA Apeldoorn",
  logoUrl: "https://example.invalid/store-logo.png",
};
const base: ShippingOrder = {
  orderId: "order-1",
  orderNumber: "BVT-TEST-1",
  seller,
  buyerCountry: "NL",
  items: [
    {
      sku: "SKU-1",
      title: "Kettle",
      quantity: 2,
      imageUrl: "https://example.invalid/kettle.jpg",
      weightGrams: 900,
    },
  ],
  stockLocation: "seller",
  option: "borvat_arranged_from_seller",
  contractPriceCentsExVat: 480,
  purchaseValueCents: 1200,
};

test("three options validate stock location and self-ship country days", () => {
  assert.deepEqual(validateShippingOption(base), []);
  assert.ok(validateShippingOption({ ...base, option: "borvat_warehouse_pack_ship" }).length);
  assert.deepEqual(
    validateShippingOption({
      ...base,
      option: "borvat_warehouse_pack_ship",
      stockLocation: "borvat_warehouse",
    }),
    [],
  );
  assert.ok(validateShippingOption({ ...base, option: "seller_self_ship" }).length);
  assert.deepEqual(
    validateShippingOption({
      ...base,
      option: "seller_self_ship",
      selfShipDaysByCountry: { NL: 1, BE: 2, DE: 2, FR: 2 },
    }),
    [],
  );
});

test("tiers use previous-quarter parcels and fixed margins ex VAT", () => {
  assert.equal(quoteTierPrice(320, 0).sellerPriceCentsExVat, 470);
  assert.equal(quoteTierPrice(480, 3000).sellerPriceCentsExVat, 630);
  assert.equal(quoteTierPrice(560, 3001).sellerPriceCentsExVat, 650);
  assert.equal(quoteTierPrice(480, 6000).sellerPriceCentsExVat, 510);
  assert.equal(previousCalendarQuarter(new Date("2026-12-18T00:00:00Z")).label, "2026-Q3");
});

test("tier counting only actual BORVAT-handed parcels once", () => {
  const parcels = [
    {
      parcelId: "a",
      option: "borvat_arranged_from_seller" as const,
      handedOver: true,
      evidence: "carrier_acceptance_scan" as const,
      cancelled: false,
      unusedLabel: false,
      isReturn: false,
    },
    {
      parcelId: "a",
      option: "borvat_arranged_from_seller" as const,
      handedOver: true,
      evidence: "dropoff_receipt" as const,
      cancelled: false,
      unusedLabel: false,
      isReturn: false,
    },
    {
      parcelId: "b",
      option: "borvat_arranged_from_seller" as const,
      handedOver: false,
      evidence: null,
      cancelled: false,
      unusedLabel: true,
      isReturn: false,
    },
    {
      parcelId: "c",
      option: "seller_self_ship" as const,
      handedOver: true,
      evidence: "carrier_acceptance_scan" as const,
      cancelled: false,
      unusedLabel: false,
      isReturn: false,
    },
    {
      parcelId: "d",
      option: "borvat_arranged_from_seller" as const,
      handedOver: true,
      evidence: "carrier_acceptance_scan" as const,
      cancelled: false,
      unusedLabel: false,
      isReturn: true,
    },
  ];
  assert.equal(countTierParcels(parcels), 1);
});

test("single confirm requires document choice; label and packing list carry logos contents image barcode", () => {
  const desk = new ShippingDesk();
  assert.throws(
    () => desk.confirm({ order: base, previousQuarterParcels: 10 }),
    /document_choice_required/,
  );
  const confirmed = desk.confirm({
    order: base,
    documentChoice: "label_and_packing_list",
    previousQuarterParcels: 10,
  });
  assert.equal(confirmed.chargeCentsExVat, 630);
  assert.match(confirmed.labelDocument!, /BOR<span/);
  assert.match(confirmed.labelDocument!, /Demo Store B\.V\./);
  assert.match(confirmed.packingList!, /Kettle/);
  assert.match(confirmed.packingList!, /kettle\.jpg/);
  assert.match(confirmed.packingList!, /BVT-TEST-1/);
  assert.match(confirmed.packingList!, /barcode/);
  assert.equal(confirmed.realCarrier, false);
});

test("reprint and retry are idempotent with one charge", () => {
  const desk = new ShippingDesk();
  const first = desk.confirm({
    order: base,
    documentChoice: "label_only",
    previousQuarterParcels: 10,
  });
  const retry = desk.confirm({
    order: base,
    documentChoice: "label_only",
    previousQuarterParcels: 10,
  });
  const reprint = desk.reprint(base.orderId);
  assert.equal(retry.trackingNumber, first.trackingNumber);
  assert.equal(reprint.trackingNumber, first.trackingNumber);
  assert.equal(desk.chargeLines().length, 1);
});

test("bulk confirm reports partial failure and self-ship has no BORVAT label fee", () => {
  const desk = new ShippingDesk();
  const self: ShippingOrder = {
    ...base,
    orderId: "order-2",
    option: "seller_self_ship",
    selfShipDaysByCountry: { NL: 1 },
  };
  const results = desk.confirmBulk([
    { order: base, documentChoice: "label_only", previousQuarterParcels: 10 },
    {
      order: self,
      selfShipCarrier: "PostNL",
      selfShipTrackingNumber: "3SSELF",
      previousQuarterParcels: 10,
    },
    { order: { ...base, orderId: "order-3" }, previousQuarterParcels: 10 },
  ]);
  assert.equal(results.filter((r) => r.ok).length, 2);
  assert.equal(results.filter((r) => !r.ok).length, 1);
  const selfResult = results[1];
  assert.ok(selfResult.ok);
  if (selfResult.ok) {
    assert.equal(selfResult.confirmation.chargeCentsExVat, 0);
    assert.equal(selfResult.confirmation.labelDocument, null);
  }
});

test("weekly invoice lines ex VAT, VAT on total", () => {
  const invoice = weeklyInvoice(
    [
      { orderId: "a", centsExVat: 630, kind: "label" },
      { orderId: "b", centsExVat: 630, kind: "return_label" },
    ],
    21,
  );
  assert.equal(invoice.subtotalCentsExVat, 1260);
  assert.equal(invoice.vatCents, 265);
  assert.equal(invoice.totalCentsIncVat, 1525);
});

test("delay responsibility splits at acceptance scan or dropoff receipt", () => {
  const evidence = {
    handedOverAt: "2026-12-18T10:00:00Z",
    deadlineAt: "2026-12-18T16:00:00Z",
    promisedDeliveryAt: "2026-12-19T16:00:00Z",
    deliveredAt: "2026-12-21T16:00:00Z",
  };
  assert.equal(
    attributeDelay("borvat_arranged_from_seller", {
      ...evidence,
      firstCarrierAcceptanceScanAt: "2026-12-18T12:00:00Z",
    }).responsible,
    "carrier",
  );
  const receipt = attributeDelay("borvat_arranged_from_seller", {
    ...evidence,
    firstCarrierAcceptanceScanAt: "2026-12-19T12:00:00Z",
    dropoffReceiptAt: null,
  });
  // Late scan without receipt cannot prove on-time handover.
  assert.equal(receipt.responsible, "seller");
  const withReceipt = attributeDelay("borvat_arranged_from_seller", {
    ...evidence,
    firstCarrierAcceptanceScanAt: null,
    dropoffReceiptAt: "2026-12-18T12:00:00Z",
  });
  assert.equal(withReceipt.responsible, "carrier");
  assert.equal(withReceipt.deductFromSeller, false);
});

test("returns and loss/damage follow label issuer at purchase value", () => {
  const desk = new ShippingDesk();
  const ret = desk.createReturn(base, 10);
  assert.equal(ret.responsible, "borvat");
  assert.equal(ret.chargeCentsExVat, 630);
  const selfRet = desk.createReturn(
    { ...base, option: "seller_self_ship", selfShipDaysByCountry: { NL: 1 } },
    10,
  );
  assert.equal(selfRet.responsible, "seller");
  assert.equal(selfRet.chargeCentsExVat, 0);
  assert.equal(lossDamageClaim(base).compensationCents, 1200);
  assert.equal(lossDamageClaim(base).compensationBasis, "purchase_value");
});
