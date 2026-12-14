import test from "node:test";
import assert from "node:assert/strict";
import {
  deliveryWeek,
  holdDeadline,
  settlement,
  nextWednesday,
} from "../../packages/markets/settlement.mjs";

const at = (date) =>
  Date.parse(date.length === 10 ? date + "T11:00:00Z" : date);
const scope = { seller: "shop", company: "seller-company", currency: "EUR" };
const delivery = (n, amount, receivedAt, fee = 0) => ({
  parcel: "package-" + n,
  receivedAt,
  grossCents: amount,
  feeCents: fee,
});
function sale(
  order = "old",
  grossCents = 5000,
  receivedAt = at("2026-11-18"),
  feeCents = 0,
) {
  return {
    ...scope,
    order,
    createdAt: at("2026-10-01"),
    grossCents,
    feeCents,
    state: "matched",
    parts: [delivery(order, grossCents, receivedAt, feeCents)],
    claims: [],
  };
}
const sample = (status = "open") => {
  const earlier = sale();
  earlier.claims.push({
    id: "RMA",
    openedAt: at("2026-12-10"),
    amountCents: 5000,
    status,
  });
  return {
    ...scope,
    asOf: at("2026-12-14"),
    sales: [
      earlier,
      ...Array.from({ length: 20 }, (_, i) =>
        sale("new" + i, 500, at("2026-12-06")),
      ),
    ],
    transfers: [
      {
        ...scope,
        at: at("2026-12-02"),
        reference: "provider-01",
        amountCents: 5000,
      },
    ],
  };
};

test("Delivery, never sale date, starts a local Monday–Sunday week. Due second Wednesday after closing Sunday", () => {
  assert.deepEqual(deliveryWeek(at("2026-11-30")), {
    from: "2026-11-30",
    through: "2026-12-06",
    due: "2026-12-16",
  });
  assert.equal(deliveryWeek(at("2026-12-06T22:59:59.999Z")).due, "2026-12-16");
  assert.equal(deliveryWeek(at("2026-12-06T23:00:00.000Z")).due, "2026-12-23");
  assert.equal(deliveryWeek(at("2026-12-31")).due, "2027-01-13");
  assert.equal(deliveryWeek(at("2026-06-07T21:59Z")).due, "2026-06-17");
  assert.equal(deliveryWeek(at("2026-06-07T22:00Z")).due, "2026-06-24");
  assert.equal(nextWednesday(at("2026-12-16")), "2026-12-16");
  assert.equal(nextWednesday(at("2026-12-17")), "2026-12-23");
});
test("A 50 EUR ticket on a previously paid order immediately reserves half of 20 new receipts", () => {
  const input = sample();
  const before = structuredClone(input);
  before.sales[0].claims = [];
  assert.equal(settlement(before).upcomingCents, 10000);
  const projected = settlement(input);
  assert.equal(projected.next, "2026-12-16");
  assert.equal(projected.weeks.at(-1).count, 20);
  assert.equal(projected.upcomingCents, 5000);
  assert.equal(projected.heldCents, 5000);
  assert.equal(projected.paidCents, 5000);
  assert.equal(projected.laterCents, 0);
  assert.equal(projected.creditedCents, 0);
  assert.deepEqual(settlement(input), projected);
});
test("Open ticket expires exactly at the local 20-day anniversary. A release only removes the hold", () => {
  const f = sample();
  f.transfers.push({
    ...scope,
    at: at("2026-12-16"),
    reference: "paid-50",
    amountCents: 5000,
  });
  const end = at("2026-12-30");
  f.asOf = end - 1;
  assert.equal(settlement(f).upcomingCents, 0);
  f.asOf = end;
  const released = settlement(f);
  assert.equal(released.claims[0].status, "released");
  assert.equal(released.heldCents, 0);
  assert.equal(released.upcomingCents, 5000);
  f.transfers.push({
    ...scope,
    at: end,
    reference: "paid-rest",
    amountCents: 5000,
  });
  f.asOf = at("2027-01-15");
  assert.equal(settlement(f).upcomingCents, 0);
});
test("proof of transit, receipt and dispute stop expiry. Only confirmed credits replace holds", () => {
  for (const status of ["received", "transit", "review"]) {
    const f = sample(status);
    f.asOf = at("2027-01-13");
    const p = settlement(f);
    assert.equal(p.heldCents, 5000);
    assert.equal(p.upcomingCents, status === "review" ? null : 5000);
  }
  const f = sample("credited");
  f.sales[0].claims[0] = {
    ...f.sales[0].claims[0],
    credit: "credit-5",
    feeRestoredCents: 0,
  };
  assert.equal(settlement(f).creditedCents, 5000);
  assert.equal(settlement(f).upcomingCents, 5000);
  assert.equal(settlement(f).heldCents, 0);
});
test("Undelivered parcels carry no maturity. Split receipts roll to their respective weeks regardless of shipment order", () => {
  const s = sale("basket", 10000, null, 1000);
  const calc = () =>
    settlement({ ...scope, asOf: at("2026-12-14"), sales: [s] });
  assert.equal(calc().upcomingCents, 0);
  assert.equal(calc().awaitingCents, 9000);
  assert.equal(calc().deliveries[0].due, null);
  s.parts = [
    delivery("A", 6000, null, 600),
    delivery("B", 4000, at("2026-12-06"), 400),
  ];
  assert.equal(calc().upcomingCents, 3600);
  assert.equal(calc().awaitingCents, 5400);
  s.parts[0].receivedAt = at("2026-12-07");
  assert.equal(calc().upcomingCents, 3600);
  assert.equal(calc().laterCents, 5400);
  assert.deepEqual(
    calc().weeks.map((w) => w.due),
    ["2026-12-16", "2026-12-23"],
  );
  s.state = "pending";
  assert.equal(calc().upcomingCents, 0);
  assert.equal(calc().pending, 1);
  s.state = "review";
  assert.equal(calc().blocked, true);
});
test("Partial credits restore commission once. Deficit never becomes a negative payment", () => {
  const s = sale("A", 1001, at("2026-12-04"), 100);
  s.claims = [
    {
      id: "1",
      openedAt: at("2026-12-07"),
      amountCents: 601,
      status: "credited",
      credit: "credit1",
      feeRestoredCents: 60,
    },
    { id: "2", openedAt: at("2026-12-13"), amountCents: 400, status: "open" },
  ];
  const result = settlement({ ...scope, asOf: at("2026-12-15"), sales: [s] });
  assert.equal(result.upcomingCents, 0);
  assert.equal(result.shortfallCents, 40);
  assert.equal(result.restoredCents, 60);
  assert.equal(result.heldCents, 400);
});
test("20-day clock keeps local time through both clock changes. Gaps advance, overlaps use the later local hour", () => {
  assert.equal(holdDeadline(at("2026-03-16T13:00Z")), at("2026-04-05T12:00Z"));
  assert.equal(holdDeadline(at("2026-10-10T12:00Z")), at("2026-10-30T13:00Z"));
  assert.equal(holdDeadline(at("2026-03-09T01:30Z")), at("2026-03-29T01:30Z"));
  assert.equal(holdDeadline(at("2026-10-05T00:30Z")), at("2026-10-25T01:30Z"));
});
test("Mixed companies, crossed shops, overclaims, duplicate evidence, future timestamps and unsafe cents fail closed", () => {
  for (const mutate of [
    (f) => (f.sales[0].company = "other"),
    (f) => (f.sales[0].seller = "other"),
    (f) => (f.transfers[0].seller = "other"),
    (f) => (f.transfers[0].company = "other"),
    (f) => (f.sales[0].currency = "USD"),
    (f) => f.sales.push(f.sales[0]),
    (f) => f.transfers.push(f.transfers[0]),
    (f) => (f.sales[0].parts[0].receivedAt = at("2027-01-01")),
    (f) => (f.sales[1].parts[0].parcel = f.sales[0].parts[0].parcel),
    (f) => f.sales[0].claims[0].amountCents++,
    (f) => f.sales[0].claims.push(f.sales[0].claims[0]),
    (f) => f.sales[0].parts[0].grossCents--,
    (f) => (f.transfers[0].amountCents = 25.3),
    (f) => (f.sales[0].feeCents = -1),
    (f) => (f.transfers[0].amountCents = Number.MAX_SAFE_INTEGER),
  ]) {
    const f = sample();
    mutate(f);
    assert.throws(() => settlement(f), /INVALID_SETTLEMENT_EVIDENCE/);
  }
});
