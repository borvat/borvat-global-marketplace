/** From the repository root, recompute the included sample statements using
 * the isolated calculator and actual UI exporter. No connections or writes. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const moduleAt = (name) =>
  pathToFileURL(resolve("apps/marketplace/src/lib/commercial", name + ".ts")).href;
const { defaults, payoutExample } = await import(moduleAt("payout-example"));
const { merchantCSV } = await import(moduleAt("merchant-desk"));
for (const [label, change, next, due, later, held] of [
  ["sunday", {}, "2026-12-16", 5000, 0, 5000],
  ["monday", { date: "2026-12-07" }, "2026-12-23", 5000, 0, 5000],
  ["split", { deferred: 5 }, "2026-12-16", 2500, 2500, 5000],
  ["pickup", { collected: false }, "2026-12-16", 0, 0, 5000],
  ["release", { status: "day20" }, "2026-12-30", 5000, 0, 0],
  ["transit", { status: "transit" }, "2026-12-30", 0, 0, 5000],
  ["credit", { status: "credited" }, "2026-12-16", 5000, 0, 0],
]) {
  const { data: { summary: s } } = payoutExample(0, { ...defaults(0), ...change });
  const result = merchantCSV(s).replaceAll("\r\n", "\n");
  assert.deepEqual([s.next, s.upcomingCents, s.laterCents, s.heldCents], [next, due, later, held]);
  const archived = new URL("./evidence/example-" + label + ".csv", import.meta.url);
  assert.equal(result, (await readFile(archived, "utf8")).replaceAll("\r\n", "\n"));
  console.log("PASS", label, next, due, later, held);
}
