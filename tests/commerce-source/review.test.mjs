/** The immutable parity gate remains separate. These checks cover named text evolution. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
  renameSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = fileURLToPath(new URL("../../", import.meta.url));
const script = "scripts/commerce-integration/source-review.mjs";
const manifest = "docs/source-recovery/manifest.json";
const changes = "docs/commerce-integration/source-changes.json";
const oldPath = "apps/marketplace/scripts/redaction-tests.ts";
const current = "apps/marketplace/tests/redaction.test.ts";

test("the text review checks both sides of the one recorded relocation and every other record", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "borvat-review-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const copy = (path) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    copyFileSync(join(root, path), join(dir, path));
  };
  for (const path of [script, manifest, changes]) copy(path);
  const data = JSON.parse(readFileSync(join(dir, manifest), "utf8"));
  for (const record of data.records.filter(
    (r) => r.status === "RECOVERED_TEXT",
  )) {
    copy(record.destination === oldPath ? current : record.destination);
  }
  const check = (code, pattern) => {
    const run = spawnSync(process.execPath, [script], {
      cwd: dir,
      encoding: "utf8",
    });
    assert.equal(run.status, code, run.stderr);
    if (pattern) assert.match(run.stderr, pattern);
    else {
      const report = JSON.parse(run.stdout);
      assert.equal(report.total, 499);
      assert.equal(report.unchanged + report.reviewedChanges, report.total);
      assert.equal(report.reviewedMoves, 1);
      assert.equal(report.unresolvedOriginalAssets, 69);
    }
  };
  check(0);
  writeFileSync(join(dir, current), "drift");
  check(1, /Reviewed source changed again/);
  copy(current);
  copyFileSync(join(dir, current), join(dir, oldPath));
  check(1, /both present/);
  rmSync(join(dir, oldPath));
  renameSync(join(dir, current), join(dir, "misplaced.test.ts"));
  check(1, /Original text missing/);
  copy(current);
  const review = JSON.parse(readFileSync(join(dir, changes), "utf8"));
  review.changes.find((row) => row.path === oldPath).movedTo =
    "misplaced.test.ts";
  writeFileSync(join(dir, changes), JSON.stringify(review));
  check(1, /Unreviewed move/);
  copy(changes);
  const untouched = data.records.find(
    (r) =>
      r.status === "RECOVERED_TEXT" &&
      !review.changes.some((c) => c.path === r.destination),
  );
  writeFileSync(join(dir, untouched.destination), "different");
  check(1, /Unexpected original-source change/);
  copy(untouched.destination);
  writeFileSync(join(dir, manifest), JSON.stringify(data));
  check(1, /Original recovery manifest changed/);
});
