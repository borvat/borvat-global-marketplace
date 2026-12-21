/** Receipt and invoice-source exercise on the two fresh local ERPNext sites.
 * Order, stock, accounting and command receipts are read back independently.
 * Dates of sale/collection, carrier messages, provider and transfer facts are
 * synthetic. No scheduler, payout call or seller balance is installed. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import { reviewRate } from "../../packages/commerce-server/delivery-review.mjs";
import {
  testCapture,
  refundCredit,
} from "../../packages/commerce-server/refunds.mjs";
import { nativeTestDocuments } from "../../packages/commerce-server/test-native-documents.mjs";
import { installInvoiceRoutes } from "../../packages/commerce-server/test-invoicing.mjs";
import {
  reviewInvoiceWeeks,
  invoicePreviewCsv,
} from "../../packages/markets/invoice-usage.mjs";
import { simulateParcel } from "../../packages/commerce-server/test-shipments.mjs";
import { localCourier } from "./lab/carrier.mjs";
import { sellerOverview } from "../../packages/commerce-server/seller-settlement.mjs";
import { demoProduct } from "../../packages/markets/demo-product.mjs";
import { labReservation } from "./lab/lab-sale.mjs";
import { simulatedBank } from "./lab/bank.mjs";
import { submittedTotals } from "./native-basket.mjs";

const at = (date) =>
  Date.parse(date + (date.includes("T") ? "Z" : "T11:00:00Z"));
const cents = (n) => Math.round(n * 100);
const sku = "TEST-C1";

async function verifyBooks(receiver, order, quantity, route, creditCents) {
  const part = order.portions[0],
    refs = part.references;
  const erp = await receiver.inspect(refs.reserve.sales_order);
  const documents = part.testDocuments;
  assert.equal(erp.company, part.company);
  assert.equal(documents.route, route);
  const count = creditCents ? 2 : 1;
  for (const rows of [
    erp.deliveries,
    erp.invoices,
    erp.goods_lines,
    erp.stock_ledger,
    erp.payments,
  ])
    assert.equal(rows.length, count);
  const invoice = erp.invoices.find((item) => !item.is_return);
  assert.equal(invoice.name, refs.invoice.reference);
  assert.equal(documents.invoice.id, invoice.name);
  assert.equal(cents(invoice.grand_total), quantity * 2000);
  assert.equal(documents.invoice.totalCents, quantity * 2000);
  assert.ok(erp.invoices.every((row) => cents(row.outstanding_amount) === 0));
  const entry = erp.payments.find((p) => p.payment_type === "Receive");
  assert.equal(entry.name, refs.receipt.payment_entry);
  assert.equal(cents(entry.paid_amount), quantity * 2000);
  const stock = erp.stock_ledger.find((row) => row.actual_qty < 0);
  assert.equal(stock.item_code, sku);
  assert.equal(stock.actual_qty, -quantity);
  assert.equal(stock.voucher_no, refs.ship.delivery_note);
  if (creditCents) {
    const credit = erp.invoices.find((item) => item.is_return);
    const returned = erp.stock_ledger.find((row) => row.actual_qty > 0);
    const paid = erp.payments.find((p) => p.payment_type === "Pay");
    assert.equal(credit.return_against, invoice.name);
    assert.deepEqual(documents.credits, [
      { id: credit.name, totalCents: creditCents },
    ]);
    assert.equal(credit.name, refs.credit.reference);
    assert.equal(cents(credit.grand_total), -creditCents);
    assert.equal(cents(paid.paid_amount), creditCents);
    assert.equal(paid.name, refs.refund.payment_entry);
    assert.equal(returned.item_code, sku);
    assert.equal(returned.actual_qty, 1);
    assert.notEqual(returned.warehouse, stock.warehouse);
    assert.match(returned.warehouse, /quarantine/i);
    assert.deepEqual(refs.credit.testIssuer, refs.invoice.testIssuer);
  }
  const names = [...erp.deliveries, ...erp.invoices, ...erp.payments].map(
    (x) => x.name,
  );
  return {
    order: order.id,
    company: part.company,
    issuer: route,
    salesOrder: refs.reserve.sales_order,
    invoice: invoice.name,
    amountCents: quantity * 2000,
    quantity,
    creditCents,
    ...(creditCents && { credit: refs.credit.reference, quarantineUnits: 1 }),
    payments: erp.payments.map((p) => p.name).sort(),
    balancedVouchers: submittedTotals(erp.general_ledger, names),
  };
}

export async function nativeMerchantChecks({ receivers, report, save }) {
  const evidence = (report.merchantReceipts = {
    status: "RUNNING",
    scope:
      "Direct local marketplace service and two new ERPNext test sites. Simulated carrier, fees, provider and transfers. No tax certification or bank payment.",
  });
  const stage = (name) => {
    evidence.stage = name;
    save();
  };
  const dir = mkdtempSync(join(tmpdir(), "borvat-test-handover-"));
  writeFileSync(join(dir, ".borvat-synthetic-only"), "");
  let store,
    bank,
    clock = at("2026-11-18");
  const a = "merchant-a",
    b = "merchant-b";
  const shops = [
    { id: a, company: "TEST-A", name: "Test A" },
    { id: b, company: "TEST-B", name: "Test B" },
  ];
  const verifiedReceivers = nativeTestDocuments(receivers);
  const open = () => {
    store = new CommerceStore({
      path: join(dir, "shop.sqlite"),
      now: () => clock,
      receivers: verifiedReceivers,
      checkoutPolicy: "separate",
      testMailbox: { capture: "local-only", label: (v) => v },
      testFees: new Map(
        shops.map((s) => [
          s.id,
          {
            version: "LAB-NATIVE-01",
            company: s.company,
            itemsBps: s.id === a ? 0 : 1000,
          },
        ]),
      ),
    });
    bank = simulatedBank(dir);
    store.testInvoicing = installInvoiceRoutes(store);
  };
  function close() {
    store?.close();
    bank?.close();
    store = null;
    bank = null;
  }
  const transfers = [];
  const now = (day) => {
    const stamp = at(day);
    assert.ok(stamp >= clock);
    clock = stamp;
  };
  const observe = (shop, day, amount) =>
    transfers.push({
      seller: shop.id,
      company: shop.company,
      currency: "EUR",
      amountCents: amount,
      at: at(day),
      reference: "TEST-OBSERVED-" + shop.id + "-" + day,
    });
  const staff = {};
  const freshLogin = () => {
    for (const id of ["admin", a, b]) staff[id] = store.createSession(id).token;
  };
  const summary = (seller) =>
    sellerOverview(store, staff[seller], { transfers }).summary;
  const read = (sale) => store.order(staff[sale.sellerId], sale.id);
  const act = async (sale, op, body = {}) => {
    const command = async () =>
      store.executePortion(
        staff[sale.sellerId],
        sale.id,
        sale.sellerId,
        op,
        body,
        op,
        1,
      );
    const result = await command();
    assert.equal(result.command.state, "completed");
    assert.equal(result.command.dispatches, 1);
    if (["invoice", "credit", "refund"].includes(op)) {
      const replay = await command();
      assert.equal(replay.command.id, result.command.id);
      assert.equal(replay.command.dispatches, 1);
      assert.deepEqual(
        replay.order.portions[0].references,
        result.order.portions[0].references,
      );
    }
  };
  const buy = async (sellerId, quantity, key) => {
    const guest = store.createSession().token;
    const offerId = "sample-" + sellerId;
    stage(key + " · reserve");
    const { id } = await labReservation(store, guest, {
      country: "NL",
      offerId,
      quantity,
      total: quantity * 2000,
      key,
    });
    const sale = { sellerId, guest, id, offerId };
    await testCapture(store, staff.admin, id, bank.provider);
    for (const op of ["pick", "pack", "ship", "invoice", "receipt"]) {
      stage(key + " · " + op);
      await act(sale, op);
    }
    const row = summary(sellerId).deliveries.find((p) => p.order === id);
    assert.equal(row.state, "matched");
    assert.equal(row.due, null);
    assert.equal(row.receivedAt, null);
    return sale;
  };
  let courier;
  const scan = (sale, stage, handed) => {
    const { shipment } = read(sale).portions[0];
    const params = {
      sellerId: sale.sellerId,
      parcel: shipment.id,
      stage,
      version: shipment.version,
    };
    if (stage === "pickup" || stage === "delivered") {
      courier ??= localCourier(store);
      const kind =
        stage === "pickup"
          ? "ready"
          : shipment.stage === "pickup"
            ? "collection"
            : "home";
      const delivery = courier.send(
        sale.sellerId,
        shipment.id,
        kind,
        handed ? at(handed) : clock,
      );
      assert.equal(delivery.state, "applied");
    } else simulateParcel(store, staff.admin, sale.id, params);
  };
  try {
    stage("fresh stores");
    open();
    store.bootstrap({
      products: [demoProduct("native-product")],
      sellers: shops,
      users: [
        { id: "admin", role: "admin" },
        ...shops.map(({ id }) => ({ id, role: "seller", seller: id })),
      ].map((u) => ({
        ...u,
        email: u.id + "@example.test",
        password: randomUUID(),
      })),
      offers: shops.map(({ id }) => ({
        id: "sample-" + id,
        product: "native-product",
        sku,
        seller: id,
        price: 2000,
        pack: 1,
        info: { title: "Native C1", variant: "One item" },
      })),
    });
    freshLogin();
    const available = async (company) =>
      (await receivers[company].availability())[sku];
    const startA = await available("TEST-A"),
      startB = await available("TEST-B");
    assert.ok(startA >= 6 && startB >= 2);
    for (const { id: sellerId } of shops) {
      store.approve(staff.admin, sellerId, "approved");
      const rate = { sellerId, country: "NL", profileId: "included" };
      reviewRate(store, staff[sellerId], {
        ...rate,
        action: "propose",
        version: 0,
      });
      reviewRate(store, staff.admin, {
        ...rate,
        action: "approve",
        version: 1,
      });
    }
    store.testInvoicing.configure(staff[a], {
      seller: a,
      version: 0,
      route: "delegated",
      acknowledged: true,
    });
    const old = await buy(a, 1, "older");
    now("2026-11-21");
    for (const s of ["collected", "transit", "out", "delivered"]) scan(old, s);
    now("2026-11-23");
    const sun = await buy(a, 5, "sunday");
    const point = await buy(b, 2, "pickup");
    now("2026-12-02");
    observe(shops[0], "2026-12-02", 2000);
    stage("before collection");
    now("2026-12-06T22:59:00");
    for (const s of ["collected", "transit", "out"])
      for (const sale of [sun, point]) scan(sale, s);
    scan(point, "pickup");
    assert.equal(summary(a).accruedCents, 2000);
    assert.equal(summary(b).accruedCents, 0);
    assert.equal(summary(b).deliveries[0].due, null);
    assert.equal(summary(b).awaitingCents, 3600);
    stage("late Sunday and Monday evidence");
    now("2026-12-06T23:01:00");
    scan(sun, "delivered", "2026-12-06T22:59:30");
    scan(point, "delivered");
    const row = summary(a).deliveries.find((d) => d.order === sun.id),
      second = summary(b).deliveries[0];
    assert.equal(row.due, "2026-12-16");
    assert.equal(second.due, "2026-12-23");
    assert.equal(row.reportedAt, second.receivedAt);
    assert.equal(row.reportedAt - row.receivedAt, 90000);
    assert.equal(row.method, "home");
    assert.equal(second.method, "collection");
    evidence.handover = {
      source: "Signed local test reports, scoped to each synthetic shop",
      zone: "Europe/Amsterdam",
      reportedAt: new Date(row.reportedAt).toISOString(),
      sunday: {
        order: sun.id,
        at: new Date(row.receivedAt).toISOString(),
        due: row.due,
      },
      monday: {
        order: point.id,
        at: new Date(second.receivedAt).toISOString(),
        due: second.due,
      },
    };
    now("2026-12-10");
    assert.equal(summary(a).upcomingCents, 10000);
    assert.equal(summary(b).laterCents, 3600);
    assert.equal(summary(b).upcomingCents, 0);
    stage("independent holds and changed invoice preference");
    store.testInvoicing.configure(staff[a], {
      seller: a,
      version: 1,
      route: "seller",
      acknowledged: true,
    });
    for (const sale of [old, point])
      store.requestReturn(sale.guest, sale.id, sale.offerId, 1);
    assert.equal(summary(a).upcomingCents, 8000);
    assert.equal(summary(a).heldCents, 2000);
    assert.equal(summary(b).laterCents, 1600);
    assert.equal(summary(b).heldCents, 2000);
    now("2026-12-11");
    store.seeReturn(staff[a], old.id, a);
    for (const action of ["return", "credit", "provider", "refund"]) {
      stage("old order · " + action);
      if (action === "provider")
        await refundCredit(
          store,
          staff.admin,
          old.id,
          { sellerId: a },
          bank.provider,
        );
      else
        await act(
          old,
          action,
          action === "return" ? { lineId: sku, quantity: 1 } : {},
        );
      assert.equal(summary(a).upcomingCents, 8000);
      assert.equal(summary(a).heldCents, action === "refund" ? 0 : 2000);
    }
    assert.equal(summary(a).creditedCents, 2000);
    stage("reopen and reconcile");
    const prior = summary(a);
    close();
    open();
    freshLogin();
    assert.deepEqual(summary(a), prior);
    const register = store.testInvoicing.list(staff[a]);
    assert.equal(register.route, "seller");
    assert.equal(register.orders.length, 2);
    assert.ok(register.orders.every((r) => r.route === "delegated"));
    assert.deepEqual(
      store.testInvoicing.list(staff[b]).orders.map((r) => r.route),
      ["seller"],
    );
    evidence.documents = [
      await verifyBooks(receivers["TEST-A"], read(old), 1, "delegated", 2000),
      await verifyBooks(receivers["TEST-A"], read(sun), 5, "delegated", 0),
      await verifyBooks(receivers["TEST-B"], read(point), 2, "seller", 0),
    ];
    assert.equal(await available("TEST-A"), startA - 6);
    assert.equal(await available("TEST-B"), startB - 2);
    now("2026-12-16");
    observe(shops[0], "2026-12-16", 8000);
    now("2026-12-23");
    assert.equal(summary(b).upcomingCents, 1600);
    observe(shops[1], "2026-12-23", 1600);
    now("2026-12-30T10:59:59.999");
    assert.equal(summary(b).upcomingCents, 0);
    assert.equal(summary(b).heldCents, 2000);
    now("2026-12-30");
    const released = summary(b);
    assert.equal(released.upcomingCents, 2000);
    assert.equal(released.expiredCents, 2000);
    assert.equal(released.heldCents, 0);
    assert.equal(released.creditedCents, 0);
    assert.equal(released.feeCents, 400);
    assert.equal(summary(a).upcomingCents, 0);
    assert.equal(summary(a).shortfallCents, 0);
    observe(shops[1], "2026-12-30", 2000);
    assert.equal(summary(b).upcomingCents, 0);
    assert.equal(summary(b).shortfallCents, 0);
    evidence.transfers = transfers;
    evidence.settledIllustration = {
      delegated: {
        matchedCents: prior.accruedCents,
        olderPayoutCents: prior.paidCents,
        creditedCents: prior.creditedCents,
        remainingCents: prior.upcomingCents,
      },
      seller: {
        matchedCents: released.accruedCents,
        feeCents: released.feeCents,
        paidWhileHeldCents: released.paidCents,
        releasedCents: released.expiredCents,
      },
    };
    // The test ERP records UTC submission time on its own clock. Wait until
    // the end of the fixture calendar before comparing these observations to
    // a synthetic order timeline. Never move an invoice into the receipt week.
    clock = Math.max(clock, Date.now());
    freshLogin();
    const selfRegister = store.testInvoicing.list(staff[b]);
    const own = selfRegister.usage;
    const delegatedRegister = store.testInvoicing.list(staff[a]);
    const delegated = delegatedRegister.usage;
    assert.equal(own.state, "ready");
    const ownWeeks = reviewInvoiceWeeks(own, selfRegister.orders);
    assert.ok(
      ownWeeks &&
        ownWeeks.every(
          (w) => !w.originals.length && invoicePreviewCsv(w) === null,
        ),
    );
    assert.equal(
      own.weeks.reduce((n, w) => n + w.quantity, 0),
      0,
    );
    const scope = [old, sun].map((sale) => {
      const current = read(sale);
      const at = current.portions[0].references.invoice.testIssuedAt;
      assert.ok(Number.isSafeInteger(at) && at > 0);
      return { at, order: Date.parse(current.createdAt) };
    });
    const misaligned = scope.some((r) => r.at < r.order || r.at > clock);
    assert.equal(delegated.state, misaligned ? "review" : "ready");
    const checked = reviewInvoiceWeeks(delegated, delegatedRegister.orders);
    if (misaligned) assert.equal(checked, null);
    if (!misaligned) {
      const verified = checked.flatMap((w) => w.originals);
      assert.equal(verified.length, 2);
      assert.deepEqual(
        new Set(verified.map((x) => x.order)),
        new Set([old.id, sun.id]),
      );
      for (const row of checked.filter((w) => w.quantity)) {
        const csv = invoicePreviewCsv(row);
        assert.ok(csv);
        assert.equal(csv.trim().split("\r\n").length, row.quantity + 1);
        assert.doesNotMatch(
          csv,
          /BVT-TEST-|email|buyer|address|@|CREDIT|demo-b/iu,
        );
      }
      assert.equal(
        delegated.weeks.reduce((n, w) => n + w.quantity, 0),
        2,
      );
      assert.equal(
        delegated.weeks.reduce((n, w) => n + w.feeCents, 0),
        0,
      );
    }
    evidence.invoiceService = {
      scope:
        "Submission times observed on the two synthetic ERPNext sites. Preview only.",
      issuerTimes: scope.map((r) => r.at),
      reconciledReferences:
        checked?.reduce((count, w) => count + w.originals.length, 0) ?? null,
      delegated,
      own,
    };
    evidence.status = "PASS";
    stage("complete");
  } catch (error) {
    evidence.status = "FAIL";
    evidence.code = error?.code ?? error?.name ?? "Error";
    const line = error.stack
      ?.split("\n")
      .find((x) => x.includes("native-merchant.mjs:"));
    evidence.line =
      Number(line?.match(/native-merchant\.mjs:(\d+)/)?.[1]) || null;
    save();
    throw error;
  } finally {
    close();
    rmSync(dir, { recursive: true, force: true });
  }
}
