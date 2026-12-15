import test from "node:test";
import assert from "node:assert/strict";
import { initial, decimal, estimate, fourWeeks } from "./model.mjs";
import { groups } from "./observations.mjs";

test("The final price applies only to extra units. Repricing all paid originals would lower revenue at each boundary", () => {
  for (const [quantity, before, after, oldFlat, newFlat] of [
    [25, 105, 110, 105, 80],
    [125, 605, 609, 575, 464],
    [250, 1105, 1108, 960, 723],
    [1000, 3355, 3357, 2970, 1982],
  ]) {
    const current = estimate({ ...initial, originals: quantity });
    const following = estimate({ ...initial, originals: quantity + 1 });
    assert.equal(current.fee, before);
    assert.equal(following.fee, after);
    assert.equal(current.repriced, oldFlat);
    assert.equal(following.repriced, newFlat);
    assert.ok(current.repriced > following.repriced);
    assert.ok(following.fee > current.fee);
  }
  assert.equal(estimate({ ...initial, originals: 10 }).grossSavings, 70);
  assert.equal(estimate({ ...initial, originals: 25 }).grossSavings, 70);
});
test("Costs include unbilled documents, with one final rounding to cents. No fee is collected", () => {
  assert.deepEqual(estimate(initial), {
    counts: [10, 15, 95, 0, 0, 0],
    fees: [0, 105, 475, 0, 0, 0],
    fee: 580,
    next: 5,
    cost: 232,
    contribution: 348,
    repriced: 550,
    grossSavings: 260,
    unitLimit: 363,
    atRisk: false,
  });
  const first = estimate({ ...initial, originals: 20, other: 2 });
  assert.equal(first.contribution, -52);
  for (const [other, cost] of [
    [0, 0],
    [1, 0],
    [2, 1],
    [3, 1],
    [5, 1],
  ]) {
    const v = estimate({ ...initial, originals: 0, other, unit: 25, fixed: 0 });
    assert.equal(v.fee, 0);
    assert.equal(v.cost, cost);
    assert.equal(v.unitLimit, other ? 0 : null);
  }
  assert.equal(
    estimate({ ...initial, originals: 0, other: 0 }).unitLimit,
    null,
  );
  assert.equal(
    estimate({ ...initial, originals: 12, other: 0, fixed: 100 }).unitLimit,
    null,
  );
  const x = estimate({
    ...initial,
    originals: 1_000_000,
    other: 1_000_000,
    unit: 50000,
    fixed: 10000000,
  });
  assert.ok(Number.isSafeInteger(x.contribution));
});
test("Each week starts a new allowance. A monthly average loses the peak", () => {
  assert.deepEqual(fourWeeks([10, 10, 10, 10], initial), [0, 0, 0, 0]);
  assert.deepEqual(fourWeeks([40, 0, 0, 0], initial), [180, 0, 0, 0]);
  assert.deepEqual(fourWeeks([11, 100, 101, 120], initial), [7, 480, 485, 580]);
  assert.throws(() => fourWeeks([10, 10, 10], initial));
  assert.throws(() => fourWeeks([10, 10, -10, 0], initial));
});
test("User inputs support decimal commas and Arabic digits. Invalid or more precise money never silently rounds", () => {
  for (const x of ["۰٫۰۵", "٠٫٠٥", "0,05", "0.05", " 00.05 "])
    assert.equal(decimal(x, 2), 5);
  assert.equal(decimal("١٢٠", 0), 120);
  assert.equal(decimal("0.0015", 4), 15);
  for (const x of [
    "",
    "-2",
    "Infinity",
    "1,000.00",
    "1.009",
    "100c",
    "1e5",
    "0.",
    "+7",
    "1 2",
    "7,000",
    "99999999999999999",
  ])
    assert.throws(() => decimal(x, 2));
  for (const edit of [
    { originals: 1.9 },
    { originals: 1_000_001 },
    { other: -3 },
    { fixed: -1 },
    { unit: 50001 },
    { fixed: NaN },
  ])
    assert.throws(() => estimate({ ...initial, ...edit }));
});
const original = (id, change = {}) => ({
  id,
  company: "A",
  shop: "A1",
  issued: Date.parse("2026-12-06T22:59:59Z"),
  kind: "original",
  issuer: "delegated",
  successful: true,
  ...change,
});
test("One company can own two shops. Its allowance resets at Amsterdam Monday, independently of other companies and the handover date", () => {
  const receipt = Date.parse("2026-12-07T06:00:00Z");
  const a = Array.from({ length: 11 }, (_, id) =>
    original("doc-" + id, { shop: id < 6 ? "A1" : "A2", receipt }),
  );
  const series = groups([
    ...a,
    a[0],
    original("doc-0", { company: "B", shop: "B1" }),
    original("next", { issued: Date.parse("2026-12-06T23:00:00Z") }),
  ]);
  assert.deepEqual(series, [
    { company: "A", from: "2026-11-30", originals: 11, fee: 7 },
    { company: "A", from: "2026-12-07", originals: 1, fee: 0 },
    { company: "B", from: "2026-11-30", originals: 1, fee: 0 },
  ]);
  const summer = groups([
    original("s1", { issued: Date.parse("2026-07-12T21:59:59Z") }),
    original("s2", { issued: Date.parse("2026-07-12T22:00:00Z") }),
  ]);
  assert.deepEqual(
    summer.map((x) => x.from),
    ["2026-07-06", "2026-07-13"],
  );
});
test("Only unique, successful, delegated originals count. A conflicting identity requires review", () => {
  const item = original("doc");
  const ignored = [
    { kind: "copy" },
    { kind: "reissue" },
    { kind: "credit" },
    { kind: "recovery" },
    { kind: "draft" },
    { kind: "corrected" },
    { issuer: "merchant" },
    { successful: false },
  ];
  const rows = groups([
    item,
    item,
    ...ignored.map((x, i) => original("ignored-" + i, x)),
  ]);
  assert.equal(rows[0].originals, 1);
  assert.throws(() => groups([item, { ...item, issued: item.issued + 1 }]));
  assert.throws(() => groups([item, { ...item, shop: "A2" }]));
  assert.throws(() => groups([{ ...item, issued: "2026-12-01" }]));
  assert.throws(() => groups([{ ...item, company: "" }]));
});
test("Six and eight originals cost twenty-eight cents across two shops of one company and zero when they are separate", () => {
  const counts = Array.from({ length: 14 }, (_, id) =>
    original("d-" + id, { shop: id < 6 ? "A1" : "A2" }),
  );
  assert.deepEqual(
    groups(counts).map((x) => [x.originals, x.fee]),
    [[14, 28]],
  );
  assert.deepEqual(
    groups(
      counts.map((x) => ({ ...x, company: x.shop === "A2" ? "B" : "A" })),
    ).map((x) => [x.originals, x.fee]),
    [
      [6, 0],
      [8, 0],
    ],
  );
});
test("A free credit note still has a processing cost. At a constant mix the two-cent band can lose money", () => {
  assert.equal(
    estimate({ ...initial, originals: 1000, other: 0, unit: 200 }).atRisk,
    true,
  );
  assert.equal(
    estimate({ ...initial, originals: 1000, other: 0, unit: 199 }).atRisk,
    false,
  );
  assert.equal(
    estimate({ ...initial, originals: 1000, other: 100, unit: 182 }).atRisk,
    true,
  );
  assert.equal(
    estimate({ ...initial, originals: 1000, other: 100, unit: 181 }).atRisk,
    false,
  );
  assert.equal(
    estimate({ ...initial, originals: 0, other: 100, unit: 250 }).atRisk,
    false,
  );
});
