import test from "node:test";
import assert from "node:assert/strict";
import { setupLab } from "../../scripts/commerce-integration/lab/setup.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
import { checkout } from "./_payments-support.mjs";

test("an invited merchant receives its first simulated Belgian order only after two independent approvals", async (t) => {
  const product = "prd_015", sku = "headphones-test";
  const original = {
    id: "demo-offer-headphones-a", skuId: sku, storeId: "demo-a",
    priceCents: 7250, availabilityExample: 6, state: "published", countries: ["BE", "NL"],
  };
  const lab = setupLab({
    mode: "synthetic-memory-only", version: "borvat.catalog.v1",
    stores: [{ id: "demo-a", companyId: "company-demo-a", name: "Existing seller" }],
    products: [{ id: product, title: "Test headphones", category: "Audio", media: [] }],
    skus: [{ id: sku, productId: product, packQuantity: 1, references: [], variant: "Standard" }],
    offers: [original],
  }, { inviteThird: true });
  t.after(() => lab.close());
  const origin = "http://127.0.0.1:19090";
  const route = createCommerceHandler({
    store: lab.store, origin, payments: { provider: lab.provider, enableTestCapture: true },
  });
  const session = (id) => {
    const user = lab.users.find((u) => u.id === id);
    return lab.store.login(user.email, user.password, null, id).token;
  };
  const shop = session("demo-c"), admin = session("admin"), other = session("demo-a"),
    buyer = lab.store.createSession().token;
  const send = async (path, actor, data, status = 200) => {
    const result = await route(new Request(origin + "/api/commerce/" + path, {
      method: data ? "POST" : "GET",
      headers: { origin, "content-type": "application/json", ...(actor && { cookie: "borvat-test=" + actor }) },
      ...(data && { body: JSON.stringify(data) }),
    }));
    const output = await result.json();
    assert.equal(result.status, status, JSON.stringify(output));
    return output;
  };
  const offerId = "demo-offer-headphones-c";
  const list = async () => (await send("catalog")).offers.filter((o) => o.product === product);
  const quoteInput = { country: "BE", lines: [{ offerId, quantity: 1 }] };
  assert.deepEqual((await list()).map((x) => x.id), [original.id]);
  assert.equal((await send("offers/submit", shop, { offerId, version: 1 }, 403)).error, "SELLER_SUSPENDED");
  await send("applications/submit", shop, { version: 0, country: "BE", support: "fr", terms: true, returns: true });
  await send("applications/review", admin, { seller: "demo-c", version: 1, decision: "accept", checked: true });
  assert.deepEqual((await list()).map((x) => x.id), [original.id]);
  const draft = (await send("offers", shop)).offers.find((o) => o.id === offerId);
  const submitted = await send("offers/submit", shop, { offerId, version: draft.version });
  assert.deepEqual((await list()).map((x) => x.id), [original.id]);
  await send("offers/review", admin, { offerId, version: submitted.version, decision: "publish" });
  assert.deepEqual((await list()).map((o) => [o.id, o.available]).sort(),
    [[original.id, 6], [offerId, 3]]);
  const quote = await send("quote", buyer, quoteInput, 201);
  const saved = await send("orders", buyer, {
    quoteId: quote.id, idempotencyKey: "onboarded-shop-first-sale",
    checkout: { ...checkout, country: "BE", postalCode: "1000", city: "Brussel", phone: "+32 470 123456" },
  }, 201);
  const path = "orders/" + saved.id;
  await send(path + "/pay", buyer, {});
  await send(path + "/payment-simulator", admin, { status: "succeeded" });
  const own = await send(path, shop);
  assert.equal(own.payment.status, "succeeded");
  assert.deepEqual(own.portions.map((p) => p.sellerId), ["demo-c"]);
  assert.deepEqual(own.lines.map((l) => [l.offerId, l.unitPriceCents]), [[offerId, 6850]]);
  for (const action of ["pick", "pack", "ship", "invoice"])
    await send(path + "/action", shop, { sellerId: "demo-c", action, key: action, payload: {} });
  const invoice = (await send(path, buyer)).portions[0].references.invoice;
  assert.ok(invoice.reference);
  assert.equal(invoice.totalCents, quote.totalCents);
  await send(path, other, undefined, 404);
  assert.deepEqual((await list()).map((o) => [o.id, o.available]).sort(),
    [[original.id, 6], [offerId, 2]]);
});
