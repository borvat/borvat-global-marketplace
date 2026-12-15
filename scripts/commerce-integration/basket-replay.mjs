/** Deterministic independent recomputation. For small baskets enumerate every
 * eligible whole-line assignment. This code deliberately does not import the
 * application's eligibility, totals, fee, stock, merging or search helpers. */
import assert from "node:assert/strict";
import { register } from "../../apps/marketplace/node_modules/tsx/dist/esm/api/index.mjs";
const stop = register();
const { basketPlan, basketRecommendations, checkedBasket } =
  await import("../../apps/marketplace/src/lib/commercial/basket-plan.ts");
const { createCommercialDemoAdapter } =
  await import("../../apps/marketplace/src/lib/commercial/demo-adapter.ts");
stop();
const fixture = createCommercialDemoAdapter().getSnapshot();
const countries = ["NL", "BE", "DE", "FR"];
const tariffs = {
  base: [495, 5000],
  light: [295, 3500],
  regional: [645, 7500],
  included: [0, Infinity],
  large: [1295, Infinity],
};
const ids = Object.keys(tariffs);
const shipping = (subtotal, source) => {
  const [amount, limit] = tariffs[source ?? "base"];
  return subtotal >= limit ? 0 : amount;
};
const eligible = (o, country) =>
  o.state === "published" && (!o.countries || o.countries.includes(country));
function cost(cart, index, country, separate) {
  const groups = new Map();
  let items = 0;
  for (const [id, n] of cart) {
    const o = index.get(id);
    if (!eligible(o, country) || n > 10 || n > o.availabilityExample)
      return null;
    const amount = n * o.priceCents;
    items += amount;
    const group = groups.get(o.sellerId) ?? {
      rate: o.rates?.[country]?.id,
      subtotal: 0,
    };
    group.subtotal += amount;
    groups.set(o.sellerId, group);
  }
  const fee = separate
    ? [...groups.values()].reduce(
        (sum, g) => sum + shipping(g.subtotal, g.rate),
        0,
      )
    : shipping(items);
  return { items, shipping: fee, total: items + fee };
}
// Monday before all cutoffs, no national closures in the following 7
// business days. Last possible standard arrival by day of November 2026.
const monday = Date.parse("2026-11-16T08:30:00Z");
const lastDay = { base: 19, included: 19, light: 20, regional: 23, large: 25 };
function terms(cart, index, country, separate) {
  const sellers = new Set();
  let end = 0;
  for (const id of cart.keys()) {
    const offer = index.get(id);
    sellers.add(offer.sellerId);
    if (separate)
      end = Math.max(end, lastDay[offer.rates?.[country]?.id ?? "base"]);
  }
  return { end, shops: sellers.size };
}
function priorities(original, proposed, total, moves) {
  const { end, shops } = proposed;
  return {
    ...(end < original.end ? { earlier: [end, total, shops, moves] } : {}),
    ...(shops < original.shops ? { together: [shops, total, end, moves] } : {}),
  };
}
function compare(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}
function exhaustive(snapshot, country, metrics) {
  const { offers, cart } = snapshot;
  const index = new Map(offers.map((o) => [o.id, o]));
  const initial = new Map(cart.map((l) => [l.offerId, l.quantity]));
  const separate = snapshot.checkoutPolicy === "separate";
  const before = cost(initial, index, country, separate);
  assert.ok(before);
  const available = cart.map((l) => {
    const original = index.get(l.offerId);
    return offers.filter(
      (o) =>
        eligible(o, country) &&
        o.availabilityExample >= l.quantity &&
        (o.id === original.id ||
          (original.sellerId !== o.sellerId &&
            original.skuId === o.skuId &&
            original.productId === o.productId &&
            original.variant === o.variant &&
            original.packQuantity === o.packQuantity)),
    );
  });
  const count = available.reduce((n, r) => n * r.length, 1);
  assert.ok(count > 0 && count <= 8192);
  const optimal = { before, minimum: before.total, changes: 0 };
  const expected = {};
  const initialTerms = terms(initial, index, country, separate);
  for (let ordinal = 0; ordinal < count; ordinal++) {
    let code = ordinal,
      moves = 0;
    const proposal = new Map();
    for (let i = 0; i < cart.length; i++) {
      const set = available[i];
      const target = set[code % set.length];
      code = Math.floor(code / set.length);
      const line = cart[i];
      if (line.offerId !== target.id) moves++;
      proposal.set(target.id, (proposal.get(target.id) ?? 0) + line.quantity);
    }
    metrics.assignments++;
    const price = cost(proposal, index, country, separate);
    if (!price) {
      metrics.overCapacity++;
      continue;
    }
    const candidate = priorities(
      initialTerms,
      terms(proposal, index, country, separate),
      price.total,
      moves,
    );
    for (const [goal, rank] of Object.entries(candidate)) {
      if (!expected[goal] || compare(rank, expected[goal]) < 0)
        expected[goal] = rank;
    }
    if (
      price.total < optimal.minimum ||
      (price.total === optimal.minimum && moves < optimal.changes)
    ) {
      optimal.minimum = price.total;
      optimal.changes = moves;
    }
  }
  const suggestions = basketRecommendations(snapshot, country, monday);
  const seen = new Set(),
    actions = new Set();
  for (const s of suggestions) {
    const revised = checkedBasket(snapshot, country, s.key, monday);
    const unique = JSON.stringify(
      revised.map((l) => [l.offerId, l.quantity]).sort(),
    );
    assert.ok(!actions.has(unique));
    actions.add(unique);
    const byId = new Map(revised.map((l) => [l.offerId, l.quantity]));
    assert.equal(byId.size, revised.length);
    assert.deepEqual(cost(byId, index, country, separate), s.after);
    assert.deepEqual(s.before, before);
    const rebuilt = new Map();
    for (const [i, l] of cart.entries()) {
      const match = s.changes.find((c) => c.source.id === l.offerId);
      const id = match?.target.id ?? l.offerId;
      if (match) assert.equal(match.quantity, l.quantity);
      assert.ok(available[i].some((o) => o.id === id));
      rebuilt.set(id, (rebuilt.get(id) ?? 0) + l.quantity);
    }
    assert.deepEqual(byId, rebuilt);
    const next = terms(byId, index, country, separate);
    const ranks = priorities(
      initialTerms,
      next,
      s.after.total,
      s.changes.length,
    );
    for (const goal of s.goals) {
      assert.ok(!seen.has(goal));
      seen.add(goal);
      if (goal === "price") {
        assert.equal(s.after.total, optimal.minimum);
        assert.equal(s.changes.length, optimal.changes);
        assert.ok(s.after.total < before.total);
      } else {
        assert.ok(ranks[goal]);
        assert.deepEqual(ranks[goal], expected[goal]);
        metrics[goal]++;
      }
    }
    if (s.goals.length > 1) metrics.combinedGoals++;
    if (s.after.total > before.total) metrics.tradeoffs++;
  }
  assert.deepEqual(
    seen,
    new Set([
      ...Object.keys(expected),
      ...(optimal.minimum < before.total ? ["price"] : []),
    ]),
  );
  const plan = basketPlan(snapshot, country);
  if (!plan) {
    assert.equal(before.total, optimal.minimum);
    metrics.unchanged++;
    return;
  }
  assert.deepEqual(plan.before, before);
  assert.equal(plan.after.total, optimal.minimum);
  assert.equal(plan.changes.length, optimal.changes);
  assert.ok(plan.after.total < before.total);
  const changes = new Map(plan.changes.map((c) => [c.source.id, c]));
  assert.equal(changes.size, plan.changes.length);
  const target = new Map();
  for (const [i, l] of cart.entries()) {
    const change = changes.get(l.offerId);
    const id = change?.target.id ?? l.offerId;
    if (change) assert.equal(change.quantity, l.quantity);
    assert.ok(available[i].some((o) => o.id === id));
    target.set(id, (target.get(id) ?? 0) + l.quantity);
  }
  const rebuilt = cost(target, index, country, separate);
  assert.deepEqual(plan.after, rebuilt);
  const actual = checkedBasket(snapshot, country, plan.key);
  assert.equal(actual.length, target.size);
  assert.deepEqual(new Map(actual.map((l) => [l.offerId, l.quantity])), target);
  if (plan.changes.length === 1) metrics.single++;
  else metrics.multiple++;
  if (plan.after.items > plan.before.items) metrics.higherGoods++;
  if (actual.length < cart.length) metrics.merged++;
  if (plan.proposed.length !== plan.original.length) metrics.shopCountChanged++;
  if (plan.changes.length >= 2 && metrics.stale < 150) {
    const changed = {
      ...snapshot,
      offers: offers.map((o) =>
        o.id === plan.changes[0].target.id
          ? { ...o, priceCents: o.priceCents + 1 }
          : o,
      ),
    };
    assert.throws(() => checkedBasket(changed, country, plan.key), /gewijzigd/);
    metrics.stale++;
  }
}

let seed = 0x62727674;
function pick(n) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 4294967296) * n);
}
const around = [
  1, 95, 1295, 1995, 2499, 2500, 2950, 3499, 3500, 3501, 4999, 5000, 5001, 7499,
  7500, 7501,
];
function scenario(country, separate) {
  const shops = Array.from({ length: 2 + pick(3) }, (_, i) => ({
    sellerId: "shop-" + i,
    sellerName: "Identical display name",
    ...(separate
      ? {
          rates: {
            [country]: { id: ids[pick(ids.length)], revision: 1 + pick(7) },
          },
        }
      : {}),
  }));
  const snapshot = {
    ...fixture,
    offers: [],
    cart: [],
    checkoutPolicy: separate ? "separate" : "combined",
  };
  const n = 2 + pick(4);
  for (let i = 0; i < n; i++) {
    const variant = pick(3),
      quantity = 1 + pick(6);
    const rows = shops.map((shop, j) => ({
      ...fixture.offers[i],
      ...shop,
      variant: "size-" + variant,
      packQuantity: 1 + variant,
      state: "published",
      id: `sale-${i}-${j}`,
      skuId: "article-" + i,
      availabilityExample: 1 + pick(14),
      priceCents: pick(2) ? around[pick(around.length)] : 1 + pick(9000),
    }));
    const selected = pick(rows.length),
      source = rows[selected];
    source.availabilityExample = Math.max(source.availabilityExample, quantity);
    snapshot.cart.push({ offerId: source.id, quantity });
    const duplicate =
      pick(4) === 0 && snapshot.cart.length === i + 1
        ? (selected + 1) % rows.length
        : -1;
    if (duplicate >= 0)
      snapshot.cart.push({
        offerId: rows[duplicate].id,
        quantity: Math.min(1 + pick(5), rows[duplicate].availabilityExample),
      });
    for (const [j, o] of rows.entries()) {
      if (j === selected || j === duplicate) continue;
      switch (pick(14)) {
        case 0:
          o.state = "draft";
          break;
        case 1:
          o.countries = countries.filter((c) => c !== country);
          break;
        case 2:
          o.packQuantity++;
          break;
        case 3:
          o.variant = "other";
          break;
        case 4:
          o.availabilityExample = 0;
          break;
        case 5:
          o.productId = "another";
          break;
      }
    }
    snapshot.offers.push(...rows);
  }
  return snapshot;
}
const metrics = {
  baskets: 0,
  assignments: 0,
  unchanged: 0,
  single: 0,
  multiple: 0,
  higherGoods: 0,
  merged: 0,
  shopCountChanged: 0,
  overCapacity: 0,
  stale: 0,
  earlier: 0,
  together: 0,
  combinedGoals: 0,
  tradeoffs: 0,
};
const perMarketAndPolicy = 2500;
for (const country of countries) {
  for (const separate of [true, false]) {
    for (let i = 0; i < perMarketAndPolicy; i++) {
      const snapshot = scenario(country, separate);
      try {
        exhaustive(snapshot, country, metrics);
      } catch (e) {
        console.error({ country, separate, i, seed });
        throw e;
      }
      metrics.baskets++;
    }
  }
}
assert.equal(
  metrics.baskets,
  metrics.unchanged + metrics.single + metrics.multiple,
);
assert.equal(metrics.stale, 150);
for (const n of Object.values(metrics)) assert.ok(n > 0);
console.log(
  JSON.stringify(
    {
      status: "PASS",
      countries,
      perMarketAndPolicy,
      seed: "62727674",
      metrics,
      scope:
        "Synthetic baskets. Whole-line changes within the combination bound. No payment, stock or carrier calls.",
    },
    null,
    2,
  ),
);
