import { test } from "node:test";
import assert from "node:assert/strict";
import { setupLab } from "../../scripts/commerce-integration/lab/setup.mjs";
import { stockCards } from "../../scripts/commerce-integration/lab/stock-cards.mjs";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
import { recallProduct } from "../../packages/commerce-server/product-safety.mjs";
import {
  installMatchBook,
  labCatalogReview,
} from "../../packages/commerce-server/catalog-match.mjs";
import { gtinKey } from "../../packages/markets/gtin.mjs";
import { checkout, ORIGIN } from "./_payments-support.mjs";

function base() {
  const { items } = stockCards();
  return {
    mode: "synthetic-memory-only",
    version: "borvat.catalog.v1",
    products: ["prd_001", "prd_006"].map((id) => ({
      id,
      category: "Test",
      title: "Product " + id,
      media: [],
    })),
    skus: items.map((r) => ({
      id: r.sku,
      productId: r.product,
      variant: r.variant,
      packQuantity: r.pack,
      references: [],
    })),
    stores: ["a", "b"].map((x) => ({
      id: "demo-" + x,
      companyId: "company-demo-" + x,
      name: "Test " + x,
    })),
    offers: items.map((r, i) => ({
      id: "offer-" + i,
      storeId: i < 2 ? "demo-b" : "demo-a",
      skuId: r.sku,
      state: "published",
      countries: r.countries,
      availabilityExample: 12,
      priceCents: 4000 + i,
    })),
  };
}
const sample = (t, on = true) => {
  const lab = setupLab(base(), { catalogCheck: on });
  t.after(lab.close);
  const s = lab.store,
    user = (id) => s.createSession(id).token;
  const actor = {
    a: user("demo-a"),
    b: user("demo-b"),
    admin: user("admin"),
    guest: user(),
    other: user("appeals"),
  };
  const collection = lab.catalogReview;
  const stock = (seller) =>
    s.receivers["company-demo-" + seller].availability();
  const http = async (u, body, profile = collection, origin = ORIGIN) => {
    const run = createCommerceHandler({
      store: s,
      origin,
      testCatalog: profile,
    });
    const method = body ? "POST" : "GET";
    const r = await run(
      new Request(origin + "/api/commerce/offers" + (body ? "/match" : ""), {
        method,
        headers: {
          origin,
          "content-type": "application/json",
          cookie:
            (origin.startsWith("https") ? "__Host-" : "") + "borvat-test=" + u,
        },
        ...(body && { body: JSON.stringify(body) }),
      }),
    );
    return { status: r.status, value: await r.json() };
  };
  return { ...actor, s, collection, http, stock };
};
const pot = {
  id: "LAB-PLANT",
  version: 0,
  action: "submit",
  claim: {
    gtin: "2098406000029",
    sku: "sku-prd_006-medium",
    model: "TEST-PRD-006",
    pack: 1,
    price: 2795,
  },
};
const pair = {
  id: "LAB-PAIR",
  version: 0,
  action: "submit",
  claim: {
    gtin: "02098406000043",
    sku: "sku-pack-2-prd_001",
    model: "TEST-PRD-001",
    pack: 2,
    price: 74000,
  },
};
const decision = (r, action = "match", version = 1) => ({
  id: r.id,
  version,
  action,
});
const events = (s) =>
  s.db.prepare("SELECT count(*) n FROM test_item_reviews").get().n;
const count = (s) => s.db.prepare("SELECT count(*) n FROM offers").get().n;

test("GTIN length, leading zeroes, check digit and shape are checked independently of product matching", () => {
  assert.equal(gtinKey("2098406000029"), "02098406000029");
  assert.equal(gtinKey("02098406000029"), "02098406000029");
  assert.equal(gtinKey("96385074"), "00000096385074");
  assert.equal(gtinKey("036000291452"), "00036000291452");
  for (const v of [
    "00000000",
    "0000000000000",
    "2098406000028",
    " 2098406000029",
    "20-98406000029",
    "+2098406000029",
    "2098406000",
    "2098406000029\n",
    null,
    2098406000029,
    {},
    ["2098406000029"],
  ])
    assert.equal(gtinKey(v), null);
});

test("one shared SKU needs a reviewed identity and a second publication decision before sale, with different stock and prices", async (t) => {
  const { s, a, b, admin, guest, collection: c, stock } = sample(t);
  const card = c.list(a)[0];
  assert.equal(card.id, pot.id);
  assert.equal(card.master.product, "prd_006");
  assert.equal(card.master.gtin, "02098406000029");
  assert.equal(card.related.length, 2);
  assert.equal(c.list(b)[0].id, pair.id);
  assert.deepEqual(c.list(admin), []);
  assert.equal((await stock("a"))[card.master.sku], 5);
  assert.equal((await stock("b"))[card.master.sku], 12);
  const acknowledgement = c.change(a, pot);
  assert.deepEqual(c.change(a, pot), acknowledgement);
  assert.equal(c.list(admin)[0].canReview, true);
  assert.deepEqual(c.list(admin)[0].differences, []);
  assert.equal(count(s), 4);
  const result = c.change(admin, decision(pot));
  assert.equal(result.action, "match");
  assert.deepEqual(c.change(admin, decision(pot)), result);
  assert.equal(events(s), 2);
  assert.deepEqual(c.list(admin), []);
  assert.equal(count(s), 5);
  assert.equal(s.catalog().length, 4);
  const linked = s.operatorOffers(a).find((o) => o.id === result.offerId);
  assert.equal(linked.state, "draft");
  assert.equal(linked.sku, card.master.sku);
  assert.equal(linked.pack, 1);
  assert.equal(linked.price, 2795);
  assert.equal(
    s.operatorOffers(b).some((o) => o.id === result.offerId),
    false,
  );
  assert.throws(
    () => s.reviewOffer(admin, linked.id, 1, "publish"),
    /INVALID_TRANSITION/,
  );
  assert.throws(() => c.change(a, { ...pot, version: 2 }), /STALE_ITEM_CLAIM/);
  s.submitOffer(a, linked.id, 1);
  assert.equal(s.catalog().length, 4);
  s.reviewOffer(admin, linked.id, 2, "publish");
  const offers = s.catalog().filter((o) => o.sku === card.master.sku);
  assert.equal(offers.length, 2);
  assert.equal(new Set(offers.map((o) => o.product)).size, 1);
  assert.equal(new Set(offers.map((o) => o.price)).size, 2);
  assert.equal(new Set(offers.map((o) => o.company)).size, 2);
  assert.equal(offers[0].info.title, offers[1].info.title);
  assert.equal(offers[0].info.variant, offers[1].info.variant);
  const quote = await s.quote(guest, {
    country: "NL",
    lines: [{ offerId: linked.id, quantity: 2 }],
  });
  assert.equal(quote.subtotalCents, 5590);
  const order = s.place(guest, {
    quoteId: quote.id,
    checkout,
    idempotencyKey: "shared-sku",
  });
  await s.reserveOrder(guest, order.id);
  assert.equal((await stock("a"))[card.master.sku], 3);
  assert.equal((await stock("b"))[card.master.sku], 12);
  await s.cancelUnpaid(guest, order.id);
  assert.equal((await stock("a"))[card.master.sku], 5);
});

test("mismatched GTIN, model, variant and pack go to manual review without any override or new listing", (t) => {
  const { s, a, b, admin, collection: c } = sample(t);
  let version = 0;
  for (const [field, expected] of [
    [{ gtin: "2098406000012" }, ["barcode"]],
    [{ gtin: "2098406000050" }, ["unknown"]],
    [{ model: "TEST-PRD-001" }, ["model"]],
    [{ sku: "sku-prd_006" }, ["variant"]],
    [{ pack: 2 }, ["pack"]],
    [
      { sku: "sku-prd_006", model: "OTHER", pack: 2, gtin: "2098406000012" },
      ["barcode", "model", "variant", "pack"],
    ],
  ]) {
    const claim = { ...pot, version, claim: { ...pot.claim, ...field } };
    c.change(a, claim);
    assert.deepEqual(c.list(admin)[0].differences, expected);
    assert.throws(
      () => c.change(admin, decision(pot, "match", version + 1)),
      /ITEM_CLAIM_CONFLICT/,
    );
    assert.equal(count(s), 4);
    assert.equal(events(s), version + 1);
    c.change(admin, decision(pot, "return", version + 1));
    version += 2;
    assert.equal(c.list(a)[0].reason, expected[0]);
    assert.equal(c.list(a)[0].version, version);
    assert.equal(c.list(b)[0].claim, undefined);
  }
  c.change(a, { ...pot, version });
  assert.throws(() => c.change(admin, decision(pot)), /STALE_ITEM_CLAIM/);
  c.change(admin, decision(pot, "match", version + 1));
  assert.equal(count(s), 5);
  assert.equal(events(s), 14);
  assert.equal(s.catalog().length, 4);
});

test("three packs consume six units and never touch the adjacent single-item line or the other company's packs", async (t) => {
  const { s, b, a, guest, admin, stock, collection: c } = sample(t);
  const sku = pair.claim.sku,
    other = (await stock("a"))[sku];
  const old = await stock("b");
  assert.equal(old[sku], 6);
  c.change(b, { ...pair, claim: { ...pair.claim, pack: 1 } });
  assert.deepEqual(c.list(admin)[0].differences, ["pack"]);
  c.change(admin, decision(pair, "return"));
  c.change(b, { ...pair, version: 2 });
  const { offerId } = c.change(admin, decision(pair, "match", 3));
  s.submitOffer(b, offerId, 1);
  s.reviewOffer(admin, offerId, 2, "publish");
  const get = (quantity) =>
    s.quote(guest, { country: "NL", lines: [{ offerId, quantity }] });
  await assert.rejects(get(4), /INSUFFICIENT_STOCK/);
  const quote = await get(3);
  assert.equal(quote.lines[0].packQuantity, 2);
  assert.equal(quote.lines[0].quantity, 3);
  assert.equal(quote.totalCents, 222000);
  const { id } = s.place(guest, {
    quoteId: quote.id,
    checkout,
    idempotencyKey: "pack-receipt",
  });
  const order = await s.reserveOrder(guest, id);
  assert.equal(order.portions[0].state, "reserved");
  assert.equal((await stock("b"))[sku], 0);
  assert.equal((await stock("a"))[sku], other);
  assert.throws(() => s.order(a, id), /NOT_FOUND/);
  await s.cancelUnpaid(guest, id);
  await s.cancelUnpaid(guest, id);
  assert.deepEqual(await stock("b"), old);
});

test("a new shop decision, warehouse change or recall invalidates the pending claim on re-read", (t) => {
  const { s, a, b, admin, collection: c } = sample(t);
  c.change(a, pot);
  s.approve(admin, "demo-a", "suspended");
  assert.equal(c.list(admin)[0].blocked, "suspension");
  assert.throws(() => c.change(admin, decision(pot)), /ITEM_CLAIM_UNAVAILABLE/);
  s.approve(admin, "demo-a", "approved");
  assert.equal(c.list(admin)[0].blocked, "changed");
  assert.throws(() => c.change(admin, decision(pot)), /ITEM_CLAIM_UNAVAILABLE/);
  c.change(admin, decision(pot, "return"));
  c.change(b, pair);
  const w = s.receivers["company-demo-b"];
  const supports = w.supportsOffer;
  w.supportsOffer = () => false;
  assert.equal(c.list(admin)[0].blocked, "warehouse");
  assert.throws(
    () => c.change(admin, decision(pair)),
    /ITEM_CLAIM_UNAVAILABLE/,
  );
  w.supportsOffer = supports;
  assert.equal(c.list(admin)[0].blocked, undefined);
  recallProduct(s, admin, { productId: "prd_001", reason: "safety" });
  assert.equal(c.list(admin)[0].blocked, "safety");
  assert.throws(
    () => c.change(admin, decision(pair)),
    /ITEM_CLAIM_UNAVAILABLE/,
  );
  c.change(b, decision(pair, "withdraw"));
  assert.throws(
    () => c.change(b, { ...pair, version: 2 }),
    /ITEM_CLAIM_UNAVAILABLE/,
  );
  assert.equal(count(s), 4);
});

test("malformed data and unsupported assignments stop before any claim is recorded", (t) => {
  const { s, a, collection: c } = sample(t);
  for (const change of [
    { gtin: "2098406000028" },
    { gtin: Number(pot.claim.gtin) },
    { gtin: "" },
  ])
    assert.throws(
      () => c.change(a, { ...pot, claim: { ...pot.claim, ...change } }),
      /INVALID_TEST_GTIN/,
    );
  for (const change of [
    { price: 0 },
    { price: 1.2 },
    { pack: 0 },
    { pack: 101 },
    { sku: pair.claim.sku },
    { seller: "demo-b" },
    { units: 100 },
    { model: "invalid model" },
    { country: "US" },
  ])
    assert.throws(
      () => c.change(a, { ...pot, claim: { ...pot.claim, ...change } }),
      /INVALID_ITEM_CLAIM/,
    );
  assert.throws(
    () => c.change(a, { ...pot, offerId: "extra" }),
    /INVALID_ITEM_CLAIM/,
  );
  assert.equal(events(s), 0);
  assert.equal(count(s), 4);
});

test("scope is a local test profile only and a related reviewer may not approve or return a match", async (t) => {
  const { s, http, guest, a, b, admin, other } = sample(t);
  assert.equal((await http(a, pot, null)).status, 404);
  assert.equal(
    (await http(a, pot, undefined, "https://example.invalid")).status,
    404,
  );
  assert.equal((await http(a, undefined, null)).value.matches, undefined);
  assert.equal((await http(guest, pot)).status, 403);
  assert.equal((await http(a, pair)).status, 404);
  assert.equal((await http(admin, pot)).status, 403);
  assert.equal((await http(a, pot)).status, 200);
  assert.equal((await http(b, decision(pot))).status, 403);
  assert.equal((await http(b, decision(pot, "withdraw"))).status, 404);
  assert.equal((await http(b)).value.matches[0].claim, undefined);
  s.db.prepare("UPDATE users SET seller=? WHERE id='admin'").run("demo-a");
  const [entry] = (await http(admin)).value.matches;
  assert.equal(entry.canReview, false);
  assert.equal((await http(admin, decision(pot))).status, 403);
  assert.equal((await http(admin, decision(pot, "return"))).status, 403);
  assert.equal((await http(other, decision(pot))).status, 200);
  assert.equal(events(s), 2);
  assert.equal(count(s), 5);
  const result = (await http(a)).value.matches[0];
  for (const key of ["actor", "fingerprint", "owner", "company", "public_info"])
    assert.equal(Object.hasOwn(result, key), false);
  assert.ok(result.offerId);
});

test("a second import cannot replace registered labels", (t) => {
  const { s } = sample(t);
  const book = stockCards();

  assert.throws(() => installMatchBook(s, book), /INVALID_TEST_MASTER/);
  assert.equal(
    s.db.prepare("SELECT count(*) n FROM test_trade_items").get().n,
    4,
  );
});

test("install validates the entire source before enabling the seller workflow", (t) => {
  const { s } = sample(t, false);
  const book = stockCards();
  const previous = s.receivers["company-demo-a"].supportsOffer;
  s.receivers["company-demo-a"].supportsOffer = ({ sku, pack }) =>
    sku === "sku-prd_006-medium" && pack === 1;
  s.receivers["company-demo-b"].supportsOffer = ({ sku, pack }) =>
    sku === "sku-pack-2-prd_001" && pack === 2;
  const install = (items = book.items, receipts = book.receipts) =>
    installMatchBook(s, { items, receipts });
  for (const change of [
    { gtin: book.items[1].gtin },
    { gtin: "0" + book.items[1].gtin },
    { model: "TEST-OTHER" },
    { product: "prd_006" },
    { variant: "Medium" },
    { pack: 9 },
    { countries: ["FR", "FR"] },
    { source: "" },
    { gtin: "0" },
  ]) {
    const items = structuredClone(book.items);
    Object.assign(items[3], change);
    assert.throws(() => install(items), /INVALID_TEST_MASTER/);
    assert.equal(
      s.db
        .prepare(
          "SELECT count(*) n FROM sqlite_master WHERE name='test_trade_items'",
        )
        .get().n,
      0,
    );
  }
  for (const change of [
    { id: "LAB-PLANT" },
    { company: "company-demo-a" },
    { sku: "sku-prd_006" },
    { reference: "TEST-IN-01" },
  ]) {
    const receipts = structuredClone(book.receipts);
    Object.assign(receipts[1], change);
    assert.throws(() => install(undefined, receipts), /INVALID_TEST_MASTER/);
  }
  s.receivers["company-demo-a"].supportsOffer = previous;
  assert.throws(() => install(), /INVALID_TEST_MASTER/);
});

test("the draft and decision are atomic, and one resumed decision after reopening maps to one draft", (t) => {
  const { s, a, admin, collection: c } = sample(t);
  c.change(a, pot);
  s.db
    .exec(`CREATE TEMP TRIGGER skip_match BEFORE INSERT ON test_item_reviews WHEN NEW.action='match'
 BEGIN SELECT RAISE(ABORT,'Review interrupted'); END;`);
  assert.throws(() => c.change(admin, decision(pot)), /Review interrupted/);
  assert.equal(events(s), 1);
  assert.equal(count(s), 4);
  const fresh = new CommerceStore({
    path: s.db.location(),
    receivers: s.receivers,
    checkoutPolicy: "separate",
  });
  let result;
  try {
    const resumed = labCatalogReview(fresh);
    assert.deepEqual(resumed.list(admin)[0], c.list(admin)[0]);
    result = resumed.change(admin, decision(pot));
  } finally {
    fresh.close();
  }
  assert.deepEqual(c.change(admin, decision(pot)), result);
  assert.equal(count(s), 5);
  assert.equal(events(s), 2);
  assert.equal(
    s.db
      .prepare("SELECT count(*) n FROM audit WHERE action='catalog-match'")
      .get().n,
    1,
  );
  assert.equal(s.catalog().length, 4);
});

import { merchantStock } from "../../scripts/commerce-integration/lab/merchant-stock.mjs";
test("Picking includes paid packs once and only the next unpicked parcel. A reservation, pick or withdrawal cannot create a duplicate pick", async (t) => {
  const { s, a, b, admin, guest } = sample(t);
  const quote = await s.quote(guest, {
    country: "NL",
    lines: [{ offerId: "offer-3", quantity: 3 }],
  });
  const { id } = s.place(guest, {
    quoteId: quote.id,
    checkout,
    idempotencyKey: "test-rehearsal-pack",
  });
  await s.reserveOrder(guest, id);
  const read = (who = a) => merchantStock(s, who);
  assert.deepEqual((await read()).picks, []);
  assert.equal(
    (await read()).items.find((o) => o.offer === "offer-3").units,
    18,
  );
  s.simulatePayment(admin, id, {
    status: "succeeded",
    eventId: "pack-bill",
    reference: "SIM-LOCAL-PACK",
  });
  const first = await read();
  assert.deepEqual(first.picks, [
    { order: id, parcel: 1, lines: [{ offer: "offer-3", packs: 3 }] },
  ]);
  assert.equal(
    first.items.find((o) => o.offer === "offer-3").gtin,
    "02098406000043",
  );
  assert.doesNotMatch(
    JSON.stringify(first),
    /checkout|address|postal|email|company-demo-b|firstName|price/i,
  );
  assert.ok(
    (await read(b)).items.every(
      (o) => !first.items.find((i) => i.offer === o.offer),
    ),
  );
  assert.deepEqual((await read(b)).picks, []);
  const act = (op, n) =>
    s.executePortion(a, id, "demo-a", op, { parcel: n, parcels: 2 }, op);
  await act("pick", 1);
  assert.deepEqual((await read()).picks, []);
  await act("pack", 1);
  await act("ship", 1);
  assert.deepEqual((await read()).picks, [
    { order: id, parcel: 2, lines: [{ offer: "offer-3", packs: 1 }] },
  ]);
  s.requestReturn(guest, id, "offer-3", 1);
  assert.deepEqual((await read()).picks, []);
});
test("A stock read checks the company binding again after warehouse I/O and rejects an inconsistent quantity or label", async (t) => {
  const { s, a, admin, guest } = sample(t);
  await assert.rejects(merchantStock(s, guest), /FORBIDDEN/);
  await assert.rejects(merchantStock(s, admin), /FORBIDDEN/);
  const receiver = s.receivers["company-demo-a"];
  const original = receiver.availability;
  receiver.availability = async () => ({
    ...(await original()),
    "sku-prd_001": 0.2,
  });
  await assert.rejects(merchantStock(s, a), /SHOP_STOCK_UNAVAILABLE/);
  receiver.availability = async () => {
    s.approve(admin, "demo-a", "suspended");
    return original();
  };
  await assert.rejects(merchantStock(s, a), /FORBIDDEN/);
  receiver.availability = original;
  s.approve(admin, "demo-a", "approved");
  s.db
    .prepare("UPDATE test_trade_items SET pack=7 WHERE sku='sku-prd_001'")
    .run();
  await assert.rejects(merchantStock(s, a), /SHOP_STOCK_UNAVAILABLE/);
});
