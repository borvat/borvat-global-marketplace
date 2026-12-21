import test from "node:test";
import assert from "node:assert/strict";
import { priceScenario } from "../../../packages/markets/price-scenario.mjs";

const sample = Object.freeze({
  purchaseCents: 1000,
  shippingCents: 300,
  storageCents: 50,
  returnsCents: 90,
  otherCents: 30,
  feeBase: "gross",
  feeBps: 1000,
  vatBps: 2100,
  targetBps: 2000,
});
test("complete cost for one sellable pack and two explicit commission bases", () => {
  const { current, minimum } = priceScenario(sample, 2495);
  assert.deepEqual(current, {
    priceCents: 2495,
    netCents: 2061,
    vatCents: 434,
    feeCents: 250,
    costCents: 1470,
    profitCents: 341,
    marginBps: 1654,
    meets: false,
  });
  assert.equal(minimum.priceCents, 2620);
  assert.equal(minimum.marginBps, 2000);
  const net = priceScenario({ ...sample, feeBase: "net" }, 2495);
  assert.equal(net.minimum.priceCents, 2541);
  assert.equal(net.current.feeCents, 207);
  assert.equal(net.current.marginBps, 1863);
  assert.equal(priceScenario(sample, 1999).current.marginBps, -109);
  assert.equal(priceScenario(sample, 1).current.marginBps, null);
});
test("no defaults, loose coercion or unbounded amounts", () => {
  for (const [k, v] of Object.entries(sample))
    for (const val of [
      undefined,
      null,
      String(v) + "0",
      -1,
      0.1,
      Infinity,
      NaN,
      1e9,
    ]) {
      assert.throws(
        () => priceScenario({ ...sample, [k]: val }, 2495),
        RangeError,
        k,
      );
    }
  for (const price of [0, null, 0.5, 1e8, "2495", Number.NaN])
    assert.throws(() => priceScenario(sample, price), RangeError);
  for (const [k, v] of Object.entries({
    vatBps: 3001,
    feeBps: 5001,
    targetBps: 9001,
    feeBase: "unconfirmed",
  }))
    assert.throws(() => priceScenario({ ...sample, [k]: v }, 2495), RangeError);
  assert.throws(() => priceScenario(null, 2495), RangeError);
});
test("losses, impossible targets and no-cost situations never create an invented price", () => {
  const costless = {
    ...sample,
    purchaseCents: 0,
    shippingCents: 0,
    storageCents: 0,
    returnsCents: 0,
    otherCents: 0,
  };
  for (const [inputs, reason] of [
    [{ ...sample, feeBps: 5000, targetBps: 4000 }, "unreachable"],
    [
      { ...sample, feeBase: "net", feeBps: 5000, targetBps: 5000 },
      "unreachable",
    ],
    [{ ...sample, purchaseCents: 99999999 }, "outOfRange"],
    [costless, "noCostBasis"],
  ]) {
    const r = priceScenario(inputs, 1999);
    assert.equal(r.minimum, null);
    assert.equal(r.reason, reason);
    assert.ok(r.current);
  }
  const exact = priceScenario(
    {
      ...costless,
      purchaseCents: 99999999,
      vatBps: 0,
      feeBps: 0,
      targetBps: 0,
    },
    99999999,
  );
  assert.equal(exact.minimum.priceCents, 99999999);
  assert.equal(exact.current.marginBps, 0);
});
test("independent exhaustive cent search across rates, seller costs and rounding discontinuities", () => {
  // The target may be missed again at the very next cent. A binary search
  // treating the predicate as monotonic is not safe.
  let checked = 0,
    dips = 0;
  for (const feeBase of ["net", "gross"])
    for (const vatBps of [0, 550, 900, 1900, 2000, 2100, 3000])
      for (const feeBps of [0, 1, 990, 1000, 1499, 3555, 4999, 5000])
        for (const targetBps of [
          0, 1, 1550, 2000, 4367, 4888, 4999, 5000, 7100,
        ]) {
          const v = {
            ...sample,
            purchaseCents: 1 + (checked % 31),
            shippingCents: 0,
            storageCents: 1,
            returnsCents: 2,
            otherCents: 1,
            vatBps,
            feeBps,
            feeBase,
            targetBps,
          };
          const { minimum } = priceScenario(v, 2495);
          const meets = (g) => {
            const net = Math.floor((g * 10000) / (10000 + vatBps));
            const profit =
              net -
              Math.ceil(((feeBase === "net" ? net : g) * feeBps) / 10000) -
              v.purchaseCents -
              4;
            return net > 0 && profit * 10000 >= net * targetBps;
          };
          let first = 1;
          const limit = Math.min(minimum?.priceCents ?? 20000, 500000);
          while (first <= limit && !meets(first)) first++;
          if (first <= limit) {
            assert.equal(minimum?.priceCents, first, JSON.stringify(v));
            assert.equal(minimum.meets, true);
            if (!meets(first + 1)) dips++;
          } else if (minimum) assert.fail(JSON.stringify(v));
          checked++;
        }
  assert.equal(checked, 1008);
  assert.ok(dips > 0);
});
test("a near-parallel cost slope still terminates with the exact first valid quote", () => {
  // Only one basis point of headroom after the desired margin and fee.
  const inputs = { ...sample, feeBps: 4999, targetBps: 5000, feeBase: "net" };
  const r = priceScenario(inputs, 1);
  assert.equal(r.minimum.priceCents, 17787000);
  assert.equal(r.minimum.meets, true);
  assert.equal(priceScenario(inputs, 17786999).current.meets, false);
});
