/** Build real exercise orders in an isolated marked store. No raw inserts,
 * payment provider credentials, clock from the browser or external API. */
import assert from "node:assert/strict";
import { start } from "../../tests/commerce-server/_lab-support.mjs";
import { testCapture } from "../../packages/commerce-server/refunds.mjs";
import { simulateParcel } from "../../packages/commerce-server/test-shipments.mjs";

export const measuredAt = Date.parse("2026-12-14T11:00Z");
export function reconcile(s, n) {
  const sunday = Math.min(n, 999) - Number(n >= 2);
  const monday = Math.max(0, n - 999);
  const waiting = Number(n >= 2);
  assert.equal(s.seller, "seller-a");
  assert.equal(s.company, "test-a");
  assert.equal(s.next, "2026-12-16");
  assert.equal(s.deliveries.length, n);
  assert.equal(s.claims.length, 1);
  assert.equal(s.claims[0].status, "open");
  assert.equal(s.heldCents, 3490);
  assert.equal(s.creditedCents, 0);
  assert.equal(s.awaitingCents, 3190 * waiting);
  assert.equal(s.grossCents, 3490 * (sunday + monday));
  assert.equal(s.feeCents, 300 * (sunday + monday));
  assert.equal(s.upcomingCents, Math.max(0, 3190 * sunday - 3490));
  assert.equal(s.laterCents, 3190 * monday);
  assert.equal(s.shortfallCents, Math.max(0, 3490 - 3190 * (sunday + monday)));
  assert.equal(s.weeks[0].due, "2026-12-16");
  assert.equal(s.weeks[0].count, sunday);
  if (monday) {
    assert.equal(s.weeks[1].due, "2026-12-23");
    assert.equal(s.weeks[1].count, monday);
  }
}

export async function settlementSeed(max, checkpoints, read) {
  assert.ok(Number.isInteger(max) && max >= 1 && max <= 5001);
  const clean = [];
  try {
    const f = start(
      {
        after(fn) {
          clean.push(fn);
        },
      },
      5990,
      max + 4,
    );
    const { s, a, buyer, admin, provider, place } = f;
    const sellerId = "seller-a";
    const first = Date.parse("2026-12-06T22:43:20Z");
    const ids = [];
    let now = first;
    s.now = () => now;
    for (let n = 1; n <= max; n++) {
      now = first + n * 1000;
      const { id } = await place("a1", "test-scale-order-" + n);
      ids.push(id);
      await testCapture(s, admin, id, provider);
      for (const action of ["pick", "pack", "ship", "invoice", "receipt"]) {
        const result = await s.executePortion(
          a,
          id,
          sellerId,
          action,
          {},
          action,
        );
        assert.equal(result.command.state, "completed");
      }
      const { shipment } = s.order(admin, id).portions[0];
      for (const [index, stage] of [
        "collected",
        "transit",
        "out",
        n === 2 ? "pickup" : "delivered",
      ].entries())
        simulateParcel(s, admin, id, {
          sellerId,
          stage,
          parcel: shipment.id,
          version: shipment.version + index,
        });
      if (n === 1) s.requestReturn(buyer, id, "a1", 1, 1);
      if (n % 500 === 0) console.log(JSON.stringify({ orders: n }));
      if (checkpoints.has(n)) {
        now = measuredAt;
        await read(f, ids, (t) => {
          now = t;
        });
      }
    }
  } finally {
    for (const fn of clean.reverse()) await fn();
  }
}
