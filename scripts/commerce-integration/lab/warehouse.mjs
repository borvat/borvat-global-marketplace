import { simulatedDocument, testDocumentSchema } from "./billing.mjs";
/** A standalone test double for the exported, loopback-only lab. It never opens BORVAT's order database. */
import {
  testCredit,
  deliveryBreakdown,
  CREDIT_RULE,
  RETURN_SERIES,
  creditSequence,
} from "../../../packages/markets/test-credit.mjs";
import { RATE_CONTRACT } from "../../../packages/markets/delivery-rates.mjs";
import { DISPATCH_CONTRACT } from "../../../packages/commerce-server/dispatch.mjs";
import { partialSchema, advance } from "./partial.mjs";
import { SHIPMENT_CONTRACT } from "../../../packages/commerce-server/test-shipments.mjs";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";

const digest = (input) =>
  createHash("sha256").update(JSON.stringify(input)).digest("hex");
export function simulatedWarehouse(dir, records, documentClock = Date.now) {
  const db = new DatabaseSync(join(dir, "simulated-warehouse.sqlite"));
  db.exec(`
 CREATE TABLE IF NOT EXISTS stock(company TEXT NOT NULL,sku TEXT NOT NULL,units INTEGER NOT NULL CHECK(units>=0),PRIMARY KEY(company,sku));
 CREATE TABLE IF NOT EXISTS commands(company TEXT NOT NULL,command TEXT NOT NULL,request_hash TEXT NOT NULL,result TEXT NOT NULL,PRIMARY KEY(company,command));
 CREATE TABLE IF NOT EXISTS holds(
   company TEXT NOT NULL, order_id TEXT NOT NULL, round INTEGER NOT NULL CHECK(round>0),
   sku TEXT NOT NULL, units INTEGER NOT NULL CHECK(units>0),
   disposition TEXT NOT NULL CHECK(disposition IN ('quarantine','released','held')),
   received TEXT NOT NULL, credited TEXT, refunded TEXT,
   PRIMARY KEY(company,order_id,round)
 );
 CREATE TABLE IF NOT EXISTS moves(company TEXT NOT NULL,order_id TEXT NOT NULL,stage TEXT NOT NULL,lines TEXT NOT NULL,PRIMARY KEY(company,order_id));
 ${testDocumentSchema}
 ${partialSchema}
 `);
  if (
    !db
      .prepare("PRAGMA table_info(holds)")
      .all()
      .some((col) => col.name === "round")
  ) {
    db.close();
    throw Error("Incompatible disposable warehouse. Start a fresh lab.");
  }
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
    // Prior quantities and receipts come from the receiver's own posted commands.
    // Replayed client data is never accepted as a prior return.
    function history(orderId) {
      const dbRows = db
        .prepare(
          `SELECT h.*, a.result AS intake, c.result AS credit, p.result AS payment
        FROM holds h LEFT JOIN commands a ON h.company=a.company AND h.received=a.command
        LEFT JOIN commands c ON h.company=c.company AND h.credited=c.command
        LEFT JOIN commands p ON h.company=p.company AND h.refunded=p.command
        WHERE h.company=? AND h.order_id=? ORDER BY h.round`,
        )
        .all(company, orderId);
      return dbRows.map((row, i) => {
        const intake = JSON.parse(row.intake)?.native;
        assert.equal(row.round, i + 1);
        assert.equal(intake.lineId, row.sku);
        assert.equal(intake.quantity, row.units);
        return {
          return: intake,
          credit: JSON.parse(row.credit)?.native,
          refund: JSON.parse(row.payment)?.native,
          disposition: row.disposition,
        };
      });
    }
    function apply(op, payload, command, earlier) {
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
      if (Object.hasOwn(payload, "batch")) {
        if (
          !previous ||
          previous.lines !== digest(lines) ||
          !["pick", "pack", "ship"].includes(op)
        )
          return false;
        return advance(db, company, payload, op, command, previous.stage);
      }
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
      const round = payload.returnRound ?? 1;
      const previousCases = earlier.slice(0, round - 1);
      if (
        !Number.isSafeInteger(round) ||
        round < 1 ||
        previousCases.length !== round - 1 ||
        (round > 1 &&
          payload.previousCreditReference !==
            previousCases.at(-1)?.credit?.reference)
      )
        return false;
      if (
        round > 1 &&
        (!creditSequence(lines, payload.references.invoice, previousCases) ||
          previousCases.some(
            (x) =>
              !x.refund?.reference ||
              x.refund.document !== x.credit?.reference ||
              x.refund.totalCents !== x.credit.totalCents,
          ))
      )
        return false;
      const entry = earlier[round - 1];
      // Physical inspection is independent of credit and refund recording. It is
      // the only action that can release a returned unit to sellable stock.
      if (op === "inspect") {
        const held = entry?.return;
        if (
          !held ||
          payload.references.return?.reference !== held.reference ||
          entry.disposition !== "quarantine" ||
          previous?.lines !== digest(lines) ||
          !["released", "held"].includes(payload.disposition) ||
          payload.references.return?.lineId !== held.lineId ||
          payload.references.return.quantity !== held.quantity
        )
          return false;
        db.prepare(
          "UPDATE holds SET disposition=? WHERE company=? AND order_id=? AND round=?",
        ).run(payload.disposition, company, orderId, round);
        if (payload.disposition === "released")
          db.prepare(
            "UPDATE stock SET units=units+? WHERE company=? AND sku=?",
          ).run(held.quantity, company, held.lineId);
        return {
          disposition: payload.disposition,
          lineId: held.lineId,
          quantity: held.quantity,
        };
      }
      const required = {
        cancel: "reserve",
        pick: "reserve",
        pack: "pick",
        ship: "pack",
        invoice: "ship",
        receipt: "invoice",
        return: round > 1 ? "refund" : "receipt",
        credit: "return",
        refund: "credit",
      };
      if (
        !previous ||
        required[op] !== previous.stage ||
        previous.lines !== digest(lines)
      )
        return false;
      if (
        op === "invoice" &&
        !advance(db, company, payload, op, command, previous.stage)
      )
        return false;
      if (op === "cancel")
        for (const [sku, total] of units)
          db.prepare(
            "UPDATE stock SET units=units+? WHERE company=? AND sku=?",
          ).run(total, company, sku);
      if (op === "return") {
        const { lineId, quantity } = payload;
        const returned = previousCases
          .filter((x) => x.return.lineId === lineId)
          .reduce((n, x) => n + x.return.quantity, 0);
        if (
          earlier.length !== round - 1 ||
          !units.has(lineId) ||
          !Number.isSafeInteger(quantity) ||
          quantity < 1 ||
          quantity > units.get(lineId) - returned
        )
          return false;
        db.prepare(
          "INSERT INTO holds VALUES (?,?,?,?,?,'quarantine',?,NULL,NULL)",
        ).run(company, orderId, round, lineId, quantity, command);
      }
      if (op === "credit" || op === "refund") {
        if (
          earlier.length !== round ||
          !entry ||
          payload.references.return?.reference !== entry.return.reference ||
          payload.references.return?.lineId !== entry.return.lineId ||
          payload.references.return?.quantity !== entry.return.quantity
        )
          return false;
        if (op === "credit") {
          if (entry.credit) return false;
          db.prepare(
            "UPDATE holds SET credited=? WHERE company=? AND order_id=? AND round=?",
          ).run(command, company, orderId, round);
        } else {
          if (
            entry.refund ||
            !entry.credit ||
            entry.credit.reference !== payload.references.credit?.reference ||
            entry.credit.totalCents !== payload.references.credit?.totalCents
          )
            return false;
          db.prepare(
            "UPDATE holds SET refunded=? WHERE company=? AND order_id=? AND round=?",
          ).run(command, company, orderId, round);
        }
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
      returnSeries: RETURN_SERIES,
      rateContract: RATE_CONTRACT,
      shipmentContract: SHIPMENT_CONTRACT,
      dispatchContract: DISPATCH_CONTRACT,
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
          const earlier = ["return", "credit", "refund", "inspect"].includes(
            operation,
          )
            ? history(payload.orderId)
            : [];
          const accepted = apply(operation, payload, commandId, earlier);
          let reference = "SIM-" + operation.toUpperCase() + "-" + commandId;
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
                  earlier.slice(0, -1),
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
          let document;
          if (accepted && payload.invoiceSource && (invoice || credit)) {
            document = simulatedDocument(db, {
              company,
              payload,
              operation,
              commandId,
              documentClock,
              amount: (invoice ?? credit).totalCents,
            });
            reference = document.reference;
          }
          const result = {
            company,
            commandId,
            status: accepted ? "completed" : "rejected",
            references: accepted ? [reference] : [],
            native: {
              reference,
              ...credit,
              ...document,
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
