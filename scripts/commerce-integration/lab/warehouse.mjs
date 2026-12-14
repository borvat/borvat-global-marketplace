/** A standalone test double for the exported, loopback-only lab. It never opens BORVAT's order database. */
import {
  testCredit,
  deliveryBreakdown,
  CREDIT_RULE,
} from "../../../packages/markets/test-credit.mjs";
import { RATE_CONTRACT } from "../../../packages/markets/delivery-rates.mjs";
import { SHIPMENT_CONTRACT } from "../../../packages/commerce-server/test-shipments.mjs";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";

const digest = (input) =>
  createHash("sha256").update(JSON.stringify(input)).digest("hex");
export function simulatedWarehouse(dir, records) {
  const db = new DatabaseSync(join(dir, "simulated-warehouse.sqlite"));
  db.exec(`
 CREATE TABLE IF NOT EXISTS stock(company TEXT NOT NULL,sku TEXT NOT NULL,units INTEGER NOT NULL CHECK(units>=0),PRIMARY KEY(company,sku));
 CREATE TABLE IF NOT EXISTS commands(company TEXT NOT NULL,command TEXT NOT NULL,request_hash TEXT NOT NULL,result TEXT NOT NULL,PRIMARY KEY(company,command));
 CREATE TABLE IF NOT EXISTS holds(company TEXT NOT NULL,order_id TEXT NOT NULL,sku TEXT NOT NULL,units INTEGER NOT NULL CHECK(units>0),disposition TEXT NOT NULL CHECK(disposition IN ('quarantine','released','held')),PRIMARY KEY(company,order_id));
 CREATE TABLE IF NOT EXISTS moves(company TEXT NOT NULL,order_id TEXT NOT NULL,stage TEXT NOT NULL,lines TEXT NOT NULL,PRIMARY KEY(company,order_id));
 `);
  const catalog = new Set();
  const binding = (company, sku, pack) => JSON.stringify([company, sku, pack]);
  db.exec("BEGIN IMMEDIATE");
  try {
    const put = db.prepare("INSERT OR IGNORE INTO stock VALUES(?,?,?)");
    for (const r of records) {
      assert.ok(Number.isSafeInteger(r.units) && r.units >= 0);
      catalog.add(binding(r.company, r.sku, r.pack));
      put.run(r.company, r.sku, r.units);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    db.close();
    throw error;
  }
  function receiver(company) {
    const read = () =>
      Object.fromEntries(
        db
          .prepare("SELECT sku,units FROM stock WHERE company=?")
          .all(company)
          .map((row) => [row.sku, row.units]),
      );
    const known = (e) => {
      assert.equal(e.mode, "test");
      assert.equal(e.source, "borvat-test");
      assert.equal(e.company_id, company);
      const r = db
        .prepare(
          "SELECT request_hash,result FROM commands WHERE company=? AND command=?",
        )
        .get(company, e.command_id);
      if (!r) return;
      assert.equal(r.request_hash, digest(e));
      return JSON.parse(r.result);
    };
    function apply(op, payload) {
      const { orderId, lines, sellerId } = payload;
      const available = read();
      assert.ok(
        lines.length > 0 &&
          lines.every(
            (l) =>
              l.sellerId === sellerId &&
              l.company === company &&
              Object.hasOwn(available, l.skuId) &&
              Number.isSafeInteger(l.quantity) &&
              l.quantity > 0 &&
              Number.isSafeInteger(l.packQuantity) &&
              l.packQuantity > 0,
          ),
      );
      const previous = db
        .prepare("SELECT stage,lines FROM moves WHERE company=? AND order_id=?")
        .get(company, orderId);
      const units = new Map();
      for (const l of lines)
        units.set(
          l.skuId,
          (units.get(l.skuId) ?? 0) + l.quantity * l.packQuantity,
        );
      if (op === "reserve") {
        if (
          previous ||
          Array.from(units).some(([sku, total]) => available[sku] < total)
        )
          return false;
        for (const [sku, total] of units)
          db.prepare(
            "UPDATE stock SET units=units-? WHERE company=? AND sku=?",
          ).run(total, company, sku);
        db.prepare("INSERT INTO moves VALUES(?,?,?,?)").run(
          company,
          orderId,
          op,
          digest(lines),
        );
        return true;
      }
      // Physical inspection is independent of credit and refund recording. It is
      // the only action that can release a returned unit to sellable stock.
      if (op === "inspect") {
        const held = db
          .prepare(
            "SELECT sku,units,disposition FROM holds WHERE company=? AND order_id=?",
          )
          .get(company, orderId);
        if (
          !held ||
          held.disposition !== "quarantine" ||
          previous?.lines !== digest(lines) ||
          !["released", "held"].includes(payload.disposition) ||
          payload.references.return?.lineId !== held.sku ||
          payload.references.return.quantity !== held.units
        )
          return false;
        db.prepare(
          "UPDATE holds SET disposition=? WHERE company=? AND order_id=?",
        ).run(payload.disposition, company, orderId);
        if (payload.disposition === "released")
          db.prepare(
            "UPDATE stock SET units=units+? WHERE company=? AND sku=?",
          ).run(held.units, company, held.sku);
        return {
          disposition: payload.disposition,
          lineId: held.sku,
          quantity: held.units,
        };
      }
      const required = {
        cancel: "reserve",
        pick: "reserve",
        pack: "pick",
        ship: "pack",
        invoice: "ship",
        receipt: "invoice",
        return: "receipt",
        credit: "return",
        refund: "credit",
      };
      if (
        !previous ||
        required[op] !== previous.stage ||
        previous.lines !== digest(lines)
      )
        return false;
      if (op === "cancel")
        for (const [sku, total] of units)
          db.prepare(
            "UPDATE stock SET units=units+? WHERE company=? AND sku=?",
          ).run(total, company, sku);
      if (op === "return") {
        assert.ok(
          units.has(payload.lineId) &&
            Number.isSafeInteger(payload.quantity) &&
            payload.quantity > 0 &&
            payload.quantity <= units.get(payload.lineId),
        );
        db.prepare("INSERT INTO holds VALUES (?,?,?,?,'quarantine')").run(
          company,
          orderId,
          payload.lineId,
          payload.quantity,
        );
      }
      db.prepare("UPDATE moves SET stage=? WHERE company=? AND order_id=?").run(
        op,
        company,
        orderId,
      );
      return op === "return"
        ? {
            lineId: payload.lineId,
            quantity: payload.quantity,
            disposition: "quarantine",
          }
        : true;
    }
    return {
      mode: "test",
      durableIdempotency: true,
      shippingContract: "single-seller-test-v1",
      returnInspection: "test-quarantine-v1",
      creditContract: CREDIT_RULE,
      rateContract: RATE_CONTRACT,
      shipmentContract: SHIPMENT_CONTRACT,
      availability: async () => read(),
      supportsOffer: (o) =>
        o.company === company && catalog.has(binding(company, o.sku, o.pack)),
      lookup: async (e) => {
        const result = known(e);
        return result
          ? { kind: "found", evidence: result }
          : { kind: "absent", authoritative: true };
      },
      execute: async (e) => {
        db.exec("BEGIN IMMEDIATE");
        try {
          const prior = known(e);
          if (prior) {
            db.exec("COMMIT");
            return prior;
          }
          const { operation, payload, command_id: commandId } = e;
          const accepted = apply(operation, payload);
          const reference = "SIM-" + operation.toUpperCase() + "-" + commandId;
          let invoice;
          if (operation === "invoice" && accepted) {
            const sum = payload.lines.reduce(
              (a, l) => a + l.quantity * l.unitPriceCents,
              0,
            );
            invoice = payload.deliveryCharge ?? {
              totalCents: sum,
              currency: "EUR",
              shippingCents: 0,
            };
            assert.equal(invoice.currency, "EUR");
            assert.equal(invoice.totalCents, sum + invoice.shippingCents);
            assert.ok(
              deliveryBreakdown(sum, invoice),
              "Unknown or inconsistent tariff",
            );
          }
          const credit =
            operation === "credit" && accepted
              ? testCredit(
                  payload.lines,
                  payload.references.invoice,
                  payload.references.return,
                )
              : null;
          if (operation === "credit" && accepted)
            assert.ok(
              credit,
              "Require observed test invoice and physical return",
            );
          const settling =
            accepted && (operation === "receipt" || operation === "refund")
              ? payload.references[
                  operation === "receipt" ? "invoice" : "credit"
                ]
              : null;
          const result = {
            company,
            commandId,
            status: accepted ? "completed" : "rejected",
            references: accepted ? [reference] : [],
            native: {
              reference,
              ...credit,
              ...(settling
                ? {
                    document: settling.reference,
                    totalCents: settling.totalCents,
                    currency: settling.currency,
                  }
                : {}),
              ...(typeof accepted === "object" ? accepted : {}),
              ...(invoice
                ? {
                    currency: invoice.currency,
                    totalCents: invoice.totalCents,
                    shippingCents: invoice.shippingCents,
                    ...(invoice.shippingBasis && {
                      shippingBasis: invoice.shippingBasis,
                    }),
                  }
                : {}),
            },
          };
          db.prepare("INSERT INTO commands VALUES(?,?,?,?)").run(
            company,
            commandId,
            digest(e),
            JSON.stringify(result),
          );
          db.exec("COMMIT");
          return result;
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
      },
    };
  }
  return {
    receivers: Object.fromEntries(
      [...new Set(records.map((r) => r.company))].map((company) => [
        company,
        receiver(company),
      ]),
    ),
    close: () => db.close(),
  };
}
