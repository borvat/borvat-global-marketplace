/** Retain the original complete-response cap as a separate control. */
import assert from "node:assert/strict";
import { sellerOverview } from "../../packages/commerce-server/seller-settlement.mjs";
import { settlementSeed, reconcile } from "./settlement-seed.mjs";

const max = process.argv.includes("--brief") ? 8 : 2001;
await settlementSeed(
  max,
  new Set([1, 8, 50, 500, 2000, 2001]),
  ({ s, a }, ids) => {
    const n = ids.length;
    const read = () => sellerOverview(s, a);
    if (n > 2000) {
      assert.throws(read, /SETTLEMENT_REVIEW_REQUIRED/);
      console.log(JSON.stringify({ n, legacy: "SETTLEMENT_REVIEW_REQUIRED" }));
      return;
    }
    const times = [];
    for (let i = 0; i < 3; i++) {
      const start = performance.now();
      const value = read();
      const bytes = Buffer.byteLength(JSON.stringify(value));
      times.push({
        bytes,
        ms: Math.round((performance.now() - start) * 100) / 100,
      });
      reconcile(value.summary, n);
      assert.equal(value.summary.claims[0].order, ids[0]);
    }
    console.log(JSON.stringify({ n, legacy: times }));
  },
);
