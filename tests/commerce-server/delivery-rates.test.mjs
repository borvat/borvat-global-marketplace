import assert from "node:assert/strict";
import { test } from "node:test";
import {
  PROFILE_IDS,
  deliveryProfile,
  deliveryPrice,
  deliveryMethod,
  changeDelivery,
  deliveryState,
  sameRate,
  indexDeliveryRates,
} from "../../packages/markets/delivery-rates.mjs";
import {
  deliveryWindow,
  validWindow,
} from "../../packages/markets/delivery-calendar.mjs";
import { shippingCents } from "../../packages/markets/delivery.mjs";

const rate = (id) => ({ id, revision: 2 });
const scope = { sellerId: "shop-1", country: "BE" };
const prices = [
  ["base", 495, 5000, 795],
  ["light", 295, 3500, 695],
  ["regional", 645, 7500, 995],
  ["large", 1295, null, null],
  ["included", 0, null, 495],
];
test("every test tariff uses integer cents with the threshold inclusive and upgrade separate", () => {
  assert.deepEqual(
    PROFILE_IDS,
    prices.map(([id]) => id),
  );
  for (const [id, basic, cut, rapid] of prices) {
    const card = rate(id);
    assert.equal(deliveryPrice("standaard", 0, card), 0);
    assert.equal(deliveryPrice("standaard", 1, card), basic);
    assert.equal(deliveryMethod("standaard", card).freeFromCents, cut);
    assert.equal(deliveryPrice("standaard", (cut ?? 10_000) - 1, card), basic);
    assert.equal(
      deliveryPrice("standaard", cut ?? 10_000, card),
      cut ? 0 : basic,
    );
    if (rapid) {
      assert.equal(deliveryPrice("express", 50_000, card), rapid);
      assert.equal(deliveryPrice("express", 1, card), rapid);
    } else
      assert.throws(() => deliveryPrice("express", 100, card), /UNAVAILABLE/);
    assert.ok(Object.isFrozen(deliveryProfile(card).standaard));
  }
  for (const service of ["standaard", "express"])
    for (let i = 0; i < 10001; i++) {
      assert.equal(deliveryPrice(service, i), shippingCents(service, i));
      assert.equal(
        deliveryPrice(service, i, rate("base")),
        shippingCents(service, i),
      );
    }
  for (const amount of [
    NaN,
    Infinity,
    -1,
    0.3,
    "5000",
    Number.MAX_SAFE_INTEGER + 1,
  ])
    assert.throws(() => deliveryPrice("standaard", amount, rate("light")));
  for (const r of [
    { ...rate("light"), priceCents: 0 },
    { id: "base", revision: 0 },
    rate("other"),
    null,
  ])
    assert.throws(() => deliveryPrice("standaard", 50, r));
  assert.equal(sameRate(undefined, null), false);
});
test("review state advances once per decision, freezes rates through failed proposals and binds revision on return to base", () => {
  const initial = deliveryState(scope.sellerId, scope.country);
  const submit = (s, id = "light") =>
    changeDelivery(
      s,
      { ...scope, version: s.version, action: "propose", profileId: id },
      "seller",
    );
  const decide = (s, action = "approve") =>
    changeDelivery(
      s,
      { ...scope, version: s.version, action, profileId: s.pending },
      action === "withdraw" ? "seller" : "admin",
    );
  const p = submit(initial);
  assert.equal(p.active, undefined);
  assert.equal(decide(p, "decline").active, undefined);
  assert.equal(decide(p, "withdraw").pending, undefined);
  assert.throws(() => submit(p), /INVALID_DELIVERY_REVIEW/);
  const active = decide(p);
  assert.ok(sameRate(active.active, rate("light")));
  const change = submit(active, "base");
  assert.deepEqual(decide(change, "decline").active, active.active);
  const back = decide(change);
  assert.deepEqual(back.active, { id: "base", revision: 4 });
  assert.equal(sameRate(back.active, undefined), false);
  assert.equal(sameRate(back.active, rate("base")), false);
  const approve = {
    ...scope,
    profileId: "light",
    action: "approve",
    version: p.version,
  };
  for (const tweak of [
    { profileId: "base" },
    { country: "DE" },
    { sellerId: "shop-2" },
    { version: 0 },
    { priceCents: 0 },
  ]) {
    assert.throws(() => changeDelivery(p, { ...approve, ...tweak }, "admin"));
  }
  assert.throws(() => changeDelivery(p, approve, "seller"));
  assert.throws(() =>
    changeDelivery(
      initial,
      { ...approve, action: "propose", version: 0 },
      "admin",
    ),
  );
  assert.throws(() => submit(initial, "base"));
});
test("a public list never binds another country, a missing seller, duplicate rate or a pending change", () => {
  const publicRate = { ...scope, rate: rate("large") };
  const read = (rows, policy = "separate") =>
    indexDeliveryRates(rows, new Set(["shop-1"]), policy);
  const rates = read([publicRate]);
  assert.equal(rates.get("shop-1").DE, undefined);
  assert.deepEqual(rates.get("shop-1").BE, rate("large"));
  assert.throws(() => read([publicRate, publicRate]));
  assert.throws(() => read([publicRate], "combined"));
  for (const bad of [
    { country: "GB" },
    { sellerId: "wrong" },
    { pending: "base" },
    { rate: { revision: 1 } },
  ])
    assert.throws(() => read([{ ...publicRate, ...bad }]));
});
const rapid = (time, country, card) =>
  deliveryWindow(Date.parse(time), country, "express", card);
test("destination-local cutoffs include Europe daylight saving weekends, leap days and the year boundary", () => {
  for (const [iso, country, dispatch, arrival] of [
    ["2026-03-27T14:59:59Z", "NL", "2026-03-27", "2026-03-30"],
    ["2026-03-27T15:00:00Z", "NL", "2026-03-30", "2026-03-31"],
    ["2026-03-30T13:59:59Z", "BE", "2026-03-30", "2026-03-31"],
    ["2026-03-30T14:00:00Z", "BE", "2026-03-31", "2026-04-01"],
    ["2026-10-25T01:15:00Z", "FR", "2026-10-26", "2026-10-27"],
    ["2026-10-26T14:15:00Z", "FR", "2026-10-26", "2026-10-27"],
    ["2026-12-31T12:00:00Z", "DE", "2026-12-31", "2027-01-04"],
    ["2028-02-28T12:00:00Z", "DE", "2028-02-28", "2028-02-29"],
  ]) {
    const w = rapid(iso, country);
    assert.deepEqual([w.dispatch, w.from, w.to], [dispatch, arrival, arrival]);
    assert.ok(validWindow(w, country, "express"));
    assert.equal(
      validWindow({ ...w, to: dispatch }, country, "express"),
      false,
    );
    assert.equal(validWindow({ ...w, more: true }, country, "express"), false);
  }
});
test("selected destination closures are estimates and respect the distinct seller deadlines", () => {
  const before = "2026-07-13T10:00:00Z";
  assert.equal(rapid(before, "FR").from, "2026-07-15");
  assert.equal(rapid(before, "BE").from, "2026-07-14");
  assert.equal(rapid("2026-07-20T08:00:00Z", "BE").from, "2026-07-22");
  assert.equal(rapid("2026-04-02T08:00:00Z", "DE").from, "2026-04-07");
  assert.equal(rapid("2026-04-24T08:00:00Z", "NL").from, "2026-04-28");
  assert.equal(rapid("2026-05-13T08:00:00Z", "NL").from, "2026-05-15");
  assert.equal(rapid("2026-05-22T08:00:00Z", "DE").from, "2026-05-26");
  const early = rapid("2026-07-13T13:10:00Z", "FR", rate("regional"));
  const late = rapid("2026-07-13T13:10:00Z", "FR", rate("light"));
  assert.deepEqual(
    [early.dispatch, early.from, early.to],
    ["2026-07-15", "2026-07-16", "2026-07-17"],
  );
  assert.deepEqual(
    [late.dispatch, late.from, late.to],
    ["2026-07-13", "2026-07-15", "2026-07-16"],
  );
  assert.throws(() => rapid(before, "US"));
  assert.throws(() => rapid(before, "BE", rate("large")));
  for (const when of [NaN, -1, Infinity, Number.MAX_SAFE_INTEGER, "now"])
    assert.throws(() => deliveryWindow(when, "BE", "standaard"));
});
