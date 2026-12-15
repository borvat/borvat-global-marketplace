/** Same-price C1/C2 merchandise. Check the actual rows, not just the value. */
import assert from "node:assert/strict";

const cents = (n) => Math.round(n * 100);
const ordered = (rows) => rows.sort(([a], [b]) => a.localeCompare(b, "en"));
export const submittedTotals = (rows, names) => {
  const net = new Map();
  for (const row of rows) {
    const pair = net.get(row.voucher_no) ?? [0, 0];
    pair[0] += cents(row.debit);
    pair[1] += cents(row.credit);
    net.set(row.voucher_no, pair);
  }
  assert.equal(net.size, names.length);
  for (const name of names) {
    const [debit, credit] = net.get(name) ?? [];
    assert.ok(debit > 0);
    assert.equal(debit, credit);
  }
  return net.size;
};
export async function nativeBasketChecks({
  ok,
  call,
  admin,
  seller,
  otherShop,
  checkout,
  receiver,
  cases,
  save,
  restart,
}) {
  let check = {
    name: "native-mixed-SKU-DE-express-quarantine-credit",
    status: "RUNNING",
  };
  cases.push(check);
  const stage = (name) => {
    check.stage = name;
    save();
  };
  const prefix = "/api/commerce/";
  const visit = async (path, data, session) =>
    (await ok(prefix + path, data, session)).value;
  const sellerId = "seller-b",
    country = "DE";
  const first = "TEST-C1",
    second = "TEST-C2";
  try {
    stage("approve second shop");
    await visit(
      "admin/sellers",
      { seller: sellerId, state: "approved" },
      admin,
    );
    const before = await receiver.availability();
    assert.ok(before[first] >= 1 && before[second] >= 2);
    const terms = { sellerId, country, profileId: "regional" };
    await visit(
      "delivery-rates",
      { ...terms, version: 0, action: "propose" },
      seller,
    );
    const approval = await visit(
      "delivery-rates",
      { ...terms, version: 1, action: "approve" },
      admin,
    );
    assert.deepEqual(approval.active, { id: "regional", revision: 2 });
    stage("quote and order");
    const guest = (await ok(prefix + "session", {})).cookie;
    const lines = [
      { offerId: "native-b", quantity: 1 },
      { offerId: "native-b-second", quantity: 2 },
    ];
    const quote = await visit(
      "quote",
      { lines, country, shippingMethod: "express" },
      guest,
    );
    assert.deepEqual(
      [quote.subtotalCents, quote.shippingCents, quote.totalCents],
      [6000, 995, 6995],
    );
    assert.deepEqual(quote.deliveryRate, approval.active);
    const params = {
      quoteId: quote.id,
      checkout: {
        ...checkout,
        phone: "03012345678",
        city: "Berlin",
        country,
        postalCode: "10115",
      },
      idempotencyKey: "native-goods-pair",
    };
    const order = await visit("orders", params, guest);
    check.order = order.id;
    const path = "orders/" + order.id;
    assert.equal(order.portions.length, 1);
    assert.equal(order.portions[0].state, "reserved");
    assert.deepEqual(ordered(order.lines.map((x) => [x.skuId, x.quantity])), [
      [first, 1],
      [second, 2],
    ]);
    assert.equal((await call(prefix + path, undefined, otherShop)).status, 404);
    const reserve = order.portions[0].references.reserve;
    const inspect = () => receiver.inspect(reserve.sales_order);
    const stock = async () => {
      const now = await receiver.availability();
      assert.equal(now[first], before[first] - 1);
      assert.equal(now[second], before[second] - 2);
    };
    stage("two distinct native reservations");
    const held = await inspect();
    assert.equal(held.company, "TEST-B");
    assert.deepEqual(
      held.reservations.slice().sort(),
      reserve.reservation.split(",").sort(),
    );
    assert.equal(new Set(held.reservations).size, 2);
    assert.equal(
      held.deliveries.length + held.invoices.length + held.payments.length,
      0,
    );
    const verifyHolds = (data) => {
      assert.deepEqual(
        ordered(
          data.reservation_lines.map((x) => [x.item_code, x.reserved_qty]),
        ),
        [
          [first, 1],
          [second, 2],
        ],
      );
      assert.ok(
        data.reservation_lines.every(
          (x) =>
            x.voucher_no === reserve.sales_order &&
            x.company === "TEST-B" &&
            !x.delivered_qty,
        ),
      );
      assert.equal(
        new Set(data.reservation_lines.map((x) => x.voucher_detail_no)).size,
        2,
      );
    };
    verifyHolds(held);
    await stock();
    assert.equal((await visit("orders", params, guest)).id, order.id);
    assert.deepEqual((await inspect()).reservations, held.reservations);
    await visit(
      path + "/payment-simulator",
      {
        eventId: "mixed-c1-c2-paid",
        reference: "SIM-PAID-MIXED",
        status: "succeeded",
      },
      admin,
    );
    let refs;
    const command = async (action, payload = {}, round) => {
      stage(round ? action + " " + round : action);
      const issue = () =>
        visit(path + "/action", { sellerId, action, payload, round }, admin);
      const result = await issue();
      assert.equal(result.command.state, "completed");
      refs = result.order.portions[0].references;
      assert.ok(refs[action]);
      if (action === "return" || action === "credit") await restart();
      const replay = await issue();
      assert.equal(replay.command.dispatches, 1);
      assert.deepEqual(
        replay.order.portions[0].references[action],
        refs[action],
      );
    };
    await command("pick");
    verifyHolds(await inspect());
    await stock();
    for (const step of ["pack", "ship", "invoice", "receipt"])
      await command(step);
    assert.deepEqual(refs.invoice.shippingBasis, {
      rate: approval.active,
      method: "express",
    });
    assert.equal(refs.invoice.totalCents, 6995);
    await stock();
    stage("buyer selects the second SKU");
    const notice = { offerId: "native-b-second", units: 1 };
    await visit(path + "/return-notice", notice, guest);
    await visit(path + "/return-seen", { sellerId }, seller);
    const wrong = await call(
      prefix + path + "/action",
      { sellerId, action: "return", payload: { lineId: first, quantity: 1 } },
      admin,
    );
    assert.equal(wrong.status, 409);
    assert.equal(wrong.value.error, "RETURN_NOTICE_MISMATCH");
    assert.equal((await inspect()).deliveries.length, 1);
    await command("return", { lineId: second, quantity: 1 });
    await command("credit");
    await command("refund");
    assert.equal(refs.credit.totalCents, 2000);
    assert.equal(refs.credit.shippingCents, 0);
    assert.equal(refs.refund.amount_minor, 2000);
    assert.equal(refs.refund.invoice, refs.credit.credit_note);
    stage("independent ERPNext readback");
    const erp = await inspect();
    const { delivery_note: out } = refs.ship;
    const { return_note: back, warehouse } = refs.return;
    const { invoice } = refs.invoice;
    const { credit_note: credit } = refs.credit;
    assert.equal(erp.company, "TEST-B");
    assert.equal(erp.sales_order, reserve.sales_order);
    assert.equal(erp.deliveries.length, 2);
    assert.ok(erp.deliveries.some((d) => d.name === out && !d.is_return));
    assert.ok(
      erp.deliveries.some(
        (d) => d.name === back && d.is_return && d.return_against === out,
      ),
    );
    const byDoc = (rows, parent) =>
      ordered(
        rows
          .filter((x) => x.parent === parent)
          .map((x) => [x.item_code, x.qty, cents(x.amount), x.delivery_note]),
      );
    assert.equal(erp.goods_lines.length, 3);
    assert.deepEqual(byDoc(erp.goods_lines, invoice), [
      [first, 1, 2000, out],
      [second, 2, 4000, out],
    ]);
    assert.deepEqual(byDoc(erp.goods_lines, credit), [
      [second, -1, -2000, back],
    ]);
    assert.equal(new Set(erp.goods_lines.map((x) => x.dn_detail)).size, 3);
    assert.equal(erp.service_lines.length, 2);
    assert.deepEqual(byDoc(erp.service_lines, invoice), [
      ["BORVAT-TEST-EXPRESS", 1, 350, null],
      ["BORVAT-TEST-STANDARD", 1, 645, null],
    ]);
    assert.equal(erp.invoices.length, 2);
    assert.ok(
      erp.invoices.some(
        (x) =>
          x.name === invoice && !x.is_return && cents(x.grand_total) === 6995,
      ),
    );
    assert.ok(
      erp.invoices.some(
        (x) =>
          x.name === credit &&
          x.is_return &&
          x.return_against === invoice &&
          cents(x.grand_total) === -2000,
      ),
    );
    assert.ok(erp.invoices.every((x) => cents(x.outstanding_amount) === 0));
    assert.deepEqual(
      ordered(
        erp.payments.map((x) => [x.payment_type, cents(x.paid_amount), x.name]),
      ),
      [
        ["Pay", 2000, refs.refund.payment_entry],
        ["Receive", 6995, refs.receipt.payment_entry],
      ],
    );
    const movement = (id) =>
      ordered(
        erp.stock_ledger
          .filter((x) => x.voucher_no === id)
          .map((x) => [x.item_code, x.actual_qty, x.warehouse]),
      );
    const origin = held.reservation_lines[0].warehouse;
    assert.equal(erp.stock_ledger.length, 3);
    assert.deepEqual(movement(out), [
      [first, -1, origin],
      [second, -2, origin],
    ]);
    assert.match(warehouse, /BORVAT Return Quarantine/);
    assert.notEqual(origin, warehouse);
    assert.deepEqual(movement(back), [[second, 1, warehouse]]);
    await stock();
    const balancedVouchers = submittedTotals(erp.general_ledger, [
      out,
      back,
      invoice,
      credit,
      refs.receipt.payment_entry,
      refs.refund.payment_entry,
    ]);
    const saved = await visit(path, undefined, guest);
    assert.equal(saved.portions[0].state, "refund_recorded");
    assert.equal(saved.portions[0].returnNotice.offerId, notice.offerId);
    Object.assign(check, {
      status: "PASS",
      stage: "complete",
      country,
      company: erp.company,
      salesOrder: erp.sales_order,
      totalCents: 6995,
      creditCents: 2000,
      creditShippingCents: 0,
      retainedCents: 4995,
      invoice,
      creditNote: credit,
      payments: erp.payments.map((x) => x.name).sort(),
      reservations: held.reservation_lines,
      serviceLines: erp.service_lines,
      goodsLines: erp.goods_lines,
      movements: erp.stock_ledger,
      balancedVouchers,
      wrongLine: wrong.value.error,
      restarts: ["return", "credit"],
      provider: "simulator-no-provider",
    });
    save();

    check = {
      name: "native-three-rounds-mixed-SKU-DE-express",
      status: "RUNNING",
      order: order.id,
      salesOrder: reserve.sales_order,
    };
    cases.push(check);
    const notes = [refs];
    let last = saved;
    for (const [round, lineId, offerId, total, shown] of [
      [2, first, "native-b", 2000, ["native-b", "native-b-second"]],
      [3, second, "native-b-second", 2645, ["native-b-second"]],
    ]) {
      stage("remaining units " + round);
      const part = last.portions[0];
      assert.equal(part.nextReturnRound, round);
      assert.equal(part.canRequestReturn, true);
      assert.deepEqual(
        ordered(part.remaining.map((x) => [x.offerId, x.units])),
        shown.map((id) => [id, 1]),
      );
      if (round === 3) {
        const excess = await call(
          prefix + path + "/return-notice",
          { offerId: "native-b", units: 1, round },
          guest,
        );
        assert.equal(excess.value.error, "INVALID_RETURN_QUANTITY");
      }
      const payload = { offerId, units: 1, round };
      const next = await visit(path + "/return-notice", payload, guest);
      assert.equal(next.portions[0].state, "return_requested");
      assert.equal(next.portions[0].returnRound, round);
      const seen = await visit(
        path + "/return-seen",
        { sellerId, round },
        seller,
      );
      assert.equal(seen.portions[0].returnNotice.offerId, offerId);
      assert.equal(
        (
          await call(
            prefix + path + "/action",
            { sellerId, action: "return", payload: { lineId, quantity: 1 } },
            admin,
          )
        ).value.error,
        "RETURN_ROUND_CHANGED",
      );
      await command("return", { lineId, quantity: 1 }, round);
      await command("credit", {}, round);
      await command("refund", {}, round);
      assert.equal(
        refs.credit.previousCreditReference,
        notes.at(-1).credit.credit_note,
      );
      assert.equal(refs.credit.round, round);
      assert.equal(refs.credit.rule, "borvat-demo-returns-eur-v2");
      assert.equal(refs.credit.lineId, lineId);
      assert.equal(refs.credit.totalCents, total);
      assert.equal(refs.credit.shippingCents, total - 2000);
      assert.equal(refs.refund.amount_minor, total);
      assert.equal(refs.refund.invoice, refs.credit.credit_note);
      notes.push(refs);
      await stock();
      last = await visit(path + "/return-notice", payload, guest);
      const recorded = last.portions[0];
      assert.equal(recorded.state, "refund_recorded");
      assert.equal(recorded.priorReturns.length, round - 1);
      for (const [index, entry] of recorded.priorReturns.entries())
        for (const k of ["return", "credit", "refund"])
          assert.deepEqual(entry[k], notes[index][k]);
    }
    stage("native ledger after final credit");
    await restart();
    const final = await inspect();
    const complete = (await visit(path, undefined, guest)).portions[0];
    assert.equal(complete.returnRound, 3);
    assert.deepEqual(
      complete.settledReturns.map((r) => [
        r.round,
        r.skuId,
        r.amountCents,
        r.source,
      ]),
      [
        [1, second, 2000, "accounting"],
        [2, first, 2000, "accounting"],
        [3, second, 2645, "accounting"],
      ],
    );
    assert.ok(!complete.canRequestReturn);
    assert.equal(complete.nextReturnRound, undefined);
    assert.equal(complete.state, "refund_recorded");
    assert.equal(final.deliveries.length, 4);
    assert.equal(final.invoices.length, 4);
    assert.equal(final.payments.length, 4);
    assert.equal(final.stock_ledger.length, 5);
    assert.equal(final.goods_lines.length, 5);
    assert.equal(final.service_lines.length, 3);
    assert.deepEqual(
      byDoc(final.goods_lines, invoice),
      byDoc(erp.goods_lines, invoice),
    );
    assert.deepEqual(
      byDoc(final.service_lines, invoice),
      byDoc(erp.service_lines, invoice),
    );
    assert.ok(final.invoices.every((x) => cents(x.outstanding_amount) === 0));
    const vouchers = [out, invoice, refs.receipt.payment_entry];
    for (const [i, n] of notes.entries()) {
      const id = n.return.return_note,
        doc = n.credit.credit_note,
        pay = n.refund.payment_entry;
      const item = [second, first, second][i],
        cost = [2000, 2000, 2645][i];
      vouchers.push(id, doc, pay);
      assert.ok(
        final.deliveries.some(
          (d) => d.name === id && d.is_return && d.return_against === out,
        ),
      );
      assert.ok(
        final.invoices.some(
          (d) =>
            d.name === doc &&
            d.is_return &&
            d.return_against === invoice &&
            cents(d.grand_total) === -cost,
        ),
      );
      assert.deepEqual(byDoc(final.goods_lines, doc), [[item, -1, -2000, id]]);
      assert.deepEqual(
        byDoc(final.service_lines, doc),
        i === 2 ? [["BORVAT-TEST-STANDARD", -1, -645, null]] : [],
      );
      assert.ok(
        final.payments.some(
          (p) =>
            p.name === pay &&
            p.payment_type === "Pay" &&
            cents(p.paid_amount) === cost,
        ),
      );
      assert.deepEqual(
        final.stock_ledger
          .filter((x) => x.voucher_no === id)
          .map((x) => [x.item_code, x.actual_qty, x.warehouse]),
        [[item, 1, warehouse]],
      );
    }
    assert.equal(new Set(vouchers).size, 12);
    const retainedCents = final.payments.reduce(
      (n, p) =>
        n + (p.payment_type === "Receive" ? 1 : -1) * cents(p.paid_amount),
      0,
    );
    assert.equal(retainedCents, 350);
    assert.equal(
      final.invoices.reduce((n, x) => n + cents(x.grand_total), 0),
      retainedCents,
    );
    await stock();
    Object.assign(check, {
      status: "PASS",
      stage: "complete",
      country,
      company: final.company,
      invoice,
      totalCents: 6995,
      retainedCents,
      balancedVouchers: submittedTotals(final.general_ledger, vouchers),
      rounds: notes.map((n, i) => ({
        round: i + 1,
        lineId: n.return.lineId,
        returnNote: n.return.return_note,
        quantity: n.return.quantity,
        creditNote: n.credit.credit_note,
        creditCents: n.credit.totalCents,
        creditShippingCents: n.credit.shippingCents,
        paymentEntry: n.refund.payment_entry,
      })),
      movements: final.stock_ledger,
      serviceLines: final.service_lines,
      goodsLines: final.goods_lines,
      payments: final.payments,
      restoredAfterFinal: true,
      provider: "simulator-no-provider",
    });
    save();
  } catch (error) {
    check.status = "FAIL";
    check.failedAt =
      error.stack?.match(/native-basket[.]mjs:[0-9]+:[0-9]+/)?.[0] ?? "unknown";
    save();
    throw error;
  }
}
