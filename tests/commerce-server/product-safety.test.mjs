import assert from "node:assert/strict";
import { test } from "node:test";
import { demoProduct } from "../../packages/markets/demo-product.mjs";
import {
  installSheets,
  recallProduct,
  sheetIssue,
} from "../../packages/commerce-server/product-safety.mjs";
import { DatabaseSync } from "node:sqlite";
import { cart, checkout, paymentHarness } from "./_payments-support.mjs";

const productId = "prd_001";
const recall = { productId, reason: "labelling" };
test("a missing or restricted file, contact or localized instructions cannot release a test product", async (t) => {
  const sheet = demoProduct(productId);
  assert.equal(sheetIssue(sheet), null);
  assert.equal(sheetIssue({ ...sheet, restricted: true }), "restricted");
  assert.equal(sheetIssue({ ...sheet, model: "" }), "incomplete");
  assert.equal(sheetIssue({ ...sheet, manufacturer: null }), "contacts");
  assert.equal(
    sheetIssue({ ...sheet, responsible: { ...sheet.responsible, email: "" } }),
    "contacts",
  );
  const { nl, de, fr } = sheet.instruction;
  assert.equal(sheetIssue({ ...sheet, instruction: { nl, de, fr } }), null);
  for (const lang of ["nl", "de", "fr"]) {
    assert.equal(
      sheetIssue({
        ...sheet,
        instruction: { ...sheet.instruction, [lang]: " " },
      }),
      "instructions",
    );
  }
  for (const products of [
    [],
    [{ ...sheet, restricted: true }],
    [{ ...sheet, instruction: { ...sheet.instruction, fr: "" } }],
  ]) {
    const h = paymentHarness(t, { products });
    assert.equal(h.store.catalog().length, 0);
    await assert.rejects(h.store.quote(h.guest, cart), /OFFER_UNAVAILABLE/);
    const [offer] = h.store.operatorOffers(h.seller);
    assert.equal(offer.state, "draft");
    assert.ok(offer.productIssue);
    assert.throws(
      () => h.store.submitOffer(h.seller, offer.id, offer.version),
      /PRODUCT_INFO_REQUIRED/,
    );
  }
});

test("contradictory variant, pack or parent assignments for one SKU require review", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE product_sheets(product TEXT, model TEXT, issue TEXT, public_info TEXT)",
  );
  try {
    const a = {
      sku: "one",
      product: "common",
      pack: 1,
      info: { title: "Example", variant: "Standard" },
    };
    for (const other of [
      { pack: 2 },
      { product: "other" },
      { info: { ...a.info, title: "Conflicting" } },
      { info: { ...a.info, variant: "Alternative" } },
    ])
      assert.throws(
        () => installSheets(db, [], [a, { ...a, ...other }]),
        /AMBIGUOUS_PRODUCT/,
      );
    assert.doesNotThrow(() =>
      installSheets(db, [], [a, { ...a, pack: 2, sku: "another" }]),
    );
  } finally {
    db.close();
  }
});

test("recall is product-wide, stops outstanding quotes and creates one private in-app notice per affected order", async (t) => {
  const h = paymentHarness(t),
    s = h.store;
  const order = await h.reservedOrder(),
    other = await h.reservedOrder();
  await s.cancelUnpaid(h.guest, other.id);
  const quote = await s.quote(h.guest, cart);
  const endpoint = "/api/commerce/admin/recalls";
  const call = (path, cookie, body) =>
    h.handler(h.request(path, { cookie, body }));
  assert.equal((await call(endpoint, h.seller, recall)).status, 403);
  assert.equal(
    (await call(endpoint, h.admin, { ...recall, reason: "" })).status,
    400,
  );
  assert.equal((await call(endpoint, h.admin, recall)).status, 200);
  assert.equal(
    (await (await call(endpoint, h.admin, recall)).json()).duplicate,
    true,
  );
  assert.equal(
    (await call(endpoint, h.admin, { ...recall, reason: "safety" })).status,
    409,
  );
  assert.equal(s.catalog().length, 0);
  assert.equal(
    s.operatorOffers(h.admin).filter((o) => o.productIssue === "recall").length,
    2,
  );
  const [offer] = s.operatorOffers(h.seller);
  assert.throws(
    () => s.submitOffer(h.seller, offer.id, offer.version),
    /PRODUCT_RECALLED/,
  );
  assert.throws(
    () =>
      s.place(h.guest, {
        quoteId: quote.id,
        checkout,
        idempotencyKey: "stale",
      }),
    /QUOTE_CHANGED/,
  );
  await assert.rejects(s.quote(h.guest, cart), /OFFER_UNAVAILABLE/);
  await assert.rejects(
    s.startPayment(h.guest, order.id, h.provider),
    /PRODUCT_RECALLED/,
  );
  assert.throws(
    () =>
      s.simulatePayment(h.admin, order.id, {
        status: "succeeded",
        eventId: "demo",
        reference: "SIM",
      }),
    /PRODUCT_RECALLED/,
  );
  assert.equal(s.order(h.guest, other.id).productNotices.length, 0);
  const notice = s.order(h.guest, order.id).productNotices;
  assert.equal(notice.length, 1);
  assert.equal(notice[0].reason, recall.reason);
  assert.equal(s.admin(h.admin).products[0].affected, 1);
  const path = "/api/commerce/orders/" + order.id + "/recall-seen";
  assert.equal(
    (await call(path, s.createSession().token, { productId })).status,
    404,
  );
  assert.equal((await call(path, h.seller, { productId })).status, 403);
  for (let i = 0; i < 2; i++)
    assert.equal((await call(path, h.guest, { productId })).status, 200);
  assert.ok(s.order(h.guest, order.id).productNotices[0].seenAt);
  assert.equal(s.order(h.seller, order.id).productNotices[0].seenAt, undefined);
  assert.equal(s.admin(h.admin).products[0].seen, 1);
  assert.equal(
    h.count("SELECT count(*) FROM audit WHERE action='product-recall'"),
    1,
  );
  assert.equal(
    h.count("SELECT count(*) FROM audit WHERE action='recall-seen'"),
    1,
  );
  assert.equal(s.order(h.guest, order.id).payment.status, "not_started");
  assert.ok(
    (await s.cancelUnpaid(h.guest, order.id)).portions.every(
      (p) => p.state === "cancelled",
    ),
  );
});

test("revocation during a warehouse read prevents the pending quote", async (t) => {
  const h = paymentHarness(t);
  h.store.receivers["TEST-A"].availability = async () => {
    recallProduct(h.store, h.admin, recall);
    return { "TEST-C1": 3 };
  };
  await assert.rejects(h.store.quote(h.guest, cart), /OFFER_UNAVAILABLE/);
  assert.equal(h.count("SELECT count(*) FROM quotes"), 0);
});
test("a recall stops physical dispatch without changing past amounts or voiding payment evidence", async (t) => {
  const h = paymentHarness(t),
    s = h.store;
  const order = await h.reservedOrder();
  s.simulatePayment(h.admin, order.id, {
    status: "succeeded",
    eventId: "demo",
    reference: "SIM",
  });
  await s.executePortion(h.seller, order.id, "seller-a", "pick");
  recallProduct(s, h.admin, recall);
  await assert.rejects(
    s.executePortion(h.seller, order.id, "seller-a", "pack"),
    /PRODUCT_RECALLED/,
  );
  await assert.rejects(
    s.executePortion(h.admin, order.id, "seller-b", "pick"),
    /PRODUCT_RECALLED/,
  );
  assert.equal(s.order(h.guest, order.id).totalCents, order.totalCents);
  assert.equal(s.order(h.guest, order.id).payment.status, "succeeded");
  assert.equal(
    s.requestReturn(h.guest, order.id, cart.lines[0].offerId, 1).portions[0]
      .returnNotice.units,
    1,
  );
});
test("an operator associated with the store cannot review their own seller or offer", (t) => {
  const h = paymentHarness(t),
    s = h.store;
  const [offer] = s.operatorOffers(h.seller);
  const draft = s.setPrice(h.seller, offer.id, 2100, offer.version);
  const submitted = s.submitOffer(h.seller, offer.id, draft.version);
  // Model a subsequent membership change in the disposable fixture only.
  s.db.prepare("UPDATE users SET seller=? WHERE id=?").run("seller-a", "admin");
  assert.throws(
    () => s.approve(h.admin, "seller-a", "approved"),
    /INDEPENDENT_REVIEW_REQUIRED/,
  );
  assert.throws(
    () => s.reviewOffer(h.admin, offer.id, submitted.version, "publish"),
    /INDEPENDENT_REVIEW_REQUIRED/,
  );
  assert.equal(s.operatorOffers(h.seller)[0].state, "review");
});
