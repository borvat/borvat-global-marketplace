import { test } from "node:test";
import assert from "node:assert/strict";
import { start } from "./_lab-support.mjs";
import { checkout, ORIGIN } from "./_payments-support.mjs";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
import {
  changePrices,
  priceSheets,
} from "../../packages/commerce-server/price-sheets.mjs";
import { recallProduct } from "../../packages/commerce-server/product-safety.mjs";

const seller = "seller-a",
  propose = {
    seller,
    action: "propose",
    version: 0,
    lines: [
      { offerId: "a1", version: 1, before: 2995, after: 2495 },
      { offerId: "a2", version: 1, before: 5990, after: 4900 },
    ],
  };
const accept = { seller, action: "approve", version: 1 };
const offerState = (s) => s.catalog().map((o) => [o.id, o.version, o.price]);
const fresh = [
  ["a1", 1, 2995],
  ["a2", 1, 5990],
  ["b1", 1, 2995],
  ["b2", 1, 5990],
];
const accepted = [
  ["a1", 2, 2495],
  ["a2", 2, 4900],
  ["b1", 1, 2995],
  ["b2", 1, 5990],
];
const records = (s) =>
  s.db
    .prepare("SELECT action,version FROM offer_price_reviews ORDER BY version")
    .all()
    .map((x) => [x.action, x.version]);
const orders = (s) => s.db.prepare("SELECT count(*) n FROM orders").get().n;

test("an entire price sheet stays private until an independent decision, old quotes fail, placed orders keep the original price", async (t) => {
  const { s, buyer, a, b, admin, read, place } = start(t, 5990, 20);
  const lines = [
    { offerId: "a1", quantity: 1 },
    { offerId: "a2", quantity: 1 },
  ];
  const old = await s.quote(buyer, { lines });
  const before = await read();
  assert.equal(old.totalCents, 8985);
  const pending = changePrices(s, a, propose);
  assert.equal(pending.version, 1);
  assert.deepEqual(
    changePrices(s, a, { ...propose, lines: [...propose.lines].reverse() }),
    pending,
  );
  assert.equal(records(s).length, 1);
  assert.equal(priceSheets(s, admin).length, 1);
  assert.equal(priceSheets(s, a)[0].canReview, false);
  assert.equal(priceSheets(s, admin)[0].canReview, true);
  assert.equal(priceSheets(s, admin)[0].ready, true);
  assert.equal(JSON.stringify(priceSheets(s, admin)).includes("actor"), false);
  assert.deepEqual(priceSheets(s, b), []);
  assert.deepEqual(offerState(s), fresh);
  assert.equal(JSON.stringify(s.catalog()).includes("2495"), false);
  assert.deepEqual((await s.quote(buyer, { lines })).lines, old.lines);
  assert.deepEqual(await read(), before);
  const earlier = await place("a1", "already-confirmed");
  assert.equal(earlier.totalCents, 3490);
  const stock = await read();
  const saved = changePrices(s, admin, accept);
  assert.deepEqual(changePrices(s, admin, accept), saved);
  assert.equal(saved.version, 2);
  assert.deepEqual(records(s), [
    ["propose", 1],
    ["approve", 2],
  ]);
  assert.deepEqual(offerState(s), accepted);
  assert.deepEqual(priceSheets(s, admin), []);
  assert.equal(priceSheets(s, a)[0].action, "approve");
  assert.deepEqual(await read(), stock);
  assert.throws(
    () =>
      s.place(buyer, { quoteId: old.id, checkout, idempotencyKey: "too-old" }),
    /QUOTE_CHANGED/,
  );
  assert.equal(orders(s), 1);
  assert.equal((await s.quote(buyer, { lines })).totalCents, 7395);
  const current = await s.quote(buyer, { lines: [lines[1]] });
  assert.equal(current.totalCents, 5395);
  assert.equal(current.shippingCents, 495);
  assert.equal(s.order(buyer, earlier.id).totalCents, 3490);
  assert.deepEqual(await read(), stock);
});

test("a stale row, foreign store, unsupported price or bad pack prevents all changes", (t) => {
  const { s, a, b, admin, buyer } = start(t);
  const [one, two] = propose.lines;
  const launch = (r) =>
    changePrices(s, a, { ...propose, lines: [one, { ...two, ...r }] });
  assert.throws(() => launch({ version: 2 }), /STALE_PRICE_SHEET/);
  assert.throws(() => launch({ before: 5900 }), /STALE_PRICE_SHEET/);
  assert.throws(() => launch({ offerId: "b2" }), /NOT_FOUND/);
  assert.throws(() => launch({ pack: 1 }), /INVALID_PRICE_SHEET/);
  for (const after of [1.2, -5, 0, 100000001, "4995", 5990, null])
    assert.throws(() => launch({ after }), /INVALID_PRICE_SHEET/);
  for (const lines of [
    [],
    [one, one],
    new Array(51).fill(one),
    null,
    {},
    [null],
  ])
    assert.throws(
      () => changePrices(s, a, { ...propose, lines }),
      /INVALID_PRICE_SHEET/,
    );
  for (const u of [b, admin, buyer])
    assert.throws(() => changePrices(s, u, propose), /FORBIDDEN/);
  assert.throws(() => priceSheets(s, buyer), /FORBIDDEN/);
  const w = s.receivers["test-a"];
  w.supportsOffer = (row) => row.price !== 4900;
  assert.throws(() => launch({}), /OFFER_BINDING_REQUIRED/);
  assert.deepEqual(offerState(s), fresh);
  assert.deepEqual(records(s), []);
  w.supportsOffer = () => true;
  changePrices(s, a, propose);
  w.supportsOffer = (row) => row.sku !== "pot-pack";
  assert.equal(priceSheets(s, admin)[0].ready, false);
  assert.throws(() => changePrices(s, admin, accept), /OFFER_BINDING_REQUIRED/);
  assert.deepEqual(offerState(s), fresh);
  assert.deepEqual(records(s), [["propose", 1]]);
});

test("withdrawal, refusal and resubmission advance only the private revision, never stale decisions", (t) => {
  const { s, a, admin } = start(t);
  changePrices(s, a, propose);
  assert.throws(() => s.setPrice(a, "a1", 3500, 1), /PRICE_SHEET_PENDING/);
  assert.throws(() => changePrices(s, a, accept), /FORBIDDEN/);
  assert.throws(
    () => changePrices(s, a, { ...propose, version: 1 }),
    /STALE_PRICE_SHEET/,
  );
  const withdraw = { seller, action: "withdraw", version: 1 };
  assert.throws(() => changePrices(s, admin, withdraw), /FORBIDDEN/);
  changePrices(s, a, withdraw);
  assert.throws(() => changePrices(s, admin, accept), /STALE_PRICE_SHEET/);
  assert.throws(() => changePrices(s, a, propose), /STALE_PRICE_SHEET/);
  changePrices(s, a, { ...propose, version: 2 });
  assert.throws(() => changePrices(s, admin, accept), /STALE_PRICE_SHEET/);
  const refusal = {
    seller,
    action: "decline",
    reason: "checkPrice",
    version: 3,
  };
  assert.throws(
    () => changePrices(s, admin, { ...refusal, reason: "suspension" }),
    /INVALID_PRICE_SHEET/,
  );
  changePrices(s, admin, refusal);
  assert.equal(priceSheets(s, a)[0].reason, "checkPrice");
  assert.deepEqual(offerState(s), fresh);
  s.setPrice(a, "a1", 2990, 1);
  assert.throws(
    () => changePrices(s, a, { ...propose, version: 4 }),
    /STALE_PRICE_SHEET/,
  );
  assert.deepEqual(records(s), [
    ["propose", 1],
    ["withdraw", 2],
    ["propose", 3],
    ["decline", 4],
  ]);
});

test("an interrupted statement cannot leave an updated first offer, audit entry or partially approved sheet", (t) => {
  const { s, a, admin } = start(t);
  changePrices(s, a, propose);
  s.db
    .exec(`CREATE TEMP TRIGGER stop_second BEFORE UPDATE OF price ON offers WHEN OLD.id='a2'
 BEGIN SELECT RAISE(ABORT,'Second row unavailable'); END`);
  assert.throws(() => changePrices(s, admin, accept), /Second row unavailable/);
  assert.deepEqual(offerState(s), fresh);
  assert.equal(records(s).length, 1);
  assert.equal(
    s.db
      .prepare(
        "SELECT count(*) n FROM audit WHERE action='price-sheet-approve'",
      )
      .get().n,
    0,
  );
  s.db.exec("DROP TRIGGER stop_second");
  const reopened = new CommerceStore({
    path: s.db.location(),
    receivers: s.receivers,
    checkoutPolicy: "separate",
  });
  try {
    assert.deepEqual(priceSheets(reopened, admin)[0], priceSheets(s, admin)[0]);
    changePrices(reopened, admin, accept);
  } finally {
    reopened.close();
  }
  changePrices(s, admin, accept);
  assert.equal(
    s.db
      .prepare(
        "SELECT count(*) n FROM audit WHERE action='price-sheet-approve'",
      )
      .get().n,
    1,
  );
  assert.deepEqual(offerState(s), accepted);
});

test("a recalled product is never repriced and a suspended shop must resubmit after reopening", (t) => {
  const { s, a, admin } = start(t);
  changePrices(s, a, propose);
  s.approve(admin, seller, "suspended");
  assert.equal(priceSheets(s, a)[0].reason, "suspension");
  assert.deepEqual(priceSheets(s, admin), []);
  assert.throws(
    () => changePrices(s, a, { ...propose, version: 2 }),
    /SELLER_SUSPENDED/,
  );
  s.approve(admin, seller, "approved");
  assert.throws(() => changePrices(s, admin, accept), /STALE_PRICE_SHEET/);
  assert.deepEqual(offerState(s), fresh);
  changePrices(s, a, { ...propose, version: 2 });
  recallProduct(s, admin, { productId: "pot", reason: "labelling" });
  assert.equal(priceSheets(s, admin)[0].ready, false);
  assert.throws(
    () => changePrices(s, admin, { ...accept, version: 3 }),
    /PRODUCT_RECALLED/,
  );
  assert.deepEqual(s.catalog(), []);
  assert.equal(s.operatorOffers(admin).find((o) => o.id === "a1").price, 2995);
  changePrices(s, admin, {
    seller,
    action: "decline",
    version: 3,
    reason: "checkStock",
  });
  assert.deepEqual(priceSheets(s, admin), []);
});

test("independent decision, issuer role, no public sheet or contact data and exactly one acceptance over HTTP", async (t) => {
  const { s, a, b, buyer, admin } = start(t);
  const handler = createCommerceHandler({ store: s, origin: ORIGIN });
  const get = async (user, body, path = body ? "offers/prices" : "offers") => {
    const r = await handler(
      new Request(ORIGIN + "/api/commerce/" + path, {
        method: body ? "POST" : "GET",
        headers: {
          origin: ORIGIN,
          "content-type": "application/json",
          cookie: "borvat-test=" + user,
        },
        ...(body && { body: JSON.stringify(body) }),
      }),
    );
    return [r.status, await r.json()];
  };
  assert.equal((await get(buyer, propose))[0], 403);
  assert.equal((await get(a, propose))[0], 200);
  assert.equal((await get(admin, { ...accept, lines: propose.lines }))[0], 422);
  assert.equal((await get(a, accept))[0], 403);
  assert.equal((await get(buyer))[0], 403);
  assert.deepEqual((await get(b))[1].priceSheets, []);
  const pending = (await get(admin))[1].priceSheets;
  assert.equal(pending.length, 1);
  assert.deepEqual(Object.keys(pending[0]).sort(), [
    "action",
    "at",
    "canReview",
    "lines",
    "ready",
    "seller",
    "version",
  ]);
  assert.equal(pending[0].canReview, true);
  const [catalogStatus, catalog] = await get(buyer, null, "catalog");
  assert.equal(catalogStatus, 200);
  assert.equal(JSON.stringify(catalog).includes("priceSheets"), false);
  assert.equal(JSON.stringify(catalog).includes("2495"), false);
  s.db.prepare("UPDATE users SET seller=? WHERE id='admin'").run(seller);
  assert.equal((await get(admin))[1].priceSheets[0].canReview, false);
  assert.equal((await get(admin, accept))[0], 403);
  assert.deepEqual(offerState(s), fresh);
  s.db.exec("UPDATE users SET seller=NULL WHERE id='admin'");
  const [p, q] = await Promise.all([get(admin, accept), get(admin, accept)]);
  assert.deepEqual(p, q);
  assert.equal(p[0], 200);
  assert.deepEqual(offerState(s), accepted);
  assert.deepEqual(records(s), [
    ["propose", 1],
    ["approve", 2],
  ]);
  assert.deepEqual((await get(admin))[1].priceSheets, []);
  assert.equal((await get(a))[1].priceSheets[0].action, "approve");
});

test("an offer not present in the sheet may still be edited and a new sheet may not submit a draft", (t) => {
  const { s, a, admin } = start(t);
  changePrices(s, a, { ...propose, lines: [propose.lines[0]] });
  s.setPrice(a, "a2", 5555, 1);
  changePrices(s, admin, accept);
  assert.equal(s.catalog().find((o) => o.id === "a1").price, 2495);
  assert.equal(
    s.catalog().some((o) => o.id === "a2"),
    false,
  );
  assert.throws(
    () =>
      changePrices(s, a, {
        ...propose,
        version: 2,
        lines: [{ ...propose.lines[1], version: 2, before: 5555 }],
      }),
    /STALE_PRICE_SHEET/,
  );
});

test("approval while the warehouse is answering cannot freeze a quote with half-old commercial terms", async (t) => {
  const { s, a, admin, buyer } = start(t);
  changePrices(s, a, propose);
  const w = s.receivers["test-a"];
  const availability = w.availability.bind(w);
  w.availability = async () => {
    const quantities = await availability();
    changePrices(s, admin, accept);
    return quantities;
  };
  const lines = propose.lines.map(({ offerId }) => ({ offerId, quantity: 1 }));
  await assert.rejects(s.quote(buyer, { lines }), /QUOTE_CHANGED/);
  assert.equal(s.db.prepare("SELECT count(*) n FROM quotes").get().n, 0);
  assert.equal(orders(s), 0);
  assert.deepEqual(offerState(s), accepted);
  w.availability = availability;
  const quote = await s.quote(buyer, { lines });
  assert.equal(quote.totalCents, 7395);
  assert.deepEqual(
    quote.lines.map((l) => l.version),
    [2, 2],
  );
});

test("50 item changes are committed as a unit and the HTTP size limit leaves room for a complete proposal", async (t) => {
  const { s, a, admin } = start(t);
  const lines = Array.from({ length: 50 }, (_, i) => {
    const offerId = "bulk-" + String(i).padStart(123, "0");
    s.db
      .prepare(
        `INSERT INTO offers SELECT ?,product,sku,seller,price,pack,version,state,info FROM offers WHERE id='a1'`,
      )
      .run(offerId);
    return { offerId, version: 1, before: 2995, after: 10000 + i };
  });
  const handler = createCommerceHandler({ store: s, origin: ORIGIN });
  const r = await handler(
    new Request(ORIGIN + "/api/commerce/offers/prices", {
      method: "POST",
      headers: {
        origin: ORIGIN,
        "content-type": "application/json",
        cookie: "borvat-test=" + a,
      },
      body: JSON.stringify({ ...propose, lines }),
    }),
  );
  assert.equal(r.status, 200);
  assert.equal(priceSheets(s, admin)[0].lines.length, 50);
  changePrices(s, admin, accept);
  const current = s.catalog().filter((row) => row.id.startsWith("bulk-"));
  assert.equal(current.length, 50);
  assert.deepEqual(
    current.map((o) => o.price),
    lines.map((o) => o.after),
  );
  assert.ok(current.every((o) => o.version === 2));
  assert.equal(records(s).length, 2);
});
