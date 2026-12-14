/** Drill-specific acceptance. Check the three databases read-only before
 * opening them in the application, then again after command recovery. */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { scenarios, sku } from "./orders.mjs";
import { databases } from "./checkpoint.mjs";
const tally = (db, table) =>
  db.prepare("SELECT count(*) AS n FROM " + table).get().n;
const sum = (items) => items.reduce((x, y) => x + y, 0);
const sorted = (items) => items.slice().sort((a, b) => a - b);

export function reconcile(dir, complete = false) {
  const connections = [];
  try {
    for (const name of databases)
      connections.push(new DatabaseSync(join(dir, name), { readOnly: true }));
    const [orders, bank, wms] = connections;
    const receipt = bank.prepare(
      "SELECT value FROM simulation WHERE scope=? AND binding=?",
    );
    const order =
      orders.prepare(`SELECT o.id,o.body,p.state,p.company,p.seller,m.reference,m.status
   FROM orders o JOIN portions p ON p.order_id=o.id JOIN payments m ON m.order_id=o.id
   WHERE o.external_key=?`);
    const refunds = bank.prepare(
      "SELECT value FROM simulation WHERE scope='refunds' AND json_extract(value,'$.orderId')=?",
    );
    const movement = wms.prepare(
      "SELECT company,stage FROM moves WHERE order_id=?",
    );
    const holds = wms.prepare(
      "SELECT * FROM holds WHERE order_id=? AND company=? ORDER BY round",
    );
    assert.equal(tally(orders, "orders"), 32);
    assert.equal(tally(orders, "portions"), 32);
    assert.equal(tally(orders, "payments"), 32);
    assert.equal(tally(orders, "payment_exceptions"), 0);
    assert.equal(tally(wms, "holds"), 24);
    assert.equal(tally(wms, "moves"), 32);
    assert.equal(tally(wms, "stock"), 2);
    assert.equal(tally(bank, "simulation"), 72);
    for (const item of wms.prepare("SELECT * FROM stock").all()) {
      assert.equal(item.sku, sku);
      assert.equal(item.units, 80);
      assert.ok(["test-a", "test-b"].includes(item.company));
    }
    const commands = orders.prepare("SELECT * FROM channel_commands").all();
    const open = commands.filter((c) => c.state === "unknown");
    const pending = complete
      ? []
      : scenarios.filter((x) => x.action !== "cancel").map((x) => x.action);
    assert.deepEqual(open.map((c) => c.operation).sort(), pending.sort());
    for (const cmd of commands) {
      assert.equal(cmd.dispatches, 1);
      assert.ok(cmd.state === "completed" || cmd.state === "unknown");
      const { payload } = JSON.parse(cmd.envelope);
      const accepted =
        cmd.state === "completed" ? JSON.parse(cmd.result) : null;
      if (cmd.operation === "provider-refund") {
        const proof = JSON.parse(receipt.get("refunds", cmd.id).value);
        assert.equal(proof.idempotencyKey, cmd.id);
        assert.equal(proof.orderId, payload.orderId);
        assert.equal(proof.amountCents, payload.amountCents);
        assert.equal(proof.reference, payload.reference);
        assert.equal(proof.status, "refunded");
        if (accepted) {
          assert.equal(accepted.receipt.reference, proof.refundReference);
          assert.equal(
            accepted.receipt.creditReference,
            payload.creditReference,
          );
        }
      } else {
        const rec = wms
          .prepare(
            "SELECT result,request_hash FROM commands WHERE company=? AND command=?",
          )
          .get(cmd.company, cmd.id);
        const proof = JSON.parse(rec.result);
        assert.equal(
          rec.request_hash,
          createHash("sha256").update(cmd.envelope).digest("hex"),
        );
        assert.equal(proof.company, cmd.company);
        assert.equal(proof.commandId, cmd.id);
        assert.equal(proof.status, "completed");
        if (accepted) assert.deepEqual(accepted, proof);
      }
    }
    assert.equal(commands.length, tally(wms, "commands") + 24);
    let captured = 0,
      returned = 0,
      seen = new Set(),
      paidCount = 0;
    for (const { key, seller, company, country, action } of scenarios) {
      const rec = order.get(key);
      const body = JSON.parse(rec.body);
      assert.equal(rec.seller, seller);
      assert.equal(rec.company, company);
      assert.equal(body.country, country);
      assert.equal(body.totalCents, 4495);
      const stock = movement.get(rec.id);
      assert.equal(stock.company, company);
      const units = holds.all(rec.id, company);
      const cash = refunds.all(rec.id).map((x) => JSON.parse(x.value));
      const awaiting = open.filter(
        (c) => JSON.parse(c.envelope).payload.orderId === rec.id,
      );
      assert.deepEqual(
        awaiting.map((c) => c.operation),
        complete || action === "cancel" ? [] : [action],
      );
      if (action === "cancel") {
        assert.equal(stock.stage, "cancel");
        assert.equal(rec.state, "cancelled");
        assert.equal(rec.reference, null);
        assert.equal(cash.length + units.length, 0);
        continue;
      }
      const paid = JSON.parse(receipt.get("intents", rec.reference).value);
      assert.equal(paid.orderId, rec.id);
      assert.equal(paid.amountCents, 4495);
      assert.equal(paid.currency, "EUR");
      const both = action === "provider-refund";
      const expected = both ? [2000, 2495] : action === "inspect" ? [2000] : [];
      assert.equal(
        stock.stage,
        action === "invoice"
          ? complete
            ? "receipt"
            : "invoice"
          : both && !complete
            ? "credit"
            : "refund",
      );
      assert.equal(
        rec.state,
        action === "invoice"
          ? complete
            ? "receipted"
            : "shipped"
          : both && !complete
            ? "credited"
            : "refund_recorded",
      );
      assert.equal(paid.status, both ? "refunded" : "succeeded");
      assert.equal(rec.status, both && complete ? "refunded" : "succeeded");
      assert.equal(paid.refundedCents ?? 0, sum(expected));
      assert.deepEqual(sorted(cash.map((c) => c.amountCents)), expected);
      for (const payment of cash) {
        assert.equal(payment.reference, rec.reference);
        assert.ok(!seen.has(payment.refundReference));
        seen.add(payment.refundReference);
      }
      paidCount++;
      returned += sum(expected);
      captured += paid.amountCents;
      assert.equal(units.length, expected.length);
      for (const [i, row] of units.entries()) {
        assert.equal(row.sku, sku);
        assert.equal(row.units, 1);
        assert.equal(row.round, i + 1);
        assert.equal(row.disposition, both ? "quarantine" : "released");
        assert.ok(row.received && row.credited);
        assert.equal(!!row.refunded, complete || i === 0);
      }
    }
    assert.equal(paidCount, 24);
    assert.equal(seen.size, 24);
    assert.equal(captured, 107880);
    assert.equal(returned, 51960);
    return {
      orders: 32,
      cancellations: 8,
      intents: paidCount,
      providerRefunds: seen.size,
      capturedCents: captured,
      refundedCents: returned,
      netCents: captured - returned,
      stockUnits: 160,
      quarantine: 16,
      released: 8,
      commands: commands.length,
      unknown: open.length,
    };
  } finally {
    for (const db of connections) db.close();
  }
}
