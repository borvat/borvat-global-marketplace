/** Matched comparisons in the disposable SQLite fixture. Counts of statement
 * preparations and executions do not include transaction BEGIN / COMMIT,
 * order creation, query text, bound values, row contents or transport. */
import assert from "node:assert/strict";
import {
  sellerOverview,
  sellerStatementPages,
} from "../../packages/commerce-server/seller-settlement.mjs";
import { assemble } from "../../tests/commerce-server/_statement-pages-support.mjs";
import { settlementSeed, reconcile } from "./settlement-seed.mjs";

async function observe(db, fn) {
  const before = db.prepare;
  const metrics = { compiled: 0, executed: 0 };
  db.prepare = function (sql) {
    metrics.compiled++;
    const q = before.call(this, sql);
    for (const k of ["get", "all", "iterate", "run"]) {
      const call = q[k];
      q[k] = function (...args) {
        metrics.executed++;
        return call.apply(this, args);
      };
    }
    return q;
  };
  const t = performance.now();
  try {
    const view = await fn();
    return {
      view,
      metrics: {
        ...metrics,
        ms: Math.round((performance.now() - t) * 100) / 100,
      },
    };
  } finally {
    delete db.prepare;
    assert.equal(db.prepare, before);
  }
}
const count = 150;
await settlementSeed(count, new Set([count]), async ({ s, a }) => {
  const control = () => sellerOverview(s, a);
  const paged = async () => {
    const fresh = sellerStatementPages(s);
    return (await assemble(async (input) => ({ body: fresh.read(a, input) })))
      .data;
  };
  const before = s.db.prepare("SELECT total_changes() AS n").get().n;
  const baseline = control();
  reconcile(baseline.summary, count);
  assert.deepEqual(await paged(), baseline);
  const all = [];
  for (const fn of [
    control,
    paged,
    paged,
    control,
    paged,
    control,
    control,
    paged,
  ]) {
    const { view, metrics } = await observe(s.db, fn);
    assert.deepEqual(view, baseline);
    all.push({ reader: fn.name, ...metrics });
  }
  const writes = s.db.prepare("SELECT total_changes() AS n").get().n - before;
  assert.equal(writes, 0);
  console.log(
    JSON.stringify({ orders: count, writes, aligned: true, runs: all }),
  );
  // With no new evidence the number of prepared statements must remain
  // bounded. Do not select empty carrier and return logs for every order.
  const modern = all.filter((r) => r.reader === "paged");
  assert.equal(modern.length, 4);
  assert.ok(modern.every((r) => r.compiled < 40 && r.executed < 64));
});
