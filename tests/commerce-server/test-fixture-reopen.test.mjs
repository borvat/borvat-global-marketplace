import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  mkdtempSync,
  rmSync,
  existsSync,
  writeFileSync,
  readFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setupLab } from "../../scripts/commerce-integration/lab/setup.mjs";
import {
  refundCredit,
  testCapture,
} from "../../packages/commerce-server/refunds.mjs";
import { checkout } from "./_payments-support.mjs";
import { simulateParcel } from "../../packages/commerce-server/test-shipments.mjs";
import { buyerOrderLinkLab } from "../../scripts/commerce-integration/lab/buyer-order-link.mjs";
import { accounts } from "../../apps/marketplace/scripts/identity-lab/accounts.mjs";

const catalog = {
  mode: "synthetic-memory-only",
  version: "borvat.catalog.v1",
  stores: ["a", "b"].map((id) => ({
    id: "seller-" + id,
    companyId: "test-" + id,
    name: "Synthetic " + id,
  })),
  products: [{ id: "prd_001", title: "Test", category: "Wonen", media: [] }],
  skus: [
    {
      id: "fixture-single",
      productId: "prd_001",
      references: [],
      packQuantity: 1,
      variant: "Single",
    },
  ],
  offers: ["a", "b"].map((id) => ({
    id: "offer-" + id,
    skuId: "fixture-single",
    storeId: "seller-" + id,
    priceCents: 2000,
    availabilityExample: 10,
    state: "published",
    countries: ["NL"],
  })),
};

test("synthetic two-seller invoice references and stock survive reopening without re-seeding", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "borvat-reopen-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const options = {
    persistent: { dir, fixtureKey: randomBytes(32).toString("hex") },
  };
  let lab = setupLab(catalog, options);
  t.after(() => lab.close());
  assert.equal(lab.store.checkoutPolicy, "combined");
  const buyer = lab.store.createSession().token;
  const auth = (id) => {
    const actor = lab.users.find((u) => u.id === id);
    return lab.store.login(actor.email, actor.password, null, id).token;
  };
  const roles = Object.fromEntries(
    ["admin", "seller-a", "seller-b"].map((id) => [id, auth(id)]),
  );
  const price = await lab.store.quote(buyer, {
    lines: [
      { offerId: "offer-a", quantity: 2 },
      { offerId: "offer-b", quantity: 1 },
    ],
  });
  const result = lab.store.place(buyer, {
    quoteId: price.id,
    checkout,
    idempotencyKey: "fixture-reopen-order",
  });
  await lab.store.reserveOrder(buyer, result.id);
  await lab.store.startPayment(buyer, result.id, lab.provider);
  await testCapture(lab.store, roles.admin, result.id, lab.provider);
  for (const seller of ["seller-a", "seller-b"]) {
    for (const step of ["pick", "pack", "ship", "invoice"]) {
      await lab.store.executePortion(
        roles[seller],
        result.id,
        seller,
        step,
        {},
        step,
      );
    }
  }
  const before = lab.store.order(buyer, result.id);
  assert.equal(before.portions.length, 2);
  assert.ok(
    before.portions.every(
      (p) => p.state === "invoiced" && p.references.invoice.reference,
    ),
  );
  const sellerBStatement = lab.store.order(roles["seller-b"], result.id)
    .portions[0].illustration;
  assert.equal(sellerBStatement.invoiceCents, 2000);
  const stock = await lab.store.receivers["test-a"].availability();
  lab.close();
  assert.ok(existsSync(join(dir, "orders.sqlite")));
  assert.throws(
    () =>
      setupLab(catalog, {
        persistent: {
          ...options.persistent,
          fixtureKey: randomBytes(32).toString("hex"),
        },
      }),
    /fixture/i,
  );
  lab = setupLab(catalog, options);
  assert.deepEqual(lab.store.order(buyer, result.id), before);
  assert.deepEqual(await lab.store.receivers["test-a"].availability(), stock);
  const a = auth("seller-a");
  assert.equal(lab.store.order(a, result.id).portions.length, 1);
  await lab.store.executePortion(
    a,
    result.id,
    "seller-a",
    "invoice",
    {},
    "invoice",
  );
  assert.deepEqual(lab.store.order(buyer, result.id), before);
  const admin = auth("admin");
  await lab.store.executePortion(
    a,
    result.id,
    "seller-a",
    "receipt",
    {},
    "receipt",
  );
  lab.store.requestReturn(buyer, result.id, "offer-a", 1);
  lab.store.seeReturn(a, result.id, "seller-a");
  await lab.store.executePortion(
    a,
    result.id,
    "seller-a",
    "return",
    { lineId: "fixture-single", quantity: 1 },
    "return",
  );
  await lab.store.executePortion(
    a,
    result.id,
    "seller-a",
    "credit",
    {},
    "credit",
  );
  await refundCredit(
    lab.store,
    admin,
    result.id,
    { sellerId: "seller-a" },
    lab.provider,
  );
  await lab.store.executePortion(
    a,
    result.id,
    "seller-a",
    "refund",
    {},
    "refund",
  );
  const after = lab.store.order(buyer, result.id);
  assert.equal(after.portions[0].references.credit.totalCents, 2000);
  assert.equal(after.portions[0].state, "refund_recorded");
  assert.deepEqual(after.portions[1], before.portions[1]);
  const viewA = lab.store.order(a, result.id).portions[0].illustration;
  assert.equal(viewA.invoiceCents, 4000);
  assert.equal(viewA.creditCents, 2000);
  assert.deepEqual(
    lab.store.order(roles["seller-b"], result.id).portions[0].illustration,
    sellerBStatement,
  );
  lab.close();
  lab = setupLab(catalog, options);
  assert.deepEqual(lab.store.order(buyer, result.id), after);
});

test("the reopen fixture never claims or overwrites an unrelated storage directory", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "borvat-unrelated-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const existing = join(dir, "orders.sqlite");
  writeFileSync(existing, "not a synthetic fixture");
  assert.throws(
    () =>
      setupLab(catalog, {
        persistent: { dir, fixtureKey: randomBytes(32).toString("hex") },
      }),
    /fixture/i,
  );
  assert.equal(readFileSync(existing, "utf8"), "not a synthetic fixture");
  assert.equal(existsSync(join(dir, ".borvat-synthetic-only")), false);
});

test("protected HTTPS rehearsal runs one synthetic checkout, invoice and partial return across restart", async (t) => {
  const { createCommerceHandler, createPrivateSyntheticHandler } =
    await import("../../packages/commerce-server/http.mjs");
  const dir = mkdtempSync(join(tmpdir(), "borvat-https-rehearsal-"));
  const key = () => randomBytes(32).toString("hex");
  const options = { persistent: { dir, fixtureKey: key() } };
  const gate = key();
  const origin = "https://borvat-synthetic-preview.onrender.com";
  const authorization =
    "Basic " + Buffer.from("preview:" + gate).toString("base64");
  let lab = setupLab(catalog, options);
  t.after(() => {
    lab.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const createHandler = () =>
    createPrivateSyntheticHandler({
      store: lab.store,
      provider: lab.provider,
      gate,
      origin,
    });
  let handle = createHandler();
  const send = async (
    path,
    body,
    session,
    { allowed = true, from = origin, target = origin } = {},
  ) => {
    const headers = {
      ...(allowed && { authorization }),
      ...(session && { cookie: session }),
    };
    if (body !== undefined)
      Object.assign(headers, {
        "content-type": "application/json",
        origin: from,
      });
    return handle(
      new Request(target + "/api/commerce/" + path, {
        method: body === undefined ? "GET" : "POST",
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
  };
  const ok = async (...args) => {
    const r = await send(...args);
    const data = await r.json();
    assert.ok(r.ok, JSON.stringify(data));
    return data;
  };
  const login = async (id) => {
    const u = lab.users.find((item) => item.id === id);
    const r = await send("login", { email: u.email, password: u.password });
    assert.equal(r.status, 200);
    return r.headers.get("set-cookie").split(";")[0];
  };
  assert.equal(
    (await send("catalog", undefined, undefined, { allowed: false })).status,
    401,
  );
  assert.equal(
    (
      await send("catalog", undefined, undefined, {
        target: "https://different-preview.onrender.com",
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await send("session", {}, undefined, {
        from: "https://foreign.example.test",
      })
    ).status,
    403,
  );
  // The buyer UI deliberately hides Studio/curated collections without the
  // explicit fixture capability, even when the regular catalogue is healthy.
  const protectedCatalog = await ok("catalog");
  assert.equal(protectedCatalog.collections, true);
  const guestResponse = await send("session", {});
  assert.equal(guestResponse.status, 201);
  const cookie = guestResponse.headers.get("set-cookie");
  assert.match(cookie, /^__Host-borvat-test=/);
  assert.match(cookie, /HttpOnly; SameSite=Strict;.* Secure/);
  const buyer = cookie.split(";")[0];
  const admin = await login("admin");
  const a = await login("seller-a");
  const b = await login("seller-b");
  const weekly = "seller-weekly-preview";
  const standard = createCommerceHandler({ store: lab.store, origin });
  assert.equal((await ok("offers", undefined, a)).weeklyPreview, true);
  assert.equal((await ok("offers", undefined, admin)).weeklyPreview, undefined);
  const normalOffers = await standard(new Request(origin + "/api/commerce/offers", {
    headers: { cookie: a },
  }));
  assert.equal(normalOffers.status, 200);
  assert.equal((await normalOffers.json()).weeklyPreview, undefined);
  assert.equal((await standard(new Request(origin + "/api/commerce/" + weekly, {
    headers: { cookie: a },
  }))).status, 404);
  assert.equal((await send(weekly, undefined, a, { allowed: false })).status, 401);
  assert.equal((await send(weekly, undefined, buyer)).status, 403);
  assert.equal((await send(weekly, undefined, admin)).status, 403);
  assert.equal((await send(weekly, {}, a)).status, 405);
  assert.equal((await send(weekly + "?seller=seller-b", undefined, a)).status, 422);
  const quote = await ok(
    "quote",
    {
      lines: [
        { offerId: "offer-a", quantity: 2 },
        { offerId: "offer-b", quantity: 1 },
      ],
    },
    buyer,
  );
  const input = {
    quoteId: quote.id,
    checkout,
    idempotencyKey: "synthetic-https-order",
  };
  assert.equal(
    (
      await send(
        "orders",
        { ...input, checkout: { ...checkout, email: "outside@example.com" } },
        buyer,
      )
    ).status,
    422,
  );
  const saved = await ok("orders", input, buyer);
  const base = "orders/" + saved.id;
  await ok(base + "/pay", {}, buyer);
  await ok(base + "/payment-simulator", { status: "succeeded" }, admin);
  const step = (seller, session, action, payload = {}) =>
    ok(
      base + "/action",
      { sellerId: seller, action, payload, key: action },
      session,
    );
  for (const [seller, cookie] of [
    ["seller-a", a],
    ["seller-b", b],
  ]) {
    for (const action of ["pick", "pack", "ship", "invoice"])
      await step(seller, cookie, action);
  }
  const both = await ok(base, undefined, buyer);
  assert.equal(both.portions.length, 2);
  assert.ok(
    both.portions.every(
      (part) => part.state === "invoiced" && part.references.invoice.reference,
    ),
  );
  const notice = {
    sellerId: "seller-a", revision: 0, items: [{ offerId: "offer-a", units: 1 }], language: "en",
  };
  const noticePath = base + "/withdraw";
  assert.equal((await standard(new Request(origin + "/api/commerce/" + noticePath, {
    method: "POST", headers: { cookie: buyer, origin, "content-type": "application/json" },
    body: JSON.stringify(notice),
  }))).status, 404);
  const receipt = await ok(noticePath, notice, buyer);
  assert.equal((await ok(noticePath, notice, buyer)).id, receipt.id);
  assert.equal((await send(base + "/withdrawal-seen", { id: receipt.id }, b)).status, 404);
  const confirmed = await ok(base + "/withdrawal-seen", { id: receipt.id }, a);
  assert.equal(confirmed.seenBy, "seller");
  const proof = await ok(base + "/withdrawal-receipt", { id: receipt.id }, buyer);
  const plain = proof.message.match(/Content-Type: text\/plain[^\r]*\r\nContent-Transfer-Encoding: base64\r\n\r\n([\s\S]+?)\r\n--/);
  assert.ok(plain);
  assert.match(Buffer.from(plain[1], "base64").toString("utf8"), /no email was sent/i);
  const withNotice = await ok(base, undefined, buyer);
  assert.deepEqual(withNotice.portions[1], both.portions[1]);
  lab.close();
  lab = setupLab(catalog, options);
  handle = createHandler();
  assert.deepEqual((await ok(base, undefined, buyer)).portions, withNotice.portions);
  assert.deepEqual(await ok(base + "/withdrawal-receipt", { id: receipt.id }, buyer), proof);
  assert.equal((await ok(base, undefined, b)).portions.length, 1);
  const deliver = (sellerId) => {
    // Carrier events are seeded by the local fixture, not enabled over HTTPS.
    const token = admin.slice(admin.indexOf("=") + 1);
    const parcel = lab.store.order(token, saved.id).portions
      .find((p) => p.sellerId === sellerId).shipment;
    for (const [i, stage] of ["collected", "transit", "out", "delivered"].entries())
      simulateParcel(lab.store, token, saved.id, {
        sellerId, parcel: parcel.id, version: parcel.version + i, stage,
      });
  };
  await step("seller-b", b, "receipt");
  deliver("seller-b");
  const bBefore = await ok(weekly, undefined, b);
  assert.equal(bBefore.seller, "seller-b");
  assert.equal(bBefore.simulation, true);
  assert.equal(bBefore.grossCents, 2000);
  assert.equal(bBefore.weeks.length, 1);
  await step("seller-a", a, "receipt");
  deliver("seller-a");
  await ok(base + "/return-notice", { offerId: "offer-a", units: 1 }, buyer);
  await ok(base + "/return-seen", { sellerId: "seller-a" }, a);
  await step("seller-a", a, "return", {
    lineId: "fixture-single",
    quantity: 1,
  });
  await step("seller-a", a, "credit");
  assert.equal(
    (await send(base + "/refund-credit", { sellerId: "seller-a" }, b)).status,
    403,
  );
  await ok(base + "/refund-credit", { sellerId: "seller-a" }, admin);
  await step("seller-a", a, "refund");
  const after = await ok(base, undefined, buyer);
  assert.equal(after.portions[0].references.credit.totalCents, 2000);
  assert.equal(after.portions[0].state, "refund_recorded");
  assert.equal(after.portions[1].references.invoice.reference, both.portions[1].references.invoice.reference);
  const aAfter = await ok(weekly, undefined, a);
  const bAfter = await ok(weekly, undefined, b);
  assert.equal(aAfter.seller, "seller-a");
  assert.equal(aAfter.grossCents, 4000);
  assert.equal(aAfter.creditedCents, 2000);
  assert.equal(aAfter.weeks.length, 1);
  assert.deepEqual(bAfter.weeks, bBefore.weeks);
  assert.equal(bAfter.creditedCents, 0);
});

test("the explicitly linked synthetic order stays visible to the same buyer after reopening SQLite", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "borvat-buyer-reopen-"));
  const options = { persistent: { dir, fixtureKey: randomBytes(32).toString("hex") } };
  let lab = setupLab(catalog, options);
  t.after(() => {
    lab.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const guest = lab.store.createSession().token;
  const quote = await lab.store.quote(guest, { lines: [{ offerId: "offer-a", quantity: 1 }] });
  const { id } = lab.store.place(guest, { quoteId: quote.id, checkout, idempotencyKey: "buyer-link-reopen" });
  const ctx = { country: "NL", language: "nl", destination: "/discover" };
  let book = accounts();
  const previous = book.original(book.guest(ctx), "mail");
  assert.equal(buyerOrderLinkLab(lab.store, book).link({ account: previous, guest, orderId: id }), true);
  lab.close();

  lab = setupLab(catalog, options);
  book = accounts();
  const after = buyerOrderLinkLab(lab.store, book);
  assert.equal(after.read(previous, id), null);
  const second = book.original(book.guest(ctx), "google");
  assert.equal(after.read(second, id), null);
  assert.equal(after.link({ account: second, orderId: id, guest }), false);
  const same = book.original(book.guest(ctx), "mail");
  assert.deepEqual(after.read(same, id), { id, paymentStatus: "not_started", simulation: true });
  assert.equal(lab.store.order(guest, id).id, id);
});
