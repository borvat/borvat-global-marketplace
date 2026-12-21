import assert from "node:assert/strict";
import test from "node:test";
import { defaults, payoutExample, type Exercise } from "../src/lib/commercial/payout-example";
import { isHeld, readDesk, type SettlementSummary } from "../src/lib/commercial/merchant-desk";
import { settlement } from "../../../packages/markets/settlement.mjs";
import { explainHolds, weeklyCSV } from "../../../packages/markets/hold-impact.mjs";

const example = (options: Partial<Exercise> = {}) =>
  payoutExample(0, { ...defaults(0), ...options }).data.summary;

function parts(s: SettlementSummary) {
  const view = explainHolds(s);
  assert.ok(view);
  return [view.nextCents, view.laterCents, view.uncoveredCents];
}
test("a ticket on a paid order reduces the earliest unsettled weeks, never money for uncollected parcels", () => {
  assert.deepEqual(parts(example()), [5000, 0, 0]);
  assert.deepEqual(parts(example({ deferred: 5 })), [5000, 0, 0]);
  assert.deepEqual(parts(example({ deferred: 15 })), [2500, 2500, 0]);
  assert.deepEqual(parts(example({ deferred: 15, claim: 12000 })), [2500, 7500, 2000]);
  assert.deepEqual(parts(example({ collected: false })), [0, 0, 5000]);
  for (const status of ["day19", "transit", "dispute"] as const)
    assert.deepEqual(parts(example({ status })), [5000, 0, 0]);
  for (const status of ["day20", "noTicket", "credited"] as const)
    assert.deepEqual(parts(example({ status })), [0, 0, 0]);
});
test("aggregate attribution agrees with independent replays holding transfers and credits fixed", () => {
  const scenario = payoutExample(0, { ...defaults(0), deferred: 15 });
  const { shop, sales, asOf, openedAt } = scenario;
  sales[1].feeCents = sales[1].parts[0].feeCents = 51;
  sales[1].claims.push({
    status: "credited",
    id: "T-CREDIT",
    amountCents: 320,
    feeRestoredCents: 41,
    credit: "CREDITED",
    openedAt,
  });
  sales[2].claims.push({ status: "received", id: "T-RECEIVED", amountCents: 1, openedAt: null });
  sales.at(-2)!.claims.push({ status: "transit", id: "T-ON-WAY", amountCents: 499, openedAt });
  for (const amountCents of [1, 4122, 5000, 5150, 7170, 9000, 14670, 15000, 16000])
    for (const hold of [1, 22, 300, 499, 500, 680, 952, 1100, 1599, 2111, 3125, 4999, 5000]) {
      sales[0].claims[0].amountCents = hold;
      const project = (holdAll: boolean) =>
        readDesk(
          {
            name: "Private",
            tasks: [],
            summary: settlement({
              ...shop,
              asOf,
              sales: holdAll
                ? sales
                : sales.map((s) => ({ ...s, claims: s.claims.filter((c) => !isHeld(c.status)) })),
              transfers: [{ ...shop, reference: "OLD", amountCents, at: asOf - 1 }],
            }),
          },
          shop.seller,
        ).summary;
      const withHolds = project(true),
        withoutHolds = project(false);
      assert.deepEqual(parts(withHolds), [
        withoutHolds.upcomingCents! - withHolds.upcomingCents!,
        withoutHolds.laterCents! - withHolds.laterCents!,
        withHolds.shortfallCents - withoutHolds.shortfallCents,
      ]);
      const view = explainHolds(withHolds)!;
      assert.equal(view.uncoveredPriorCents, withoutHolds.shortfallCents);
      assert.deepEqual(
        view.weeks.map((w) => w.heldCents),
        withoutHolds.weeks.map((w, i) => w.remainingCents - withHolds.weeks[i].remainingCents),
      );
      assert.deepEqual(
        view.weeks.map((w) => w.priorCents),
        withoutHolds.weeks.map((w) => w.offsetCents),
      );
    }
});
test("weekly export reconciles once per window, with a separate uncovered balance and no buyer or order identifiers", () => {
  const s = example({ deferred: 15, claim: 12000 });
  const csv = weeklyCSV(s);
  assert.ok(csv);
  assert.match(csv, /^BORVAT_TEST_WEEK_EUR,shop,company,as_of_utc,/);
  assert.doesNotMatch(csv, /TEST-A-|TICKET-|BOX-|OLDER-|customer|address|@|phone|demo-b/i);
  const [header, prior, now, later, deficit] = csv
    .trim()
    .split("\r\n")
    .map((r) => r.split(","));
  assert.equal(header.length, 18);
  assert.equal(header.at(-1), "remaining_forecast_day");
  assert.deepEqual(
    [prior, now, later, deficit].map((r) => r[17]),
    ["", "", "", ""],
  );
  for (const row of [prior, now, later, deficit]) {
    assert.equal(row.length, header.length);
    assert.deepEqual(row.slice(1, 4), [s.seller, s.company, new Date(s.asOf).toISOString()]);
  }
  assert.deepEqual(prior.slice(10, 17), ["12000", "0", "12000", "0", "0", "0", "0"]);
  assert.deepEqual(now.slice(4, 17), [
    "2026-11-30",
    "2026-12-06",
    "2026-12-16",
    "next",
    "5",
    "5",
    "2500",
    "0",
    "0",
    "2500",
    "0",
    "0",
    "0",
  ]);
  assert.deepEqual(later.slice(6, 17), [
    "2026-12-23",
    "later",
    "15",
    "15",
    "7500",
    "0",
    "0",
    "7500",
    "0",
    "0",
    "0",
  ]);
  assert.equal(deficit[0], "shortfall");
  assert.deepEqual(deficit.slice(8, 17), ["0", "0", "0", "0", "0", "0", "0", "0", "2000"]);
  assert.equal(
    weeklyCSV(example({ status: "day20" }))!
      .trim()
      .split("\r\n").length,
    3,
  );
});
test("no attribution or weekly export during review or for conflicting totals", () => {
  for (const s of [
    example({ status: "review" }),
    { ...example(), heldCents: 999 },
    { ...example(), shortfallCents: 1 },
    { ...example(), upcomingCents: null },
    { ...example(), laterCents: 1 },
  ]) {
    assert.equal(explainHolds(s), null);
    assert.equal(weeklyCSV(s), null);
  }
  const changed = example();
  changed.weeks[0].offsetCents--;
  assert.equal(weeklyCSV(changed), null);
});

test("the shared test export accepts only typed numeric cells, strict dates and opaque identifiers", () => {
  for (const corrupt of [
    { seller: "=SUM(1)" },
    { company: "nick,1" },
    { simulation: false },
    { currency: "CAD" },
    { next: "@date" },
    { asOf: -1 },
    { asOf: NaN },
  ])
    assert.equal(weeklyCSV({ ...example(), ...corrupt } as SettlementSummary), null);
  for (const [field, value] of [
    ["from", "@x"],
    ["through", "bad"],
    ["parcels", "=SUM(1)"],
    ["count", "1\nx"],
  ] as const) {
    const original = example();
    Object.assign(original.weeks[0], { [field]: value });
    assert.equal(weeklyCSV(original), null);
  }
});
