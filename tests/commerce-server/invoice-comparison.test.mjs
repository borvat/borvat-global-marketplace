import assert from "node:assert/strict";
import { test } from "node:test";
import { compareIssuance } from "../../packages/markets/invoice-comparison.mjs";

const a = Object.freeze({
  store: 1,
  company: 1,
  authority: "delegated",
  originals: 8,
});
const b = Object.freeze({ ...a, store: 2, originals: 7 });
const c = Object.freeze({ ...a, company: 2, store: 3, originals: 11 });

test("one weekly free allowance across shops of the same legal seller, another for a different company", () => {
  const input = Object.freeze([a, b, c]);
  const groups = compareIssuance(input);
  assert.deepEqual(
    groups.map((g) => [
      g.company,
      g.quantity,
      g.feeCents,
      g.nextCents,
      g.stores,
      g.excluded,
    ]),
    [
      [1, 15, 35, 7, 2, 0],
      [2, 11, 7, 7, 1, 0],
    ],
  );
  assert.deepEqual(compareIssuance([c, a, b]), groups);
  const [one] = compareIssuance([a, b, { ...c, company: 1 }]);
  assert.equal(one.feeCents, 110);
  assert.equal(one.nextCents, 5);
  assert.deepEqual(
    one.rows.map((r) => r.count),
    [10, 15, 1, 0, 0, 0],
  );
});
test("merchant-issued originals stay outside the optional service, including above a tier boundary", () => {
  const out = compareIssuance([
    { ...b, authority: "own", originals: 9000 },
    { ...a, originals: 1001 },
    { ...c, authority: "own" },
  ]);
  assert.deepEqual(
    out.map((g) => [
      g.company,
      g.quantity,
      g.excluded,
      g.feeCents,
      g.nextCents,
    ]),
    [
      [1, 1001, 9000, 3357, 2],
      [2, 0, 11, 0, 0],
    ],
  );
});
test("do not use partial weeks, conflicting outlets, mixed records or an invalid input as zero", () => {
  for (const bad of [
    null,
    3,
    {},
    [],
    [null],
    [a, a],
    [a, { ...a, company: 2 }],
    [{ ...a, store: 0 }],
    [{ ...a, company: "name" }],
    [{ ...a, authority: "automatic" }],
    [{ ...a, authority: null }],
    [{ ...a, downloads: 1 }],
    [{ ...a, credit: 10 }],
    [{ ...a, originals: "10" }],
    [{ ...a, originals: 0.1 }],
    [{ ...a, originals: NaN }],
    [{ ...a, originals: -1 }],
    [{ ...a, originals: 1_000_001 }],
    [{ ...a, originals: 1_000_000 }, b],
    Array.from({ length: 25 }, (_, i) => ({ ...a, store: i + 1 })),
  ])
    assert.throws(() => compareIssuance(bad));
  assert.equal(compareIssuance([{ ...a, originals: 0 }])[0].feeCents, 0);
});
test("the marginal amount and cumulative totals equal a direct count for every volume through 1,200", () => {
  let total = 0;
  for (let n = 0; n <= 1200; n++) {
    const next =
      n < 10 ? 0 : n < 25 ? 7 : n < 125 ? 5 : n < 250 ? 4 : n < 1000 ? 3 : 2;
    const mix = [
      { ...a, originals: Math.trunc(n / 3) },
      { ...b, originals: n - Math.trunc(n / 3) },
      c,
    ];
    const [g, h] = compareIssuance(mix);
    assert.equal(g.feeCents, total);
    assert.equal(g.nextCents, next);
    assert.equal(h.feeCents, 7);
    total += next;
  }
});
