/** Exercise missed confirmations at the test adapter boundary. The caller
 * supplies the real disposable native receiver or an explicitly labelled
 * service fixture. The simulated payment uses a separate SQLite file. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, realpathSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import { demoProduct } from "../../packages/markets/demo-product.mjs";
import { testCapture } from "../../packages/commerce-server/refunds.mjs";
import {
  commandReview,
  checkCommand,
} from "../../packages/commerce-server/command-review.mjs";
import { sellerReport } from "../../packages/commerce-server/seller-report.mjs";
import { simulatedBank } from "./lab/bank.mjs";

const sellerId = "recovery-shop",
  company = "TEST-B",
  sku = "TEST-C1";
const actions = ["invoice", "receipt"];
const burst = 12;
const amount = 2495;
const cents = (x) => Math.round(Number(x) * 100);
export async function exerciseExports(receiver, checkout, inspect) {
  assert.equal(receiver.durableIdempotency, true);
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "borvat-exports-")));
  writeFileSync(join(dir, ".borvat-synthetic-only"), "");
  let store,
    bank,
    condition = "offline",
    reopens = 0;
  const sent = { invoice: 0, receipt: 0 },
    trace = [],
    alerts = [];
  const transport = {
    ...receiver,
    async lookup(e) {
      if (actions.includes(e.operation) && condition === "offline")
        throw Error("Test accounting link unavailable");
      return receiver.lookup(e);
    },
    async execute(e) {
      if (!actions.includes(e.operation)) return receiver.execute(e);
      sent[e.operation]++;
      if (condition !== "drop") throw Error("Unexpected accounting dispatch");
      const reply = await receiver.execute(e);
      assert.equal(reply.status, "completed");
      // This fault is strictly after the remote commit. Keep no copy of its
      // body in the shop. The only recovery path is the receiver's lookup.
      throw Error("Test acknowledgement lost");
    },
  };
  const open = () => {
    store = new CommerceStore({
      path: join(dir, "orders.sqlite"),
      checkoutPolicy: "separate",
      receivers: { [company]: transport },
      testFees: new Map([
        [sellerId, { company, version: "LAB-EXPORT-V1", itemsBps: 1000 }],
      ]),
    });
    bank = simulatedBank(dir);
  };
  const close = () => {
    store?.close();
    bank?.close();
  };
  const reopen = () => {
    close();
    open();
    reopens++;
  };
  try {
    open();
    const users = [
      { id: "admin", role: "admin" },
      { id: "shop", role: "seller", seller: sellerId },
    ].map((u) => ({
      ...u,
      email: u.id + "@example.test",
      password: randomUUID(),
    }));
    store.bootstrap({
      products: [demoProduct("native-product")],
      sellers: [{ id: sellerId, company, name: "Test shop B" }],
      users,
      offers: [
        {
          id: "recovery-offer",
          product: "native-product",
          sku,
          seller: sellerId,
          price: 2000,
          pack: 1,
          info: { title: "Native test C1", variant: "One unit" },
        },
      ],
    });
    const admin = store.createSession("admin").token,
      seller = store.createSession("shop").token,
      buyer = store.createSession().token;
    store.approve(admin, sellerId, "approved");
    const availability = async () => (await receiver.availability())[sku];
    const before = await availability();
    const quote = await store.quote(buyer, {
      country: "NL",
      lines: [{ offerId: "recovery-offer", quantity: 1 }],
    });
    assert.equal(quote.totalCents, amount);
    const { id } = store.place(buyer, {
      quoteId: quote.id,
      checkout,
      idempotencyKey: "exports-test-order",
    });
    await store.reserveOrder(buyer, id);
    const paid = await testCapture(store, admin, id, bank.provider);
    const charge = paid.payment.reference;
    assert.equal(paid.payment.status, "succeeded");
    const action = (op) => store.executePortion(seller, id, sellerId, op);
    const part = () => store.order(seller, id).portions[0];
    for (const op of ["pick", "pack", "ship"])
      assert.equal((await action(op)).command.state, "completed");
    const after = before - 1;
    const iso = (days) =>
      new Date(Date.parse(paid.createdAt) + days * 86400000)
        .toISOString()
        .slice(0, 10);
    const report = () =>
      sellerReport(
        store,
        seller,
        "https://example.test/?from=" + iso(-1) + "&through=" + iso(1),
      );
    const pending = () => commandReview(store, admin, 1, bank.provider).entries;
    const check = async (at, state, invoices, receipts) => {
      const observed = await bank.provider.fetchStatus(charge);
      assert.equal(observed.status, "succeeded");
      assert.equal(observed.amountCents, amount);
      assert.equal(observed.currency, "EUR");
      assert.equal(await availability(), after);
      assert.equal(store.order(buyer, id).payment.status, "succeeded");
      const statement = report();
      assert.equal(statement.rows.length, 1);
      assert.equal(statement.rows[0].state, state);
      const complete = state === "matched";
      assert.equal(statement.counts.matched, complete ? 1 : 0);
      assert.equal(statement.counts.pending, complete ? 0 : 1);
      assert.equal(statement.totals.invoiceCents, complete ? amount : 0);
      assert.equal(statement.totals.netFeeCents, complete ? 200 : 0);
      assert.equal(statement.totals.residualCents, complete ? 2295 : 0);
      const refs = part().references;
      await inspect({ at, refs, invoices, receipts, company, amount });
      trace.push({
        at,
        state,
        invoices,
        receipts,
        recognizedCents: statement.totals.invoiceCents,
      });
    };
    const alert = (op, state, attempts) => {
      const page = pending();
      assert.equal(page.length, 1);
      const entry = page[0];
      assert.equal(entry.operation, op);
      assert.equal(entry.order, id);
      assert.equal(entry.state, state);
      assert.equal(entry.attempts, attempts);
      assert.equal(entry.canCheck, attempts === 1);
      const row = store.journal.row(entry.id);
      assert.equal(row.company, company);
      assert.equal(row.dispatches, attempts);
      assert.equal(row.state, "unknown");
      alerts.push({ operation: op, state, attempts, command: entry.id });
      return { id: entry.id, revision: entry.revision };
    };
    await check("payment-seen", "invoice", 0, 0);
    for (const op of actions) {
      const invoice = op === "invoice";
      const beforeInvoice = invoice ? 0 : 1,
        receiptCount = invoice ? 0 : 1;
      const again = async (expected) => {
        const replay = await Promise.all(
          Array.from({ length: burst }, () => action(op)),
        );
        const ids = new Set(replay.map((x) => x.command.id));
        assert.equal(ids.size, 1);
        // The first caller owns the lease. All concurrent followers see
        // dispatching until that owner returns. Verify the final durable state
        // separately after the whole burst, and again after reopening.
        assert.deepEqual(
          replay.map((x) => x.command.state),
          [
            expected,
            ...Array(burst - 1).fill(
              expected === "unknown" ? "dispatching" : "completed",
            ),
          ],
        );
        assert.equal(store.journal.row(replay[0].command.id).state, expected);
        return [...ids][0];
      };
      // Before any new dispatch there is no reliable answer, so the saved
      // command stays pending with no consumed attempts.
      condition = "offline";
      const key = await again("unknown");
      assert.equal(sent[op], 0);
      reopen();
      const held = alert(op, "not_sent", 0);
      assert.equal(held.id, key);
      await assert.rejects(
        checkCommand(store, admin, held, bank.provider),
        /COMMAND_REVIEW_CHANGED/,
      );
      await check(op + "-offline", op, beforeInvoice, 0);
      condition = "drop";
      assert.equal(await again("unknown"), key);
      assert.equal(sent[op], 1);
      assert.ok(!part().references[op]);
      reopen();
      const unconfirmed = alert(op, "unknown", 1);
      assert.equal(unconfirmed.id, key);
      await check(op + "-committed-no-reply", op, 1, receiptCount);
      condition = "online";
      const recovery = await checkCommand(
        store,
        admin,
        unconfirmed,
        bank.provider,
      );
      assert.equal(recovery.outcome, "applied");
      assert.equal(pending().length, 0);
      await assert.rejects(
        checkCommand(store, admin, unconfirmed, bank.provider),
        /COMMAND_REVIEW_CHANGED/,
      );
      assert.equal(await again("completed"), key);
      assert.equal(sent[op], 1);
      assert.equal(store.journal.row(key).dispatches, 1);
      assert.equal(
        store.db
          .prepare("SELECT COUNT(*) n FROM audit WHERE action=? AND resource=?")
          .get(op, id).n,
        1,
      );
      await check(
        op + "-verified",
        invoice ? "receipt" : "matched",
        1,
        receiptCount,
      );
    }
    reopen();
    await check("reopened", "matched", 1, 1);
    assert.equal(pending().length, 0);
    const refs = part().references;
    return {
      order: id,
      company,
      amountCents: amount,
      simulatedProvider: true,
      sale: refs.reserve.sales_order ?? refs.reserve.reference,
      delivery: refs.ship.delivery_note ?? refs.ship.reference,
      invoice: refs.invoice.reference,
      receipt: refs.receipt.payment_entry ?? refs.receipt.reference,
      reopens,
      requestsPerPhase: burst,
      sent,
      alerts,
      trace,
      inventory: { before, after },
      totals: report().totals,
    };
  } finally {
    close();
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function nativeExports(receiver, checkout) {
  const { submittedTotals } = await import("./native-basket.mjs");
  const references = {};
  let vouchers = 0;
  const confirm = (k, v) => {
    assert.ok(typeof v === "string" && v);
    references[k] ??= v;
    assert.equal(references[k], v);
  };
  const result = await exerciseExports(
    receiver,
    checkout,
    async ({ refs, invoices, receipts, company, amount }) => {
      const report = await receiver.inspect(refs.reserve.sales_order);
      assert.equal(report.company, company);
      assert.equal(report.sales_order, refs.reserve.sales_order);
      assert.equal(report.deliveries.length, 1);
      assert.equal(report.invoices.length, invoices);
      assert.equal(report.payments.length, receipts);
      const names = [refs.ship.delivery_note];
      assert.equal(report.deliveries[0].name, names[0]);
      if (invoices) {
        const inv = report.invoices[0];
        confirm("invoice", inv.name);
        assert.equal(cents(inv.grand_total), amount);
        assert.equal(cents(inv.outstanding_amount), receipts ? 0 : amount);
        assert.equal(report.goods_lines.length, 1);
        assert.equal(report.goods_lines[0].item_code, sku);
        assert.equal(cents(report.goods_lines[0].amount), 2000);
        assert.equal(report.goods_lines[0].delivery_note, names[0]);
        assert.equal(report.service_lines.length, 1);
        assert.equal(cents(report.service_lines[0].amount), 495);
        if (refs.invoice) assert.equal(refs.invoice.reference, inv.name);
        names.push(inv.name);
      }
      if (receipts) {
        const payment = report.payments[0];
        confirm("receipt", payment.name);
        assert.equal(cents(payment.paid_amount), amount);
        if (refs.receipt)
          assert.equal(refs.receipt.payment_entry, payment.name);
        names.push(payment.name);
      }
      vouchers = submittedTotals(report.general_ledger, names);
      assert.equal(vouchers, names.length);
    },
  );
  assert.equal(result.receipt, references.receipt);
  assert.equal(result.invoice, references.invoice);
  return {
    ...result,
    balancedVouchers: vouchers,
    scope:
      "Disposable native delivery, invoice, receipt and GL. Synthetic capture. Outage and lost invoice and receipt replies injected at the local adapter boundary.",
  };
}
