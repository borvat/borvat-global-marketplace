/** Two WMS shipments, one invoice. Physical returns can cross delivery notes.
 * Simulated payments and parcel scans. No external courier or PSP. */
import { submittedTotals } from "./native-basket.mjs";
import { DISPATCH_CONTRACT } from "../../packages/commerce-server/dispatch.mjs";
import assert from "node:assert/strict";

const cents = (n) => Math.round(n * 100);
const sorted = (list) => list.slice().sort();
const bySku = (lines) => lines.map((x) => [x.item_code, x.actual_qty]).sort();
export async function nativeParcelChecks({
  ok,
  call,
  admin,
  seller,
  checkout,
  receiver,
  cases,
  save,
  restart,
}) {
  const check = {
    name: "native-two-parcels-BE-consolidated-invoice-cross-delivery-returns",
    status: "RUNNING",
  };
  cases.push(check);
  const stage = (stage) => {
    check.stage = stage;
    save();
  };
  const prefix = "/api/commerce/";
  const visit = async (p, data, user) =>
    (await ok(prefix + p, data, user)).value;
  const sellerId = "seller-b",
    country = "BE";
  const first = "TEST-C1",
    second = "TEST-C2";
  try {
    stage("bind approved regional order");
    assert.equal(receiver.dispatchContract, DISPATCH_CONTRACT);
    const before = await receiver.availability();
    assert.ok(before[first] >= 4 && before[second] >= 2);
    const terms = { sellerId, country, profileId: "large" };
    await visit(
      "delivery-rates",
      { ...terms, version: 0, action: "propose" },
      seller,
    );
    const rate = await visit(
      "delivery-rates",
      { ...terms, version: 1, action: "approve" },
      admin,
    );
    assert.deepEqual(rate.active, { id: "large", revision: 2 });
    const buyer = (await ok(prefix + "session", {})).cookie;
    const quote = await visit(
      "quote",
      {
        country,
        shippingMethod: "standaard",
        lines: [
          { offerId: "native-b", quantity: 4 },
          { offerId: "native-b-second", quantity: 2 },
        ],
      },
      buyer,
    );
    assert.deepEqual(
      [quote.subtotalCents, quote.shippingCents, quote.totalCents],
      [12000, 1295, 13295],
    );
    const order = await visit(
      "orders",
      {
        quoteId: quote.id,
        idempotencyKey: "mixed-portions",
        checkout: {
          ...checkout,
          country,
          postalCode: "1000",
          phone: "0470123456",
          city: "Brussel",
        },
      },
      buyer,
    );
    const path = "orders/" + order.id;
    const sales = order.portions[0].references.reserve.sales_order;
    const inspect = () => receiver.inspect(sales);
    const part = async (user = buyer) =>
      (await visit(path, undefined, user)).portions[0];
    const stock = async () => {
      const now = await receiver.availability();
      assert.equal(now[first], before[first] - 4);
      assert.equal(now[second], before[second] - 2);
    };
    const reservations = async (shipped) => {
      const erp = await inspect();
      for (const [sku, n] of [
        [first, 4],
        [second, 2],
      ]) {
        const rows = erp.reservation_lines.filter((x) => x.item_code === sku);
        assert.ok(
          rows.length > 0 &&
            rows.every(
              (x) =>
                x.voucher_no === sales &&
                x.company === "TEST-B" &&
                x.docstatus === 1,
            ),
        );
        assert.equal(
          rows.reduce((a, b) => a + b.reserved_qty, 0),
          n,
        );
        assert.equal(
          rows.reduce((a, b) => a + (b.delivered_qty ?? 0), 0),
          (shipped * n) / 2,
        );
      }
      await stock();
      return erp;
    };
    check.order = order.id;
    check.salesOrder = sales;
    stage("paid original reservation");
    await reservations(0);
    await visit(
      path + "/payment-simulator",
      {
        status: "succeeded",
        eventId: "mixed-portions-paid",
        reference: "SIM-PAID-PORTIONS",
      },
      admin,
    );
    assert.equal((await part(seller)).parcelLimit, 2);
    const act = async (action, payload = {}, round) => {
      const parcel = payload.parcel;
      stage([action, parcel ?? round ?? ""].join(" ").trim());
      const issue = () =>
        visit(path + "/action", { sellerId, action, payload, round }, admin);
      const response = await issue();
      const { command, order } = response;
      if (command.state !== "completed") {
        check.commandState = command.state;
        if (command.result?.native?.phase)
          check.phase = command.result.native.phase;
      }
      assert.equal(command.state, "completed");
      assert.equal(command.dispatches, 1);
      const updated = order.portions[0];
      if (
        (action === "ship" && parcel === 1) ||
        action === "return" ||
        action === "invoice"
      )
        await restart();
      const replay = await issue();
      assert.equal(replay.command.id, command.id);
      assert.equal(replay.command.dispatches, 1);
      assert.deepEqual(replay.order.portions[0].references, updated.references);
      return updated;
    };
    const move = async (i, stage, version) => {
      const parcel = (await part()).shipments[i - 1].id;
      return visit(
        path + "/test-shipment",
        { sellerId, stage, version, parcel },
        admin,
      );
    };
    const sent = [];
    for (const parcel of [1, 2]) {
      const data = { parcel, parcels: 2 };
      for (const [step, next] of [
        ["pick", "pack"],
        ["pack", "ship"],
        ["ship", parcel === 1 ? "pick" : null],
      ]) {
        const portion = await act(step, data);
        assert.equal(portion.dispatch.step, next);
        const receipt = portion.references.dispatch.batches[parcel - 1][step];
        assert.equal(receipt.step, step);
        assert.deepEqual(
          receipt.batch.packs,
          order.lines.map((x) => x.quantity / 2),
        );
        const shipped = step === "ship" ? parcel : parcel - 1;
        stage("native reservation after " + step + " " + parcel);
        const erp = await reservations(shipped);
        assert.equal(erp.invoices.length, 0);
        assert.equal(erp.payments.length, 0);
        assert.equal(erp.deliveries.length, shipped);
        assert.equal(portion.shipments.length, shipped);
        if (step === "ship") {
          assert.deepEqual(
            bySku(
              erp.stock_ledger.filter(
                (x) => x.voucher_no === receipt.delivery_note,
              ),
            ),
            [
              [first, -2],
              [second, -1],
            ],
          );
          assert.equal(portion.shipments[parcel - 1].units, 3);
          sent.push(receipt.delivery_note);
        }
      }
      if (parcel === 1) {
        assert.equal((await part()).state, "partially_shipped");
        assert.equal(
          (
            await call(
              prefix + path + "/action",
              { sellerId, action: "invoice" },
              admin,
            )
          ).value.error,
          "INVALID_TRANSITION",
        );
        await move(1, "delay", 1);
      }
    }
    assert.equal(new Set(sent).size, 2);
    stage("separate simulated parcel timelines");
    for (const [i, step] of [
      "collected",
      "transit",
      "out",
      "attempted",
      "redelivery",
      "delivered",
    ].entries())
      await move(2, step, i + 1);
    assert.deepEqual(
      (await part()).shipments.map((x) => x.stage),
      ["delay", "delivered"],
    );
    const attention = () =>
      visit("orders?orderQueue=delivery", undefined, seller);
    assert.equal((await attention()).orderPage.total, 1);
    for (const [i, step] of ["resumed", "out", "delivered"].entries())
      await move(1, step, i + 2);
    assert.equal((await attention()).orderPage.total, 0);
    const events = (await part()).shipments.map((x) =>
      x.events.map((t) => t.stage),
    );
    const bound = (await act("invoice")).references;
    assert.deepEqual(bound.invoice.delivery_notes, sent);
    assert.equal(bound.invoice.totalCents, 13295);
    assert.equal(bound.invoice.shippingCents, 1295);
    assert.equal(bound.invoice.itemsCents, 12000);
    await act("receipt");
    const original = await inspect();
    assert.equal(original.invoices.length, 1);
    assert.equal(original.payments.length, 1);
    assert.equal(original.goods_lines.length, 4);
    assert.equal(original.service_lines.length, 1);
    assert.equal(new Set(original.goods_lines.map((x) => x.dn_detail)).size, 4);
    for (const note of sent)
      assert.deepEqual(
        original.goods_lines
          .filter((x) => x.delivery_note === note)
          .map((x) => [x.item_code, x.qty, cents(x.amount)])
          .sort(),
        [
          [first, 2, 4000],
          [second, 1, 2000],
        ],
      );
    assert.equal(cents(original.service_lines[0].amount), 1295);
    const rounds = [];
    for (const [round, sku, offerId, units, documents, amount] of [
      [1, first, "native-b", 3, 2, 6000],
      [2, second, "native-b-second", 2, 2, 4000],
      [3, first, "native-b", 1, 1, 3295],
    ]) {
      stage("physical return " + round);
      await visit(path + "/return-notice", { offerId, units, round }, buyer);
      await visit(path + "/return-seen", { sellerId, round }, seller);
      const intake = (
        await act("return", { lineId: sku, quantity: units }, round)
      ).references.return;
      assert.equal(intake.quantity, units);
      assert.equal(intake.disposition, "quarantine");
      assert.equal(new Set(intake.return_notes).size, documents);
      const credit = (await act("credit", {}, round)).references.credit;
      assert.deepEqual(credit.return_notes, intake.return_notes);
      assert.equal(credit.invoiceReference, bound.invoice.invoice);
      assert.equal(credit.totalCents, amount);
      assert.equal(credit.shippingCents, round === 3 ? 1295 : 0);
      const payment = (await act("refund", {}, round)).references.refund;
      assert.equal(payment.amount_minor, amount);
      assert.equal(payment.invoice, credit.credit_note);
      const audit = await inspect();
      const rows = audit.goods_lines.filter(
        (x) => x.parent === credit.credit_note,
      );
      assert.equal(rows.length, documents);
      assert.ok(rows.every((x) => x.item_code === sku));
      assert.deepEqual(
        sorted(rows.map((x) => x.delivery_note)),
        sorted(intake.return_notes),
      );
      assert.equal(
        rows.reduce((n, x) => n + x.qty, 0),
        -units,
      );
      assert.equal(audit.service_lines.length, round === 3 ? 2 : 1);
      for (const n of intake.return_notes) {
        const movements = audit.stock_ledger.filter((x) => x.voucher_no === n);
        assert.equal(movements.length, 1);
        assert.equal(movements[0].item_code, sku);
        assert.equal(movements[0].warehouse, intake.warehouse);
        assert.equal(
          movements[0].actual_qty,
          -rows.find((x) => x.delivery_note === n).qty,
        );
      }
      rounds.push({
        round,
        sku,
        units,
        receipts: intake.return_notes,
        credit: credit.credit_note,
        amountCents: amount,
        shippingCents: credit.shippingCents,
        payment: payment.payment_entry,
      });
      await stock();
    }
    stage("balanced native stock, invoices and payments after restart");
    await restart();
    const verified = await inspect(),
      final = await part();
    assert.equal(final.state, "refund_recorded");
    assert.ok(!final.canRequestReturn);
    assert.deepEqual(
      final.shipments.map((x) => x.events.map((e) => e.stage)),
      events,
    );
    assert.deepEqual(
      final.settledReturns.map((x) => x.amountCents),
      [6000, 4000, 3295],
    );
    assert.deepEqual(final.references.dispatch, bound.dispatch);
    assert.equal(verified.deliveries.length, 7);
    assert.equal(verified.invoices.length, 4);
    assert.equal(verified.payments.length, 4);
    assert.equal(verified.goods_lines.length, 9);
    assert.equal(verified.stock_ledger.length, 9);
    assert.deepEqual(
      verified.service_lines.map((x) => cents(x.amount)).sort((a, b) => a - b),
      [-1295, 1295],
    );
    assert.ok(
      verified.invoices.every((x) => cents(x.outstanding_amount) === 0),
    );
    assert.equal(
      verified.invoices.reduce((n, x) => n + cents(x.grand_total), 0),
      0,
    );
    const docs = [
      ...verified.deliveries,
      ...verified.invoices,
      ...verified.payments,
    ].map((x) => x.name);
    const balanced = submittedTotals(verified.general_ledger, docs);
    assert.equal(balanced, 15);
    await stock();
    Object.assign(check, {
      status: "PASS",
      shipments: sent,
      simulatedCarrier: events,
      invoice: bound.invoice.invoice,
      chargeCents: 13295,
      rounds,
      balanced,
      serviceLines: verified.service_lines,
      goodsLines: verified.goods_lines,
      movements: verified.stock_ledger,
      payments: verified.payments,
      provider: "simulator-no-provider",
    });
    save();
  } catch (error) {
    check.status = "FAIL";
    check.failedAt =
      error.stack?.match(/native-parcels[.]mjs:[0-9]+:[0-9]+/)?.[0] ??
      "unknown";
    for (const field of ["expected", "actual"])
      if (typeof error[field] === "number") check[field] = error[field];
    save();
    throw error;
  }
}
