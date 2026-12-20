import assert from "node:assert/strict";
import test from "node:test";
import { reviewDraft, decideDraft } from "../src/lib/catalog/seller-suggestions";

const seller = "seller-a",
  version = "2026-10-11T08:30:00.123456Z";
const scenario = {
  purchaseCents: 1000,
  storageCents: 50,
  shippingCents: 300,
  returnsCents: 90,
  otherCents: 30,
  feeBase: "gross",
  vatBps: 2100,
  feeBps: 1000,
  targetBps: 2000,
};
const product = {
  id: "listing",
  seller_id: seller,
  updated_at: version,
  title: "Licht glas",
  price_cents: 2495,
  description: null,
};
const base = {
  id: "proposal",
  created_at: version,
  seller_id: seller,
  product_id: product.id,
  suggestion_type: "price",
  product_updated_at_at_suggestion: version,
  status: "pending",
  current_value: { price_cents: 2495, scenario, model: "pack-eur-v1" },
  suggested_value: { price_cents: 2620, price_floor_cents: 2620 },
  reasoning: "Rekenvoorbeeld",
  products: product,
};
test("every displayed price is reproduced from its assumptions and exact product version", () => {
  const ready = reviewDraft(seller, base);
  assert.equal(ready?.kind, "price");
  if (ready?.kind !== "price") return;
  assert.equal(ready.before.marginBps, 1654);
  assert.equal(ready.after.marginBps, 2000);
  assert.equal(ready.after.priceCents, 2620);
  assert.equal(ready.scenario.storageCents, 50);
  for (const patch of [
    { product_updated_at_at_suggestion: "2026-10-11T08:30:00.123457Z" },
    { product_updated_at_at_suggestion: null },
    { products: null },
    { products: { ...product, price_cents: 2496 } },
    { current_value: { price_cents: 2495 } },
    { current_value: { ...base.current_value, scenario: { ...scenario, otherCents: null } } },
    { suggested_value: { price_cents: 2621, price_floor_cents: 2620 } },
    { suggested_value: { price_cents: 1 } },
    { suggested_value: null },
  ])
    assert.equal(reviewDraft(seller, { ...base, ...patch })?.kind, "outdated");
});
test("another seller's product, suggestion or unreviewable response is never displayed", () => {
  for (const patch of [
    { seller_id: "seller-b" },
    { products: { ...product, seller_id: "seller-b" } },
    { products: { ...product, id: "other" } },
    { status: "accepted" },
    { suggestion_type: "unknown" },
    { id: " " },
  ]) {
    assert.equal(reviewDraft(seller, { ...base, ...patch }), null);
  }
  for (const raw of [null, undefined, [], 1, {}]) assert.equal(reviewDraft(seller, raw), null);
});
test("content suggestions require the same old value and safe new public text", () => {
  const copy = {
    ...base,
    suggestion_type: "title",
    current_value: { value: product.title },
    suggested_value: { value: "Rood glas" },
  };
  assert.equal(reviewDraft(seller, copy)?.kind, "title");
  for (const value of ["", "hi", "new@x.invalid", "X".repeat(201), product.title])
    assert.equal(reviewDraft(seller, { ...copy, suggested_value: { value } })?.kind, "outdated");
  const description = {
    ...copy,
    suggestion_type: "description",
    current_value: { value: null },
    suggested_value: { value: "Mooi glas\nVoor thuis" },
  };
  assert.equal(reviewDraft(seller, description)?.kind, "description");
  assert.equal(
    reviewDraft(seller, { ...description, current_value: { value: "Old" } })?.kind,
    "outdated",
  );
});
function memory({
  owner = seller,
  response = { ok: true, accepted: true, applied: { price_cents: 2620 } },
  row = base,
} = {}) {
  const calls: unknown[] = [];
  let checks = 0;
  const query = {
    select() {
      return query;
    },
    eq(key: string, v: string) {
      calls.push([key, v]);
      return query;
    },
    maybeSingle: async () => ({ data: row, error: null }),
  };
  return {
    calls,
    db: {
      auth: {
        getUser: async () => ({
          data: { user: { id: checks++ === 0 ? seller : owner } },
          error: null,
        }),
      },
      from(name: string) {
        assert.equal(name, "product_suggestions");
        return query;
      },
      rpc: async (name: string, args: unknown) => {
        assert.equal(name, "decide_product_suggestion");
        calls.push(["rpc", args]);
        return { data: response, error: null };
      },
    } as never,
  };
}
test("owner, displayed proposal and server acknowledgement must all still match", async () => {
  const draft = reviewDraft(seller, base)!;
  const m = memory();
  await decideDraft(m.db, seller, draft, true, "");
  assert.deepEqual(m.calls, [
    ["seller_id", seller],
    ["status", "pending"],
    ["id", "proposal"],
    ["rpc", { _suggestion_id: "proposal", _accept: true }],
  ]);
  for (const change of [
    { owner: "seller-b" },
    {
      row: {
        ...base,
        current_value: { ...base.current_value, scenario: { ...scenario, feeBps: 2000 } },
      },
    },
    { row: { ...base, products: { ...product, title: "Other title" } } },
    { row: { ...base, seller_id: "seller-b" } },
  ]) {
    const newer = memory(change);
    await assert.rejects(decideDraft(newer.db, seller, draft, true, ""));
    assert.ok(!newer.calls.some((x) => x[0] === "rpc"));
  }
  for (const response of [
    null,
    {},
    { ok: true, accepted: false },
    { ok: true, accepted: true, applied: {} },
    { ok: true, accepted: true, applied: { price_cents: 2495 } },
  ]) {
    const failed = memory({ response });
    await assert.rejects(decideDraft(failed.db, seller, draft, true, ""));
  }
});
test("a stale proposal is rejectable but can never be accepted", async () => {
  const row = { ...base, products: null };
  const item = reviewDraft(seller, row)!;
  const m = memory({ row, response: { ok: true, accepted: false, applied: {} } });
  await assert.rejects(decideDraft(m.db, seller, item, true, ""));
  await assert.rejects(decideDraft(m.db, seller, item, false, "name@example.invalid"));
  await decideDraft(m.db, seller, item, false, "Nieuwe berekening nodig");
  assert.equal(m.calls.filter((x) => x[0] === "rpc").length, 1);
});
