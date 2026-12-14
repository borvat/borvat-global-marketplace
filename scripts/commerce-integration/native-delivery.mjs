/** Read each native test invoice back from its own company. No live PSP or shipping. */
import assert from "node:assert/strict";
import { RATE_CONTRACT } from "../../packages/markets/delivery-rates.mjs";
import { validWindow } from "../../packages/markets/delivery-calendar.mjs";
const cents = (v) => Math.round(v * 100);

const scenarios = [
  // country, code, phone, method, units, gross, credit, explicit service line amounts
  ["BE", "1000", "0470123456", "standaard", 1, 2495, 2495, [-495, 495]],
  ["DE", "10115", "03012345678", "express", 1, 2795, 2495, [-495, 300, 495]],
  ["FR", "75001", "0612345678", "standaard", 2, 4495, 2000, [495]],
  ["NL", "1234 AB", "0612345678", "express", 3, 6795, 2000, [795]],
  // Independent expected totals. The operator rolls the tariff back after
  // ordering so that invoicing and credit must use the frozen service split.
  [
    "BE",
    "1000",
    "0470123456",
    "standaard",
    1,
    2295,
    2295,
    [-295, 295],
    "light",
    295,
  ],
  [
    "DE",
    "10115",
    "03012345678",
    "express",
    1,
    2995,
    2645,
    [-645, 350, 645],
    "regional",
    645,
  ],
  ["FR", "75001", "0612345678", "express", 1, 2495, 2000, [495], "included", 0],
];
export async function nativeDeliveryChecks({
  ok,
  admin,
  seller,
  checkout,
  receiver,
  cases,
  save,
}) {
  assert.equal(receiver.shippingContract, "single-seller-test-v1");
  const visit = async (path, body, session) =>
    (await ok("/api/commerce/" + path, body, session)).value;
  assert.equal(receiver.rateContract, RATE_CONTRACT);
  const replaceRate = async (country, profileId, version) => {
    const step = { sellerId: "seller-a", country, profileId, version };
    const proposed = await visit(
      "delivery-rates",
      { ...step, action: "propose" },
      seller,
    );
    assert.equal(proposed.pending, profileId);
    const approved = await visit(
      "delivery-rates",
      { ...step, version: version + 1, action: "approve" },
      admin,
    );
    assert.deepEqual(approved.active, { id: profileId, revision: version + 2 });
  };
  for (const [
    country,
    postalCode,
    phone,
    shippingMethod,
    quantity,
    total,
    credit,
    services,
    profileId,
    standardAmount = 495,
  ] of scenarios) {
    const key = country + (profileId ? "-" + profileId : "");
    const current = {
      name: "native-delivery-" + key + "-" + shippingMethod,
      status: "RUNNING",
    };
    cases.push(current);
    const stage = (name) => {
      current.stage = name;
      save();
    };
    try {
      if (profileId) {
        stage("publish rate");
        await replaceRate(country, profileId, 0);
      }
      stage("quote");
      const guest = (await ok("/api/commerce/session", {})).cookie;
      const quote = await visit(
        "quote",
        { lines: [{ offerId: "native-a", quantity }], country, shippingMethod },
        guest,
      );
      assert.equal(quote.totalCents, total);
      assert.equal(quote.checkoutPolicy, "separate");
      assert.equal(quote.shippingCents, total - quantity * 2000);
      assert.equal(quote.country, country);
      assert.ok(
        validWindow(
          quote.deliveryWindow,
          country,
          shippingMethod,
          quote.deliveryRate,
        ),
      );
      assert.deepEqual(
        quote.deliveryRate,
        profileId ? { id: profileId, revision: 2 } : undefined,
      );
      const order = await visit(
        "orders",
        {
          quoteId: quote.id,
          checkout: { ...checkout, phone, postalCode, country },
          idempotencyKey: "native-delivery-" + key,
        },
        guest,
      );
      current.order = order.id;
      assert.deepEqual(order.deliveryWindow, quote.deliveryWindow);
      if (profileId) {
        stage("restore base");
        await replaceRate(country, "base", 2);
        current.rate = quote.deliveryRate;
        current.replacement = { id: "base", revision: 4 };
      }
      const path = "orders/" + order.id + "/";
      assert.equal(order.portions[0].state, "reserved");
      assert.equal(order.portions[0].invoiceBlocked, false);
      await visit(
        path + "payment-simulator",
        {
          eventId: "delivery-payment-" + key,
          reference: "SIM-DELIVERY-" + key,
          status: "succeeded",
        },
        admin,
      );
      let refs;
      for (const action of [
        "pick",
        "pack",
        "ship",
        "invoice",
        "receipt",
        "return",
        "credit",
        "refund",
      ]) {
        stage(action);
        const payload =
          action === "return" ? { quantity: 1, lineId: "TEST-C1" } : {};
        const command = () =>
          visit(
            path + "action",
            { sellerId: "seller-a", action, payload },
            admin,
          );
        const result = await command();
        assert.equal(result.command.state, "completed");
        refs = result.order.portions[0].references;
        assert.ok(refs[action]);
        if (action === "invoice" && profileId)
          assert.deepEqual(refs.invoice.shippingBasis, {
            rate: quote.deliveryRate,
            method: shippingMethod,
          });
        if (["invoice", "return", "credit", "refund"].includes(action)) {
          const replay = await command();
          assert.equal(replay.command.dispatches, 1);
          assert.deepEqual(
            replay.order.portions[0].references[action],
            refs[action],
          );
        }
      }
      stage("independent ERPNext read");
      const erp = await receiver.inspect(refs.reserve.sales_order);
      assert.equal(erp.company, "TEST-A");
      const invoice = erp.invoices.find((x) => !x.is_return);
      const note = erp.invoices.find((x) => x.is_return);
      assert.equal(erp.invoices.length, 2);
      assert.equal(invoice.name, refs.invoice.invoice);
      assert.equal(note.name, refs.credit.credit_note);
      assert.equal(note.return_against, invoice.name);
      assert.equal(cents(invoice.grand_total), total);
      assert.equal(cents(note.grand_total), -credit);
      assert.ok(erp.invoices.every((x) => cents(x.outstanding_amount) === 0));
      assert.equal(erp.payments.length, 2);
      assert.equal(
        cents(
          erp.payments.find((x) => x.payment_type === "Receive").paid_amount,
        ),
        total,
      );
      assert.equal(
        cents(erp.payments.find((x) => x.payment_type === "Pay").paid_amount),
        credit,
      );
      assert.deepEqual(
        erp.service_lines.map((x) => cents(x.amount)).sort((a, b) => a - b),
        services,
      );
      for (const line of erp.service_lines) {
        assert.equal(
          line.item_code,
          Math.abs(cents(line.amount)) === standardAmount
            ? "BORVAT-TEST-STANDARD"
            : "BORVAT-TEST-EXPRESS",
        );
        assert.ok(!line.delivery_note);
        assert.equal(line.parent, line.amount > 0 ? invoice.name : note.name);
        assert.equal(line.qty, Math.sign(line.amount));
      }
      assert.equal(erp.stock_ledger.length, 2);
      assert.ok(erp.stock_ledger.every((x) => x.item_code === "TEST-C1"));
      assert.equal(
        erp.stock_ledger.reduce((sum, x) => sum + x.actual_qty, 0),
        1 - quantity,
      );
      const net = new Map();
      for (const row of erp.general_ledger)
        net.set(
          row.voucher_no,
          (net.get(row.voucher_no) ?? 0) + cents(row.debit) - cents(row.credit),
        );
      for (const doc of [invoice, note, ...erp.payments])
        assert.equal(net.get(doc.name), 0);
      assert.ok([...net.values()].every((value) => value === 0));
      Object.assign(current, {
        status: "PASS",
        stage: "complete",
        country,
        shippingMethod,
        quantity,
        totalCents: total,
        creditCents: credit,
        salesOrder: erp.sales_order,
        invoice: invoice.name,
        creditNote: note.name,
        payments: erp.payments.map((x) => x.name).sort(),
        serviceLines: erp.service_lines,
        netStock: 1 - quantity,
        balancedVouchers: net.size,
        provider: "simulator-no-provider",
      });
      save();
    } catch (error) {
      current.status = "FAIL";
      current.failedAt =
        error.stack?.match(/native-delivery[.]mjs:[0-9]+:[0-9]+/)?.[0] ??
        "unknown";
      save();
      throw error;
    }
  }
}
