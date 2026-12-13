import { test } from "node:test";
import assert from "node:assert/strict";
import { checkout } from "./_payments-support.mjs";
import { setupLab } from "../../scripts/commerce-integration/lab/setup.mjs";

function start(t) {
  const seed = {
    mode: "synthetic-memory-only",
    version: "borvat.catalog.v1",
    products: [{ id: "pot", category: "Tuin", title: "Test pot", media: [] }],
    skus: [
      {
        id: "pot-single",
        productId: "pot",
        packQuantity: 1,
        variant: "M",
        references: [],
      },
      {
        id: "pot-pack",
        productId: "pot",
        packQuantity: 2,
        variant: "M",
        references: [],
      },
    ],
    stores: ["a", "b"].map((x) => ({
      id: "seller-" + x,
      companyId: "test-" + x,
      name: "Demo " + x,
    })),
    offers: ["a", "b"].flatMap((x) =>
      [1, 2].map((n) => ({
        id: x + n,
        storeId: "seller-" + x,
        skuId: n === 1 ? "pot-single" : "pot-pack",
        state: "published",
        countries: ["NL", "BE"],
        availabilityExample: 2,
        priceCents: n * 2995,
      })),
    ),
  };
  const lab = setupLab(seed);
  t.after(lab.close);
  const s = lab.store;
  const session = (id) => {
    const u = lab.users.find((u) => u.id === id);
    return s.login(u.email, u.password, null, "lab-user").token;
  };
  const buyer = s.createSession().token,
    admin = session("admin"),
    a = session("seller-a"),
    b = session("seller-b");
  async function place(offerId, key) {
    const quote = await s.quote(buyer, {
      country: "NL",
      lines: [{ offerId, quantity: 1 }],
    });
    const order = s.place(buyer, {
      quoteId: quote.id,
      checkout,
      idempotencyKey: key,
    });
    return s.reserveOrder(buyer, order.id);
  }
  async function ship() {
    const order = await place("a1", "lab-order");
    s.simulatePayment(admin, order.id, {
      status: "succeeded",
      eventId: "lab-event",
      reference: "SIM-LOCAL",
    });
    for (const action of ["pick", "pack", "ship"])
      await s.executePortion(a, order.id, "seller-a", action);
    return order.id;
  }
  return {
    s,
    a,
    b,
    buyer,
    place,
    ship,
    read: async (x = "a") => s.receivers["test-" + x].availability(),
  };
}
test("a local €29.95 item uses exactly one €4.95 delivery charge in the simulated document", async (t) => {
  const { s, a, b, buyer, ship, read } = start(t);
  const id = await ship();
  assert.equal(s.order(buyer, id).totalCents, 3490);
  assert.equal(s.order(a, id).portions[0].invoiceBlocked, false);
  assert.throws(() => s.order(b, id), /NOT_FOUND/);
  const invoice = () => s.executePortion(a, id, "seller-a", "invoice");
  const result = await invoice();
  const doc = result.order.portions[0].references.invoice;
  assert.equal(doc.currency, "EUR");
  assert.equal(doc.shippingCents, 495);
  assert.equal(doc.totalCents, 3490);
  assert.deepEqual((await invoice()).order.portions[0].references.invoice, doc);
  assert.equal((await read())["pot-single"], 1);
  await s.executePortion(a, id, "seller-a", "receipt");
  s.requestReturn(buyer, id, "a1", 1);
  await s.executePortion(a, id, "seller-a", "return", {
    lineId: "pot-single",
    quantity: 1,
  });
  assert.equal((await read())["pot-single"], 2);
  for (const step of ["credit", "refund"])
    await s.executePortion(a, id, "seller-a", step);
  assert.equal(s.order(buyer, id).portions[0].state, "refund_recorded");
  assert.equal(s.order(buyer, id).payment.status, "succeeded");
});
test("paid shipping stays blocked on an unbound adapter and unverified evidence cannot advance the portion", async (t) => {
  const { s, a, ship } = start(t);
  const id = await ship(),
    receiver = s.receivers["test-a"];
  const contract = receiver.shippingContract;
  delete receiver.shippingContract;
  assert.equal(s.order(a, id).portions[0].invoiceBlocked, true);
  const invoice = () => s.executePortion(a, id, "seller-a", "invoice");
  await assert.rejects(invoice(), /SHIPPING_ACCOUNTING_BINDING_REQUIRED/);
  receiver.shippingContract = contract;
  const original = receiver.execute;
  let posts = 0;
  receiver.execute = async (input) => {
    posts++;
    const r = await original(input);
    r.native.totalCents = 2995;
    return r;
  };
  await assert.rejects(invoice(), /SHIPPING_CONFIRMATION_MISMATCH/);
  await assert.rejects(invoice(), /SHIPPING_CONFIRMATION_MISMATCH/);
  assert.equal(posts, 1);
  assert.equal(s.order(a, id).portions[0].state, "shipped");
});
test("packs reserve physical units with independent counters and cancellation restores them once", async (t) => {
  const { s, a, buyer, place, read } = start(t);
  const order = await place("a2", "pack-1");
  assert.equal((await read())["pot-pack"], 2);
  assert.equal((await read("b"))["pot-pack"], 4);
  assert.equal(s.list(a).length, 1);
  for (let i = 0; i < 2; i++)
    await s.cancelUnpaid(buyer, order.id, "buyer-request");
  assert.equal((await read())["pot-pack"], 4);
  assert.equal((await read("b"))["pot-pack"], 4);
});
