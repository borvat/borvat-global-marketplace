import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { checkout } from "./_payments-support.mjs";
import { exerciseExports } from "../../scripts/commerce-integration/native-exports.mjs";
import { simulatedWarehouse } from "../../scripts/commerce-integration/lab/warehouse.mjs";

test("disposable accounting simulator holds seller reports through two outages, lost invoice and receipt replies and duplicate exports", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "borvat-warehouse-interruption-"));
  writeFileSync(join(dir, ".borvat-synthetic-only"), "");
  const warehouse = simulatedWarehouse(dir, [
    { company: "TEST-B", sku: "TEST-C1", pack: 1, units: 2 },
  ]);
  const db = new DatabaseSync(join(dir, "simulated-warehouse.sqlite"), {
    readOnly: true,
  });
  t.after(() => {
    db.close();
    warehouse.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const result = await exerciseExports(
    warehouse.receivers["TEST-B"],
    checkout,
    async ({ invoices, receipts }) => {
      const records = db
        .prepare("SELECT result FROM commands WHERE company='TEST-B'")
        .all()
        .map((r) => JSON.parse(r.result).native.reference);
      assert.equal(
        records.filter((x) => x.startsWith("SIM-INVOICE-")).length,
        invoices,
      );
      assert.equal(
        records.filter((x) => x.startsWith("SIM-RECEIPT-")).length,
        receipts,
      );
    },
  );
  assert.equal(result.reopens, 5);
  assert.deepEqual(result.sent, { invoice: 1, receipt: 1 });
  assert.deepEqual(
    result.trace.map((x) => x.recognizedCents),
    [0, 0, 0, 0, 0, 0, 2495, 2495],
  );
  assert.deepEqual(result.inventory, { before: 2, after: 1 });
  assert.equal(result.alerts.length, 4);
  assert.equal(new Set(result.alerts.map((x) => x.command)).size, 2);
});
