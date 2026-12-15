import assert from "node:assert/strict";
import { test } from "node:test";
import {
  testCredit,
  creditSequence,
  matchesCredit,
  CREDIT_RULE,
  RETURN_SERIES,
} from "../../packages/markets/test-credit.mjs";

const line = (skuId, price, packQuantity = 1, quantity = 1) => ({
  company: "TEST-B",
  sellerId: "seller-b",
  skuId,
  unitPriceCents: price,
  packQuantity,
  quantity,
});
const invoice = (subtotal, shippingCents = 795, shippingBasis) => ({
  reference: "invoice",
  currency: "EUR",
  shippingCents,
  totalCents: subtotal + shippingCents,
  ...(shippingBasis && { shippingBasis }),
});
const receive = (lineId, quantity, number) => ({
  reference: "return-" + number,
  disposition: "quarantine",
  lineId,
  quantity,
});
function append(lines, bill, prior, sku, n, expected) {
  const round = prior.length + 1,
    received = receive(sku, n, round);
  const credit = {
    ...testCredit(lines, bill, received, prior),
    reference: "credit-" + round,
  };
  assert.equal(credit.rule, round === 1 ? CREDIT_RULE : RETURN_SERIES);
  assert.equal(credit.previousCreditReference, prior.at(-1)?.credit.reference);
  assert.equal(credit.round, round === 1 ? undefined : round);
  assert.deepEqual(
    [credit.itemsCents, credit.shippingCents, credit.totalCents],
    [...expected, expected[0] + expected[1]],
  );
  assert.ok(matchesCredit(credit, lines, bill, received, prior));
  prior.push({ return: received, credit });
  return credit;
}

test("complete the original German mixed basket with three unique credits and one basic delivery reversal", () => {
  const items = [line("C1", 2000), line("C2", 2000, 1, 2)];
  const bill = invoice(6000, 995, {
    method: "express",
    rate: { id: "regional", revision: 2 },
  });
  const prior = [];
  append(items, bill, prior, "C2", 1, [2000, 0]);
  append(items, bill, prior, "C1", 1, [2000, 0]);
  assert.equal(testCredit(items, bill, receive("C1", 1, 3), prior), null);
  append(items, bill, prior, "C2", 1, [2000, 645]);
  const view = creditSequence(items, bill, prior);
  assert.deepEqual(
    [view.itemsCents, view.shippingCents, view.quantity, view.purchased],
    [6000, 645, 3, 3],
  );
  assert.equal(view.amounts.get("C2"), 4000);
  assert.equal(view.expected(receive("C2", 1, 4)), null);
  assert.equal(bill.totalCents - view.itemsCents - view.shippingCents, 350);
});

test("split returns conserve every pack cent across boundaries and never refund the optional upgrade", () => {
  let examples = 0;
  for (const price of [37, 99, 199, 595, 1999, 5991]) {
    for (const size of [2, 3, 4, 5, 7]) {
      const goods = [line("x", price, size, 3)];
      const amount = price * 3;
      const bill = invoice(amount);
      const values = Array.from(
        { length: 3 * size },
        (_, i) => Math.floor(price / size) + Number(i % size < price % size),
      );
      for (let first = 1; first < values.length; first++) {
        for (let second = 1; second <= values.length - first; second++) {
          const prior = [];
          const pieces = [first, second, values.length - first - second].filter(
            Boolean,
          );
          let offset = 0;
          for (const qty of pieces) {
            const expected = values
              .slice(offset, offset + qty)
              .reduce((a, b) => a + b, 0);
            offset += qty;
            append(goods, bill, prior, "x", qty, [
              expected,
              offset === values.length && amount < 5000 ? 495 : 0,
            ]);
          }
          assert.equal(creditSequence(goods, bill, prior).itemsCents, amount);
          assert.equal(
            prior.reduce((n, x) => n + x.credit.totalCents, 0),
            amount + (amount < 5000 ? 495 : 0),
          );
          examples++;
        }
      }
    }
  }
  // Prices times the number of ordered first/second cut points in each quantity.
  assert.equal(examples, 6 * (15 + 36 + 66 + 105 + 210));
});

test("another return never trusts changed merchandise, duplicate receipts, unrelated credits, pre-credited shipping or prior line substitutions", () => {
  const lines = [line("p", 1701, 3, 2), line("q", 88)];
  const bill = invoice(3490, 495),
    claims = [];
  append(lines, bill, claims, "p", 1, [567, 0]);
  append(lines, bill, claims, "p", 2, [1134, 0]);
  const current = receive("p", 3, 3);
  const changes = [
    (x) => (x[0].credit.reference = x[1].credit.reference),
    (x) => (x[1].credit.reference = bill.reference),
    (x) => x[1].credit.totalCents++,
    (x) => (x[1].credit.previousCreditReference = "other"),
    (x) => (x[1].credit.round = 3),
    (x) => (x[0].credit.shippingCents = 495),
    (x) => (x[0].credit.invoiceReference = "other"),
    (x) => (x[0].return.disposition = "released"),
    (x) => (x[0].return.quantity = 2),
    (x) => (x[0].return.lineId = "q"),
    (x) => (x[1].return.reference = x[0].return.reference),
    (x) => x.reverse(),
    (x) => (x[1] = null),
    (x) => (x[0].credit.reference = ""),
  ];
  for (const change of changes) {
    const altered = structuredClone(claims);
    change(altered);
    assert.equal(testCredit(lines, bill, current, altered), null);
  }
  for (const invalid of [null, {}, "1", [null], false])
    assert.equal(creditSequence(lines, bill, invalid), null);
  const correct = {
    ...testCredit(lines, bill, current, claims),
    reference: "next",
  };
  for (const reference of ["", bill.reference, claims[1].credit.reference])
    assert.equal(
      matchesCredit({ ...correct, reference }, lines, bill, current, claims),
      false,
    );
  assert.equal(testCredit(lines, bill, claims[1].return, claims), null);
  assert.equal(testCredit(lines, bill, receive("p", 4, 4), claims), null);
  assert.equal(
    testCredit([...lines, line("p", 18)], invoice(3508), current, claims),
    null,
  );
  assert.equal(
    testCredit(
      [{ ...lines[0], company: "TEST-A" }, lines[1]],
      bill,
      current,
      claims,
    ),
    null,
  );
});

test("included delivery, large-only service and a frozen free threshold stay consistent over multiple returns", () => {
  for (const [id, method, shipping, refundable] of [
    ["large", "standaard", 1295, 1295],
    ["included", "express", 495, 0],
    ["light", "standaard", 0, 0],
    ["base", "express", 795, 495],
    ["light", "express", 695, 0],
  ]) {
    const items = [line("C1", 2000), line("C2", 2000)];
    const bill = invoice(4000, shipping, { method, rate: { id, revision: 6 } });
    const prior = [];
    append(items, bill, prior, "C2", 1, [2000, 0]);
    append(items, bill, prior, "C1", 1, [2000, refundable]);
    assert.equal(creditSequence(items, bill, prior).shippingCents, refundable);
  }
});
