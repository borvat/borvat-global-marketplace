/** Opt-in segmented statement load exercise using only local test contracts. */
import assert from "node:assert/strict";
import {
  register,
  assemble,
} from "../../tests/commerce-server/_statement-pages-support.mjs";
import { sellerOverview } from "../../packages/commerce-server/seller-settlement.mjs";
import { settlementSeed, reconcile } from "./settlement-seed.mjs";

const max = process.argv.includes("--brief") ? 101 : 5001;
const checkpoints = new Set([1, 50, 100, 101, 500, 2000, 2001, 5000, 5001]);
const elapsed = (t) => Math.round((performance.now() - t) * 100) / 100;
let api;
await settlementSeed(max, checkpoints, async (f, ids) => {
  api ??= await register(f);
  const { ok, call, bind } = api;
  const n = ids.length;
  const begin = performance.now();
  if (n > 5000) {
    const refusal = await call({ action: "open" });
    assert.equal(refusal.status, 409);
    assert.equal(refusal.body.error, "SETTLEMENT_REVIEW_REQUIRED");
    console.log(JSON.stringify({ n, limited: refusal.body.error }));
    return;
  }
  const { data, metrics, revision } = await assemble(ok);
  const fullMs = elapsed(begin);
  reconcile(data.summary, n);
  assert.equal(data.summary.claims[0].order, ids[0]);
  assert.deepEqual(
    new Set(data.summary.deliveries.map((d) => d.order)),
    new Set(ids),
  );
  assert.equal(
    data.summary.deliveries.filter((d) => d.receivedAt === null).length,
    Number(n >= 2),
  );
  if (n >= 2) assert.equal(data.summary.deliveries.at(-1).order, ids[1]);
  if (n <= 2000) assert.deepEqual(data, sellerOverview(f.s, f.a));
  else
    assert.throws(() => sellerOverview(f.s, f.a), /SETTLEMENT_REVIEW_REQUIRED/);
  const refresh = [];
  for (let i = 0; i < 3; i++) {
    const { ms, bytes, body } = await ok({ action: "open", revision });
    assert.equal(body.action, "current");
    assert.ok(bytes < 400);
    refresh.push({ ms, bytes });
  }
  const largest = Math.max(...metrics.map((m) => m.bytes));
  assert.ok(largest < 65536);
  console.log(
    JSON.stringify({
      n,
      fullMs,
      pages: metrics.length - 1,
      first: metrics[0],
      maxResponseBytes: largest,
      totalBytes: metrics.reduce((a, b) => a + b.bytes, 0),
      refresh,
      heldCents: data.summary.heldCents,
      nextCents: data.summary.upcomingCents,
      laterCents: data.summary.laterCents,
      awaitingCents: data.summary.awaitingCents,
      earliestReturnIncluded: true,
    }),
  );
  if (n === 101 || n === 5000) {
    const other = { token: f.b, headers: await bind(f.b) };
    const wrong = await call({ action: "page", revision, offset: 100 }, other);
    assert.equal(wrong.status, 409);
    const second = await assemble((input) => ok(input, other));
    assert.equal(second.data.summary.deliveries.length, 0);
    assert.equal(second.data.summary.heldCents, 0);
    assert.equal(second.data.summary.upcomingCents, 0);
  }
});
