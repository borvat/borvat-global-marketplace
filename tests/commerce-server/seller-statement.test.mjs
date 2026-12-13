import { test } from "node:test";
import assert from "node:assert/strict";
import { start } from "./_lab-support.mjs";
import { checkout, paymentHarness } from "./_payments-support.mjs";
import {
  feeShares,
  sellerStatement,
} from "../../packages/commerce-server/seller-statement.mjs";
import {
  testCapture,
  refundCredit,
} from "../../packages/commerce-server/refunds.mjs";

test("the test fee is rounded once per store, allocated by remainder, with a stable cent tie breaker", () => {
  const line = (n, id) => ({
    offerId: id,
    skuId: id,
    unitPriceCents: n,
    quantity: 1,
  });
  const tied = [line(5, "b"), line(5, "a")];
  assert.deepEqual(
    feeShares(tied, 1000),
    feeShares(tied.slice().reverse(), 1000),
  );
  assert.deepEqual(
    feeShares(tied, 1000).map((x) => [x.offerId, x.feeCents]),
    [
      ["a", 1],
      ["b", 0],
    ],
  );
  for (const bps of [0, 1, 333, 1250, 3333, 5000, 9999, 10000]) {
    const lines = [
      line(5991, "z"),
      ...tied,
      line(79, "p"),
      line(1, "q"),
      line(895, "m"),
    ];
    const shares = feeShares(lines, bps);
    assert.deepEqual(shares, feeShares(lines.reverse(), bps));
    const gross = lines.reduce((s, l) => s + l.unitPriceCents, 0);
    assert.equal(
      shares.reduce((s, l) => s + l.feeCents, 0),
      Math.floor((gross * bps + 5000) / 10000),
    );
    assert.ok(
      shares.every((l) => l.feeCents >= 0 && l.feeCents <= l.amountCents),
    );
  }
  assert.throws(() => feeShares(tied, 10001), /INVALID_TEST_TERMS/);
  assert.throws(() => feeShares([tied[0], tied[0]], 100), /INVALID_TEST_TERMS/);
});

test("no rate is inferred without explicit terms. Seller terms stay out of public quotes, buyer receipts and receiver payloads", async (t) => {
  const h = paymentHarness(t);
  const first = await h.reservedOrder();
  assert.equal(
    h.store.order(h.admin, first.id).portions.some((p) => "illustration" in p),
    false,
  );
  const { s, admin, a, buyer, place } = start(t);
  const args = { country: "NL", lines: [{ offerId: "a1", quantity: 1 }] };
  const q = await s.quote(buyer, args);
  const privateTerms = /LAB-EUR|itemsBps|illustration|illustrativeTerms/;
  assert.doesNotMatch(JSON.stringify(q), privateTerms);
  const terms = s.testFees.get("seller-a");
  s.testFees.set("seller-a", { ...terms, version: "LAB-NEXT", itemsBps: 1200 });
  assert.throws(
    () =>
      s.place(buyer, { quoteId: q.id, checkout, idempotencyKey: "fee-change" }),
    /QUOTE_CHANGED/,
  );
  const order = await place("a1", "accepted-change");
  assert.doesNotMatch(JSON.stringify(order), privateTerms);
  assert.doesNotMatch(JSON.stringify(s.order(buyer, order.id)), privateTerms);
  assert.equal(s.order(a, order.id).portions[0].illustration.itemsBps, 1200);
  s.testFees.set("seller-a", terms);
  assert.deepEqual(s.order(admin, order.id).portions[0].illustration, {
    version: "LAB-NEXT",
    itemsBps: 1200,
    state: "invoice",
  });
  for (const r of s.db.prepare("SELECT envelope FROM channel_commands").all())
    assert.doesNotMatch(r.envelope, privateTerms);
});

async function ordered(t, ids = ["a1"], method = "standaard") {
  const ctx = start(t, 5991);
  const { s, admin, provider, buyer } = ctx;
  if (ids.length > 1) s.checkoutPolicy = "combined";
  const q = await s.quote(buyer, {
    country: "NL",
    lines: ids.map((offerId) => ({ offerId, quantity: 1 })),
    shippingMethod: method,
  });
  const { id } = s.place(buyer, {
    quoteId: q.id,
    checkout,
    idempotencyKey: "statement-" + ids.join("-"),
  });
  await s.reserveOrder(buyer, id);
  await testCapture(s, admin, id, provider);
  const step = (seller, action, payload) =>
    s.executePortion(ctx[seller], id, "seller-" + seller, action, payload);
  const view = (seller) => s.order(ctx[seller], id).portions[0].illustration;
  for (const seller of [...new Set(ids.map((id) => id[0]))]) {
    for (const action of ["pick", "pack", "ship", "invoice"])
      await step(seller, action);
    assert.equal(view(seller).state, "receipt");
    await step(seller, "receipt");
    assert.equal(view(seller).state, "matched");
  }
  const credit = async (offer, sku) => {
    const seller = offer[0];
    s.requestReturn(buyer, id, offer, 1);
    assert.equal(view(seller).state, "return");
    await step(seller, "return", { lineId: sku, quantity: 1 });
    assert.equal(view(seller).state, "credit");
    await step(seller, "credit");
    assert.equal(view(seller).state, "provider");
    await refundCredit(
      s,
      admin,
      id,
      { sellerId: "seller-" + seller },
      provider,
    );
    assert.equal(view(seller).state, "refund");
    await step(seller, "refund");
    assert.equal(view(seller).state, "matched");
  };
  return { ...ctx, step, id, view, credit };
}

test("a full return reverses the fee on items only, leaving the optional upgrade outside the fee", async (t) => {
  const { s, buyer, id, view, credit } = await ordered(t, ["a1"], "express");
  const before = view("a");
  assert.equal(before.shippingCents, 795);
  assert.equal(before.invoiceCents, 3790);
  assert.equal(before.grossFeeCents, 300);
  assert.equal(before.residualCents, 3490);
  await credit("a1", "pot-single");
  const after = view("a");
  assert.equal(after.creditCents, 3490);
  assert.equal(after.creditShippingCents, 495);
  assert.equal(after.reversedFeeCents, 300);
  assert.equal(after.netFeeCents, 0);
  assert.equal(after.residualCents, 300);
  assert.equal(s.order(buyer, id).portions[0].illustration, undefined);
});

test("a partial pack credit keeps the other shop unchanged, conserves cents and reports any missing amounts", async (t) => {
  const { s, admin, a, id, view, credit } = await ordered(t, ["a2", "b1"]);
  const other = view("b");
  assert.equal(view("a").grossFeeCents, 599);
  assert.equal(other.grossFeeCents, 300);
  assert.equal(s.order(admin, id).portions.length, 2);
  assert.equal(s.order(a, id).portions.length, 1);
  await credit("a2", "pot-pack");
  assert.deepEqual(view("b"), other);
  const out = view("a");
  assert.equal(out.creditCents, 2996);
  assert.equal(out.reversedFeeCents, 300);
  assert.equal(out.netFeeCents, 299);
  assert.equal(out.residualCents, 2696);
  assert.equal(
    out.netFeeCents + out.residualCents + out.creditCents,
    out.invoiceCents,
  );
  const body = JSON.parse(
    s.db.prepare("SELECT body FROM orders WHERE id=?").get(id).body,
  );
  for (const key of [
    "invoice",
    "credit",
    "receipt",
    "refund",
    "providerRefund",
  ]) {
    const part = structuredClone(s.order(a, id).portions[0]);
    part.references[key].totalCents++;
    const bad = sellerStatement(
      body,
      part,
      { status: "succeeded" },
      "simulated",
    ).illustration;
    assert.equal(bad.state, "review", key);
    assert.equal("residualCents" in bad, false);
  }
});
