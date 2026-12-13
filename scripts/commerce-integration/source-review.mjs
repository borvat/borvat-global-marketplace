import assert from "node:assert/strict";
import { readFileSync, existsSync, lstatSync, realpathSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
const json = (path) => JSON.parse(readFileSync(resolve(root, path), "utf8"));
const manifestBytes = readFileSync(
  resolve(root, "docs/source-recovery/manifest.json"),
);
assert.equal(
  createHash("sha256").update(manifestBytes).digest("hex"),
  "8d4b2d37d91adb02c926141eef75068f4599a375991d5855d473f131f277e31b",
  "Original recovery manifest changed",
);
const original = JSON.parse(manifestBytes);
// Only the reviewed relocation from 66a7095 is valid, never a generic path override.
const moves = new Map([
  [
    "apps/marketplace/scripts/redaction-tests.ts",
    "apps/marketplace/tests/redaction.test.ts",
  ],
]);
const seen = new Set();
const review = json("docs/commerce-integration/source-changes.json");
assert.equal(review.baseCommit, "bd08f17eede382d4cd7e997d1a5b52a0573918b2");
const accepted = new Map(review.changes.map((item) => [item.path, item]));
assert.equal(accepted.size, review.changes.length);
let unchanged = 0;
let evolved = 0;
for (const record of original.records.filter(
  (item) => item.status === "RECOVERED_TEXT",
)) {
  const change = accepted.get(record.destination);
  const movedTo = moves.get(record.destination);
  assert.equal(
    change?.movedTo,
    movedTo,
    "Unreviewed move: " + record.destination,
  );
  if (movedTo)
    assert.ok(
      !existsSync(resolve(root, record.destination)),
      "Original and relocated copy both present",
    );
  const path = resolve(root, movedTo ?? record.destination);
  assert.ok(!seen.has(path), "Repeated recovered path");
  seen.add(path);
  assert.ok(path.startsWith(root.endsWith(sep) ? root : root + sep));
  assert.ok(existsSync(path), "Original text missing: " + record.destination);
  assert.ok(
    lstatSync(path).isFile() && realpathSync(path) === path,
    "Expected a regular source file",
  );
  const actual = createHash("sha256").update(readFileSync(path)).digest("hex");
  if (change) {
    assert.equal(change.before, record.sha256);
    assert.equal(
      actual,
      change.after,
      "Reviewed source changed again: " + record.destination,
    );
    assert.notEqual(change.before, change.after);
    assert.ok(typeof change.reason === "string" && change.reason.trim());
    evolved++;
  } else {
    assert.equal(
      actual,
      record.sha256,
      "Unexpected original-source change: " + record.destination,
    );
    unchanged++;
  }
}
assert.equal(evolved, accepted.size);
assert.equal(unchanged + evolved, original.eligible_text_count);
console.log(
  JSON.stringify({
    status: "PASS",
    unchanged,
    reviewedChanges: evolved,
    reviewedMoves: moves.size,
    total: original.eligible_text_count,
    unresolvedOriginalAssets: original.binary_missing_count,
    meaning:
      "bounded source evolution, not original parity or release approval",
  }),
);
