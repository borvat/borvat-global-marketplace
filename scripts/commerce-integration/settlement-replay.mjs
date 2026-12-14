/** Independent local-calendar and balance checks. No provider, database or wall
 * clock. Use local Date arithmetic and count Wednesdays one day at a time
 * instead of the projection's Intl components and calendar offsets. */
import assert from "node:assert/strict";
import {
  deliveryWeek,
  holdDeadline,
  settlement,
} from "../../packages/markets/settlement.mjs";

process.env.TZ = "Europe/Amsterdam";
const local = (d) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
const move = (instant, days) => {
  const copy = new Date(instant);
  copy.setDate(copy.getDate() + days);
  return copy;
};
function next(instant, weekday) {
  let d = new Date(instant);
  while (d.getDay() !== weekday) d = move(d, 1);
  return d;
}
function period(instant) {
  const close = next(instant, 0);
  let monday = new Date(instant);
  while (monday.getDay() !== 1) monday = move(monday, -1);
  const first = next(move(close, 1), 3);
  const second = next(move(first, 1), 3);
  return { from: local(monday), through: local(close), due: local(second) };
}
const stats = {
  days: 0,
  calendarBoundaries: 0,
  deadlines: 0,
  statements: 0,
  parcels: 0,
  awaiting: 0,
  held: 0,
  released: 0,
  credited: 0,
  shortfalls: 0,
};
for (let d = new Date(2000, 0, 1); d.getFullYear() < 2100; d = move(d, 1)) {
  const end = move(d, 1).getTime() - 1;
  for (const stamp of [d.getTime(), end]) {
    assert.deepEqual(deliveryWeek(stamp), period(stamp));
    assert.equal(holdDeadline(stamp), move(stamp, 20).getTime());
    stats.calendarBoundaries++;
    stats.deadlines++;
  }
  stats.days++;
}
assert.equal(stats.days, 36525);
const seed = 0x20261216;
let state = seed;
function pick(count) {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return Math.floor((state / 0x100000000) * count);
}
const scope = { seller: "test", company: "company-01", currency: "EUR" };
for (let i = 0; i < 5000; i++) {
  const d = move(new Date(2000, 0, 1, 14, 30), pick(36525));
  const asOf = d.getTime(),
    dueDay = local(next(d, 3));
  const sales = [];
  let due = 0,
    later = 0,
    awaiting = 0,
    held = 0,
    returned = 0,
    restored = 0,
    released = 0;
  const invoiceCount = 2 + pick(10);
  for (let j = 0; j < invoiceCount; j++) {
    const id = "order-" + j;
    const parts = [];
    let value = 0,
      fee = 0;
    const n = 1 + pick(3),
      open = pick(6) === 0;
    for (let k = 0; k < n; k++) {
      const amount = 200 + pick(20000),
        cost = pick(200);
      const receivedAt =
        open && k === n - 1 ? null : move(d, -pick(84)).getTime();
      value += amount;
      fee += cost;
      parts.push({
        parcel: id + "-" + k,
        grossCents: amount,
        feeCents: cost,
        receivedAt,
      });
      if (receivedAt === null) {
        awaiting += amount - cost;
        stats.awaiting++;
      } else if (period(receivedAt).due <= dueDay) due += amount - cost;
      else later += amount - cost;
      stats.parcels++;
    }
    const sale = {
      ...scope,
      order: id,
      createdAt: move(d, -120 - pick(150)).getTime(),
      state: "matched",
      grossCents: value,
      feeCents: fee,
      parts,
      claims: [],
    };
    if (pick(3) !== 0) {
      const statuses = [
        "open",
        "open",
        "open",
        "transit",
        "dispute",
        "received",
        "credited",
      ];
      const status = statuses[pick(statuses.length - Number(open))];
      const days = pick(44);
      const cents = 1 + pick(value);
      const ticket = {
        id: "claim-" + j,
        amountCents: cents,
        openedAt: move(d, -days).getTime(),
        status,
      };
      if (status === "credited") {
        const restore = pick(Math.min(fee, cents) + 1);
        Object.assign(ticket, {
          credit: "credit-" + j,
          feeRestoredCents: restore,
        });
        returned += cents;
        restored += restore;
        stats.credited++;
      } else if (status === "open" && days >= 20) {
        released += cents;
        stats.released++;
      } else {
        held += cents;
        stats.held++;
      }
      sale.claims.push(ticket);
    }
    sales.push(sale);
  }
  const paid = pick(due + 1);
  const transfers = paid
    ? [
        {
          ...scope,
          reference: "prior",
          at: move(d, -7).getTime(),
          amountCents: paid,
        },
      ]
    : [];
  const input = { ...scope, sales, asOf, transfers };
  const result = settlement(input);
  // Directly compute the two balances, without allocating debit rows to weeks.
  const remaining = due - paid - held - returned + restored;
  const all = remaining + later;
  const expected = {
    next: dueDay,
    upcomingCents: Math.max(0, remaining),
    laterCents: Math.min(later, Math.max(0, all)),
    shortfallCents: Math.max(0, -all),
    heldCents: held,
    creditedCents: returned,
    restoredCents: restored,
    expiredCents: released,
    awaitingCents: awaiting,
  };
  for (const [key, value] of Object.entries(expected))
    assert.equal(result[key], value, "statement " + i + " field " + key);
  if (result.shortfallCents > 0) stats.shortfalls++;
  if (i % 20 === 0) {
    const reversed = sales
      .toReversed()
      .map((s) => ({
        ...s,
        parts: s.parts.toReversed(),
        createdAt: s.createdAt - 86400000,
      }));
    assert.deepEqual(
      settlement({ ...input, sales: reversed }),
      result,
      "order dates and input order cannot change receipt-based amounts",
    );
  }
  stats.statements++;
}
for (const v of Object.values(stats)) assert.ok(v > 0);
console.log(
  JSON.stringify(
    {
      profile: "synthetic EUR forecasts only",
      seed: seed.toString(16),
      timeZone: process.env.TZ,
      stats,
      status: "PASS",
    },
    null,
    2,
  ),
);
