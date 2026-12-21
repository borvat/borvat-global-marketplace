import { test } from "node:test";
import assert from "node:assert/strict";
import { isolatedCommerceRequestStatus } from "../src/lib/commercial/runtime-mode";
import { readRecentBuyerOrders, buyerOrderStatus } from "../src/lib/buyer-account";
import { STATUS_LABEL } from "../src/lib/order-status";
import { createRootRoute, createRouter, createMemoryHistory } from "@tanstack/react-router";
import { createTanStackBuyerNavigation } from "../src/lib/commercial/tanstack-navigation";

test("real router adapter rejects protocol, authority and browser-normalized authority escapes", () => {
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ["/discover"] }),
  });
  const navigation = createTanStackBuyerNavigation(router);
  for (const href of [
    "https://example.test",
    "//example.test",
    "/\\example.test",
    "/\n/example.test",
    "javascript:alert(1)",
  ])
    assert.throws(() => navigation.navigate(href), /Only local/);
  assert.equal(router.history.location.href, "/discover");
});

test("isolated document surface permits buyer paths and rejects operational/API routes", () => {
  for (const path of ["/", "/discover", "/product/prd_001", "/cart", "/requests", "/workbench"])
    for (const method of ["GET", "HEAD"])
      assert.equal(isolatedCommerceRequestStatus(method, path), 200);
  for (const path of [
    "/account",
    "/checkout",
    "/seller/orders",
    "/admin/users",
    "/.mcp/list-tools",
    "/unknown",
  ])
    assert.equal(isolatedCommerceRequestStatus("GET", path), 404);
});

test("isolated server never dispatches write methods, including email and server functions", () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
    for (const path of ["/discover", "/lovable/email/auth/webhook", "/_serverFn/test"])
      assert.equal(isolatedCommerceRequestStatus(method, path), 405);
});

test("narrow buyer reader preserves verified identity, limit and original result", async () => {
  const rows = {
    data: [
      {
        id: "synthetic-order",
        created_at: "2026-10-23T00:00:00Z",
        status: "pending",
        total_cents: 100,
      },
    ],
    error: null,
  };
  let calls = 0;
  const result = await readRecentBuyerOrders((id, limit) => {
    calls++;
    assert.equal(id, "verified-buyer");
    assert.equal(limit, 3);
    return Promise.resolve(rows);
  }, "verified-buyer");
  assert.equal(result, rows);
  assert.equal(calls, 1);
  assert.throws(() =>
    readRecentBuyerOrders(() => {
      throw Error("must not query");
    }, " "),
  );
});

test("creation is an order receipt, never evidence of payment", () => {
  assert.equal(buyerOrderStatus("new").label, "Ontvangen");
  assert.equal(STATUS_LABEL.new, "Ontvangen");
  assert.equal(buyerOrderStatus("paid").label, "Betaald");
  assert.notEqual(buyerOrderStatus("pending").label, "Betaald");
});

import {
  readSales,
  salesCsv,
  salesInterval,
  validSalesDates,
  type SalesReport,
} from "../src/lib/commercial/sales-report";

const filters = {
  seller: "demo-b",
  country: "BE" as const,
  from: "2026-03-01",
  through: "2026-03-31",
};
function salesFixture(): SalesReport {
  const totals = {
    itemsCents: 2995,
    shippingCents: 495,
    invoiceCents: 3490,
    creditCents: 0,
    creditShippingCents: 0,
    grossFeeCents: 300,
    reversedFeeCents: 0,
    netFeeCents: 300,
    residualCents: 3190,
  };
  const ids = ["1", "2"].map((n) => "BVT-TEST-00000000-0000-0000-0000-00000000000" + n);
  return {
    ...filters,
    schema: "borvat.test-sales.v1",
    simulation: true,
    currency: "EUR",
    basis: "order-created",
    timeZone: "Europe/Amsterdam",
    counts: { matched: 1, pending: 1, review: 0, cancelled: 0, unconfigured: 0 },
    totals,
    revision: "b".repeat(64),
    asOf: "2026-04-04T20:00:00.000Z",
    rows: [
      {
        ...totals,
        version: "LAB-EUR-01",
        itemsBps: 1000,
        order: ids[0],
        date: "2026-03-31",
        country: "BE",
        state: "matched",
      },
      { order: ids[1], date: "2026-03-01", country: "BE", state: "invoice" },
    ],
  };
}
test("seller date presets use the trading month even when the browser is in a different time zone", () => {
  assert.deepEqual(salesInterval(new Date("2026-03-31T22:00:00Z")), {
    from: "2026-04-01",
    through: "2026-04-30",
  });
  assert.deepEqual(salesInterval(new Date("2026-01-03T00:00:00Z"), true), {
    from: "2025-12-01",
    through: "2025-12-31",
  });
  assert.deepEqual(salesInterval(new Date("2024-03-01T10:00:00Z"), true), {
    from: "2024-02-01",
    through: "2024-02-29",
  });
  assert.equal(validSalesDates(filters), true);
  assert.equal(validSalesDates({ ...filters, from: "2026-02-29" }), false);
  assert.equal(validSalesDates({ ...filters, through: "2026-04-01" }), false);
});
test("closed CSV contract keeps amounts in cents, leaves pending values blank and excludes additional fields", () => {
  const data = readSales(salesFixture(), filters);
  const csv = salesCsv(data);
  assert.ok(csv.startsWith("\uFEFFscope;"));
  const [header, sale, pending] = csv
    .slice(1)
    .trimEnd()
    .split("\r\n")
    .map((line) => line.split(";"));
  assert.equal(header.length, 22);
  assert.equal(sale.length, 22);
  assert.equal(pending.length, 22);
  assert.equal(sale[header.indexOf("invoice_cents")], "3490");
  assert.equal(sale[header.indexOf("net_fee_cents")], "300");
  assert.equal(sale[header.indexOf("example_remainder_cents")], "3190");
  assert.equal(pending[header.indexOf("state")], "invoice");
  assert.ok(pending.slice(11).every((field) => field === ""));
  for (const seller of ["=1+1", "-2", "@example", "abc;def", "abc\n", "abc/def"]) {
    assert.throws(() => salesCsv({ ...data, seller }), /SALES_REPORT_UNAVAILABLE/);
  }
  assert.throws(
    () => salesCsv(Object.assign({}, data, { buyer: "do not export" })),
    /SALES_REPORT_UNAVAILABLE/,
  );
});
test("reports reject stale scope, mixed shops, broken arithmetic, duplicates and amounts on unverified rows", () => {
  const v = salesFixture();
  for (const wrong of [
    { seller: "demo-a" },
    { country: "NL" as const },
    { through: "2026-03-28" },
  ]) {
    assert.throws(() => readSales(v, { ...filters, ...wrong }), /SALES_REPORT_UNAVAILABLE/);
  }
  const [sale, waiting] = v.rows;
  for (const change of [
    { counts: { ...v.counts, review: 1 } },
    { totals: { ...v.totals, residualCents: 3189 } },
    { rows: [sale, { ...waiting, order: sale.order }] },
    { rows: [{ ...sale, grossFeeCents: 1 }, waiting] },
    { rows: [{ ...sale, creditCents: 1 }, waiting] },
    { rows: [sale, { ...waiting, country: "DE" }] },
    { rows: [{ ...sale, email: "unused" }, waiting] },
    { rows: [{ ...sale, date: "2026-02-28" }, waiting] },
    { rows: [sale, { ...waiting, invoiceCents: 0 }] },
    { rows: [{ ...sale, itemsCents: -1 }, waiting] },
    { schema: "revenue" },
    { simulation: false },
    { currency: "USD" },
    { asOf: "yesterday" },
  ])
    assert.throws(() => readSales({ ...v, ...change }, filters), /SALES_REPORT_UNAVAILABLE/);
});

import {
  priceTemplate,
  parsePriceFile,
  PriceFileError,
  makePriceLine,
  maxPriceFileBytes,
} from "../src/lib/commercial/price-files";

const priceShop = { seller: "shop-01", version: 3 };
const priceRows = [
  { id: "0011", sku: "009876", price: 2995, version: 4, pack: 1, seller: "shop-01" },
  { id: "2B", sku: "P-2", price: 5000, version: 8, pack: 2, seller: "shop-01" },
];
const sheetData = priceTemplate(priceShop, priceRows);
const filledSheet = sheetData.replace("29,95;", "29,95;29,85").replace("50,00;", "50.00;58.00");
const priceResult = (source: string) => parsePriceFile(source, priceShop, priceRows);
test("a European price file uses exact cents, stable identifiers and explicit sheet and item revisions", () => {
  assert.equal(sheetData[0], "\uFEFF");
  assert.ok(sheetData.includes("shop:shop-01;3;offer:0011;sku:009876;1;4;29,95;"));
  const expected = [
    { offerId: "0011", version: 4, before: 2995, after: 2985 },
    { offerId: "2B", version: 8, before: 5000, after: 5800 },
  ];
  assert.deepEqual(priceResult(filledSheet), expected);
  assert.deepEqual(
    priceResult(
      filledSheet.replace("\uFEFF", "").replaceAll("\r\n", "\n").replace("29,85", '"29,85"'),
    ),
    expected,
  );
  assert.deepEqual(priceResult(filledSheet.replace("58.00", "50")), expected.slice(0, 1));
  assert.equal(makePriceLine(priceRows[0], " 0,01 ")?.after, 1);
  assert.equal(makePriceLine(priceRows[0], "1000000.00")?.after, 100000000);
  assert.equal(makePriceLine(priceRows[1], "50,0"), null);
  assert.equal(makePriceLine(priceRows[1], ""), null);
});

test("an invalid later row in a price file rejects the full change set with a row number", () => {
  for (const value of [
    "0",
    "1e2",
    "-5",
    "7.123",
    "1.000,50",
    "+1",
    "1/2",
    "=SUM(10,5)",
    "€2",
    "1000000.01",
  ]) {
    assert.throws(
      () => priceResult(filledSheet.replace("58.00", value)),
      (e) => e instanceof PriceFileError && e.kind === "number" && e.row === 3,
    );
  }
  for (const [k, v] of [
    ["P-2", "OTHER"],
    [";2;8;", ";7;8;"],
    [";2;8;", ";2;9;"],
    ["50.00", "49,99"],
    ["2B", "0011"],
    ["shop-01", "shop-02"],
    [";3;offer", ";5;offer"],
  ]) {
    assert.throws(
      () => priceResult(filledSheet.replace(k, v)),
      (e) => e instanceof PriceFileError && e.kind === "outdated",
    );
  }
  assert.throws(
    () => priceResult(filledSheet + filledSheet.split("\r\n")[1]),
    (e) => e instanceof PriceFileError && e.row === 4,
  );
});

test("a template is a local price-only file with no descriptive fields, unknown columns or ambiguous formatting", () => {
  for (const file of [
    filledSheet.replace("new_eur", "new_usd"),
    filledSheet.replace("58.00", "58.00;check"),
    filledSheet.replace("58.00", '"3,15'),
    "",
    sheetData,
    sheetData.replace("29,95;", "29,95;29.95"),
    filledSheet + "\n",
  ]) {
    assert.throws(() => priceResult(file), PriceFileError);
  }
  assert.throws(() => priceResult("x".repeat(maxPriceFileBytes + 1)), PriceFileError);
  assert.throws(() => priceTemplate(priceShop, [{ ...priceRows[0], sku: "x;1" }]), PriceFileError);
  const items = priceRows.map((row) => ({ ...row, shopName: "extra", title: "example" }));
  assert.equal(priceTemplate(priceShop, items), sheetData);
});

test("the batch limit counts prices being changed rather than rows in a seller template", () => {
  const offers = Array.from({ length: 51 }, (_, i) => ({ ...priceRows[0], id: "large-" + i }));
  const large = priceTemplate(priceShop, offers).replaceAll("29,95;", "29,95;25");
  assert.throws(
    () => parsePriceFile(large, priceShop, offers),
    (e) => e instanceof PriceFileError && e.kind === "limit" && e.row === 52,
  );
  assert.equal(parsePriceFile(large.replace("29,95;25", "29,95;"), priceShop, offers).length, 50);
});

import { pastePrices } from "../src/lib/commercial/price-paste";
import {
  groupPicks,
  readStock,
  pickingCSV,
  pickScope,
  identifyPick,
} from "../src/lib/commercial/merchant-stock";
import { readDesk } from "../src/lib/commercial/merchant-desk";
import { settlement } from "../../../packages/markets/settlement.mjs";

const rowsForShop = [
  {
    id: "bottle",
    sku: "sku-one",
    gtin: "02098406000050",
    version: 2,
    price: 500,
    pack: 1,
    seller: "shop",
  },
  {
    id: "pair",
    sku: "sku-two",
    gtin: "02098406000043",
    version: 4,
    price: 1800,
    pack: 2,
    seller: "shop",
  },
];
test("Paste two columns with decimal commas or points and retain offer version, pack and current price. Duplicate EAN/GTIN or SKU aliases reject the entire batch", () => {
  const run = (s: string) => pastePrices(s, "shop", rowsForShop);
  assert.deepEqual(run("2098406000050\t5,35\r\nsku-two;20.12\r\n"), {
    lines: [
      { offerId: "bottle", version: 2, before: 500, after: 535 },
      { offerId: "pair", version: 4, before: 1800, after: 2012 },
    ],
  });
  for (const key of ["02098406000050", "2098406000050", "sku-one"]) {
    assert.deepEqual(run("sku-one;5,35\n" + key + ";5,40"), { error: "repeat", row: 2 });
  }
  for (const v of [
    "",
    "2098406000051;5",
    "sku-two;0",
    "sku-two;1500000",
    "sku-two;1,001",
    "sku-two;5;6",
    "sku-two;20\n\nsku-one;10",
    "sku-one;5",
    "sku-two;bad",
    "sku-one;1,56\nsku-two;",
    "sku-one;10\n".repeat(51),
  ])
    assert.ok("error" in run(v), v);
  assert.deepEqual(pastePrices("sku-two;10", "another", rowsForShop), { error: "badItem", row: 1 });
  assert.deepEqual(
    pastePrices("2098406000050;10", "shop", [
      ...rowsForShop,
      { ...rowsForShop[0], id: "conflict" },
    ]),
    { error: "badItem", row: 1 },
  );
});
test("Stock view binds the exact company, version, pack and GTIN. Picking aggregates units across two orders, preserving their parcel IDs", () => {
  const owner = { seller: "shop", company: "firm" };
  const source = {
    ...owner,
    asOf: 1000,
    items: rowsForShop.map(({ id: offer, sku, version, pack, gtin }) => ({
      offer,
      sku,
      version,
      pack,
      gtin,
      units: 12,
    })),
    picks: [
      { order: "one", parcel: 2, lines: [{ offer: "pair", packs: 2 }] },
      { order: "two", parcel: 1, lines: [{ offer: "pair", packs: 1 }] },
    ],
  };
  const get = (data: unknown) => readStock(data, owner, rowsForShop);
  assert.equal(groupPicks(get(source))[0].units, 6);
  assert.equal(groupPicks(get(source))[0].packs, 3);
  assert.match(pickingCSV(get(source)), /gtin:02098406000043,2,one,2,2,4/);
  const checked = get(source);
  const scope = pickScope(checked);
  const rows = groupPicks(checked);
  for (const s of ["2098406000043", "02098406000043", "sku-two"])
    assert.equal(identifyPick(s, rows)?.item.offer, "pair");
  for (const s of ["2098406000044", "sku-one", "02098406000050", "2098406000050", ""])
    assert.equal(identifyPick(s, rows), null);
  assert.equal(identifyPick("2098406000043", [...rows, ...rows]), null);
  assert.equal(
    pickScope({ ...checked, asOf: 55555, items: checked.items.map((i) => ({ ...i, units: 20 })) }),
    scope,
  );
  assert.notEqual(pickScope({ ...checked, seller: "shop2" }), scope);
  assert.notEqual(
    pickScope({ ...checked, picks: checked.picks.map((p) => ({ ...p, parcel: 3 })) }),
    scope,
  );
  assert.notEqual(pickScope({ ...checked, picks: [checked.picks[0]] }), scope);
  const [first, second] = source.items;
  for (const invalid of [
    { ...source, company: "elsewhere" },
    { ...source, seller: "another" },
    { ...source, picks: [source.picks[0], source.picks[0]] },
    { ...source, items: [first, first] },
    { ...source, items: [first, { ...second, gtin: first.gtin }] },
    ...[{ pack: 4 }, { version: 3 }, { units: -1 }, { gtin: "02098406000051" }].map((change) => ({
      ...source,
      items: [{ ...first, ...change }, second],
    })),
  ])
    assert.throws(() => get(invalid));
});
test("Statements reject a move to the order week, duplicate transfers, mismatched totals, stale claim clocks and unsupported rows", () => {
  const scope = { seller: "shop", company: "firm", currency: "EUR" as const };
  const asOf = Date.parse("2026-12-14T11:00Z");
  const summary = settlement({
    ...scope,
    asOf,
    transfers: [{ ...scope, at: asOf, reference: "pay-a", amountCents: 2500 }],
    sales: [
      {
        ...scope,
        order: "order",
        createdAt: Date.parse("2026-11-18"),
        state: "matched",
        grossCents: 10000,
        feeCents: 0,
        parts: [
          { parcel: "box", grossCents: 10000, feeCents: 0, receivedAt: Date.parse("2026-12-06") },
        ],
        claims: [{ id: "old", openedAt: asOf - 1200000, amountCents: 5000, status: "open" }],
      },
    ],
  });
  const body = readDesk({ name: "Sample", tasks: [], summary }, "shop");
  assert.equal(body.summary.upcomingCents, 2500);
  assert.equal(body.summary.next, "2026-12-16");
  for (const edit of [
    (s: typeof body.summary) => (s.upcomingCents = 10000),
    (s) => s.transfers.push(s.transfers[0]),
    (s) => (s.weeks[0].due = "2026-12-02"),
    (s) => (s.claims[0].deadline = 0),
    (s) => (s.review = 1),
    (s) => (s.pending = 1),
    (s) => (s.deliveries[0].receivedAt = null),
    (s) => (s.seller = "other"),
  ]) {
    const draft = structuredClone(body);
    edit(draft.summary);
    assert.throws(() => readDesk(draft, "shop"));
  }
});

import { demoInvoices } from "../src/demo/ops";
import { defaults, payoutExample } from "../src/lib/commercial/payout-example";

test("the seller manager archive and the local calculator follow customer handover weeks", () => {
  const payoutDates = demoInvoices.filter((d) => d.type === "payout").map((d) => d.issuedAt);
  assert.deepEqual(payoutDates, ["2026-07-15", "2026-08-05"]);
  const sunday = payoutExample(null, defaults(0));
  const monday = payoutExample(null, { ...defaults(0), date: "2026-12-07" });
  const point = payoutExample(null, { ...defaults(0), collected: false });
  assert.equal(sunday.data.summary.seller, "demo-example");
  assert.equal(sunday.createdAt, monday.createdAt);
  assert.equal(sunday.openedAt, monday.openedAt);
  assert.equal(sunday.data.summary.upcomingCents, 5000);
  assert.equal(sunday.data.summary.weeks.at(-1)?.due, "2026-12-16");
  assert.equal(monday.data.summary.weeks.at(-1)?.due, "2026-12-23");
  assert.equal(point.data.summary.upcomingCents, 0);
  assert.equal(point.data.summary.awaiting, 21);
  const split = payoutExample(null, { ...defaults(0), deferred: 5, status: "day20" });
  assert.deepEqual(
    split.previous.map((item) => item.amountCents),
    [2500, 2500],
  );
  assert.equal(split.data.summary.upcomingCents, 5000);
  assert.equal(split.data.summary.heldCents, 0);
  assert.equal(split.data.summary.paidCents, 10000);
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OrderRoute } from "../src/components/commercial/operations/order-evidence";
import { ShopLanguageContext } from "../src/components/commercial/shop/i18n";
import {
  createServerCommerceAdapter,
  type ParcelStage,
} from "../src/lib/commercial/server-adapter";

test("the active order step in every language distinguishes the pickup point from customer receipt", () => {
  for (const [language, ready, received] of [
    ["nl", "Klaar bij het afhaalpunt", "Pakket bezorgd bij de klant"],
    ["fr", "Disponible au point relais", "Colis livré au client"],
    ["de", "Abholbereit im Paketshop", "Vom Kunden entgegengenommen"],
    ["en", "Ready at the pick-up point", "Parcel received by the customer"],
    ["ar", "الطرد جاهز في نقطة الاستلام", "استلم العميل الطرد"],
  ] as const) {
    const active = (...events: ParcelStage[]) => {
      const row = createElement(OrderRoute, {
        portion: {
          state: "receipted",
          company: "TEST-A",
          sellerId: "a",
          references: {},
          shipment: {
            id: "box",
            version: events.length,
            stage: events.at(-1)!,
            units: 1,
            next: [],
            events: events.map((stage) => ({ stage, at: "2026-12-06T22:59:30Z" })),
          },
        },
      });
      const html = renderToStaticMarkup(
        createElement(ShopLanguageContext.Provider, { value: language }, row),
      );
      const rows = html.match(/<li[^>]*aria-current="step"[^>]*>[\s\S]*?<\/li>/g) ?? [];
      assert.equal(rows.length, 1);
      return rows[0].replace(/<[^>]+>/g, "").trim();
    };
    assert.equal(active("announced", "collected", "transit", "out", "pickup"), ready);
    assert.equal(
      active("announced", "collected", "transit", "out", "pickup", "delivered"),
      received,
    );
    assert.equal(active("announced", "collected", "transit", "out", "delivered"), received);
  }
});

import { receiptQueue } from "../src/lib/commercial/receipt-review";
import { receiptCases } from "../src/lib/commercial/receipt-cases";

test("A signed time proposal must agree with the paused shop, both Amsterdam weeks and its report", () => {
  const after = Date.parse("2026-12-06T23:00:00Z");
  const shops = {
    asOf: after + 600000,
    rows: [{ seller: "shop", company: "firm", statement: { upcomingCents: null } }],
  };
  const item = {
    seller: "shop",
    company: "firm",
    order: "ORDER-01",
    parcel: "TEST-0123456789ABCD",
    scan: 1,
    before: after - 1,
    after,
    reported: after + 100,
    previousDue: "2026-12-16",
    proposedDue: "2026-12-23",
  };
  const body = { items: [item], more: false };
  assert.deepEqual(receiptQueue(body, shops), body);
  for (const change of [
    { seller: "other" },
    { company: "other" },
    { issued: true },
    { after: after - 1 },
    { reported: shops.asOf + 1 },
    { reported: after - 1 },
    { scan: 0 },
    { previousDue: "2026-12-23" },
    { proposedDue: "2026-12-16" },
  ])
    assert.equal(receiptQueue({ items: [{ ...item, ...change }], more: false }, shops), null);
  assert.equal(receiptQueue({ ...body, items: [item, item] }, shops), null);
  assert.equal(
    receiptQueue(body, {
      ...shops,
      rows: [{ ...shops.rows[0], statement: { upcomingCents: 4500 } }],
    }),
    null,
  );
});

test("Comparing the later physical receipt is a separate calculation that preserves the actual statement", () => {
  const example = payoutExample(0, defaults(0)),
    original = example.data.summary;
  assert.equal(original.upcomingCents, 5000);
  assert.equal(original.laterCents, 0);
  assert.equal(original.heldCents, 5000);
  assert.deepEqual(example.comparison, {
    parcel: "BOX-A-1001",
    next: "2026-12-16",
    due: "2026-12-23",
    upcomingCents: 4500,
    laterCents: 500,
    shortfallCents: 0,
  });
  const panels = receiptCases(original);
  assert.equal(panels.rows.length, 1);
  assert.equal(panels.rows[0].row.parcel, "BOX-A-1001");
  const point = payoutExample(0, { ...defaults(0), collected: false });
  assert.equal(point.comparison, undefined);
  assert.equal(receiptCases(point.data.summary).rows.length, 20);
  assert.ok(receiptCases(point.data.summary).rows.every((x) => x.row.due === null));
  for (const status of ["day19", "day20", "review", "dispute", "transit"] as const)
    assert.equal(payoutExample(0, { ...defaults(0), status }).comparison, undefined);
  const insufficient = payoutExample(0, { ...defaults(0), claim: 12000 });
  assert.equal(insufficient.comparison?.shortfallCents, 2000);
  assert.equal(insufficient.comparison?.laterCents, 0);
  assert.equal(original.weeks.at(-1)?.count, 20);
  assert.equal(original.upcomingCents, 5000);
});

test("An inconsistent scan cannot unlock a seller estimate in the reader", () => {
  const { data } = payoutExample(0, defaults(0));
  for (const edit of [
    { method: "ready" },
    { receiptReview: true },
    { awaitingEvidence: true },
    { correctedFrom: data.summary.asOf + 1 },
    { method: undefined, correctedFrom: data.summary.asOf },
  ]) {
    const copy = structuredClone(data);
    Object.assign(copy.summary.deliveries.find((p) => p.reportedAt !== undefined)!, edit);
    assert.throws(() => readDesk(copy, "demo-a"));
  }
});

import { createWorkspaceView, workspaceField } from "../src/lib/commercial/workspace-view";

test("A session change closes the old workspace, even if a pending response arrives after the switch", () => {
  const view = createWorkspaceView();
  const ok = (label: string) => new Response(null, { headers: { [workspaceField]: label } });
  const a = "a".repeat(64),
    b = "b".repeat(64);
  const completed = view.request();
  assert.deepEqual(completed.headers, {});
  assert.equal(completed.accept("session", ok(a)), true);
  const sheet = view.request();
  assert.deepEqual(sheet.headers, { [workspaceField]: a });
  let closed = 0;
  const remove = view.subscribe(() => {
    closed++;
  });
  assert.equal(view.request().accept("session", ok(b)), false);
  assert.equal(view.isClosed(), true);
  assert.equal(view.request().closed, true);
  assert.equal(sheet.accept("offers", ok(a)), false);
  assert.deepEqual(view.request().headers, {});
  assert.equal(closed, 1);
  remove();
});

test("The active tab can log out and sign in again. Delayed responses cannot restore its previous label", () => {
  const view = createWorkspaceView();
  const result = (v: string) => new Response(null, { headers: { [workspaceField]: v } });
  const first = result("0".repeat(64)),
    second = result("1".repeat(64));
  assert.equal(view.request().accept("login", first), true);
  const old = view.request();
  assert.equal(view.request().accept("logout", new Response()), true);
  assert.deepEqual(view.request().headers, {});
  assert.equal(view.request().accept("login", second), true);
  assert.equal(old.accept("session", first), false);
  assert.equal(
    old.accept("orders", new Response(null, { status: 409 }), "STALE_TEST_WORKSPACE"),
    false,
  );
  assert.equal(view.isClosed(), false);
  assert.equal(view.request().headers[workspaceField], "1".repeat(64));
  assert.equal(view.request().accept("orders", new Response(null, { status: 503 })), true);
  assert.equal(view.isClosed(), false);
  assert.equal(
    view.request().accept("orders", new Response(null, { status: 409 }), "STALE_TEST_WORKSPACE"),
    false,
  );
  assert.equal(view.isClosed(), true);
});

test("connected workbench can start after session establishment while the catalogue is still loading", async () => {
  let enteredCatalog!: () => void;
  let finishCatalog!: (response: Response) => void;
  const entered = new Promise<void>((resolve) => {
    enteredCatalog = resolve;
  });
  const held = new Promise<Response>((resolve) => {
    finishCatalog = resolve;
  });
  const original = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const path = String(input);
    if (path === "/api/commerce/session") return Response.json({ role: "guest" });
    if (path === "/api/commerce/catalog?view=grouped") {
      enteredCatalog();
      return held;
    }
    throw Error("Unexpected request: " + path);
  };
  const adapter = createServerCommerceAdapter();
  try {
    assert.equal(adapter.getServerSnapshot().serverSessionReady, undefined);
    adapter.restore(null);
    await entered;
    assert.equal(adapter.getSnapshot().serverSessionReady, true);
    assert.equal(adapter.getSnapshot().restored, false);
    assert.deepEqual(adapter.getSnapshot().offers, []);
  } finally {
    finishCatalog(Response.json({ error: "WMS_NOT_CONNECTED" }, { status: 503 }));
    globalThis.fetch = original;
  }
});
