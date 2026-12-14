/** Shop-side evidence for the single-shop / same-day exercise. Read submitted
 * store events independently from provider balances and the bank extract.
 * Cross-day returns and unsupported documents remain under review. */
import { fail } from "../../../packages/commerce-server/commerce-errors.mjs";
const invalid = () => fail("INVALID_TEST_STATEMENT", 409);
const safe = (n) => Number.isSafeInteger(n) && n >= 0;
function audit(db, { start, end }) {
  const rows = db
    .prepare(
      `
 SELECT a.at, a.action, a.resource AS orderId,a.change,p.status,p.reference,e.status AS confirmed,
        json_extract(o.body,'$.totalCents') AS total, json_extract(o.body,'$.currency') AS currency
 FROM audit a LEFT JOIN payments p ON p.order_id=a.resource AND p.provider='simulated'
 LEFT JOIN orders o ON o.id=a.resource
 LEFT JOIN payment_events e ON e.event_id=json_extract(a.change,'$.eventId') AND e.order_id=a.resource
 WHERE a.at>=? AND a.at<? AND (a.action='provider-refund'
 OR (a.action='provider-payment' AND json_extract(a.change,'$.status')='succeeded'))
 ORDER BY a.at,a.seq LIMIT 501`,
    )
    .all(start, end);
  if (rows.length > 500) invalid();
  return rows.map((row) => {
    const x = JSON.parse(row.change);
    const sale = row.action === "provider-payment";
    if (
      !row.reference ||
      (sale &&
        (row.confirmed !== "succeeded" ||
          x.reference !== row.reference ||
          x.provider !== "simulated"))
    )
      invalid();
    return {
      kind: sale ? "capture" : "refund",
      at: row.at,
      payment: row.reference,
      orderId: row.orderId,
      reference: x.reference,
      currency: sale ? row.currency : x.currency,
      amountCents: sale ? row.total : x.totalCents,
      feeCents: sale ? 25 : 0,
      ...(!sale && {
        seller: x.seller,
        credit: x.creditReference,
        command: x.command,
      }),
    };
  });
}
function verified(s, order, lines, part) {
  if (
    !part ||
    order.portions.length !== 1 ||
    order.checkoutPolicy !== "separate" ||
    !["succeeded", "refunded"].includes(order.payment.status) ||
    order.payment.mode !== "provider:simulated"
  )
    return false;
  const v = part.illustration;
  if (
    v?.state !== "matched" ||
    v.version !== "LAB-EUR-01" ||
    v.itemsBps !== 1000 ||
    v.invoiceCents !== order.totalCents ||
    v.shippingCents !== order.shippingCents ||
    ![
      v.invoiceCents,
      v.creditCents,
      v.netFeeCents,
      v.grossFeeCents,
      v.reversedFeeCents,
      v.residualCents,
    ].every(safe) ||
    v.grossFeeCents - v.reversedFeeCents !== v.netFeeCents ||
    v.invoiceCents - v.creditCents - v.netFeeCents !== v.residualCents
  )
    return false;
  const payments = lines.filter((x) => x.kind === "capture"),
    refunds = lines.filter((x) => x.kind === "refund");
  if (
    payments.length !== 1 ||
    payments[0].amountCents !== v.invoiceCents ||
    v.creditCents !== refunds.reduce((n, x) => n + x.amountCents, 0)
  )
    return false;
  const receipts = [...(part.priorReturns ?? []), part.references].flatMap(
    (x) => x.providerRefund ?? [],
  );
  if (receipts.length !== refunds.length) return false;
  for (const r of refunds) {
    if (
      r.seller !== part.sellerId ||
      !receipts.some(
        (x) =>
          x.reference === r.reference &&
          x.totalCents === r.amountCents &&
          x.creditReference === r.credit,
      )
    )
      return false;
    const result = s.db
      .prepare(
        "SELECT state,operation,company,result FROM channel_commands WHERE id=?",
      )
      .get(r.command);
    if (
      result?.state !== "completed" ||
      result.operation !== "provider-refund" ||
      result.company !== part.company ||
      JSON.parse(result.result)?.receipt?.reference !== r.reference
    )
      return false;
  }
  return true;
}
export function shopBook(s, token, period) {
  const rows = audit(s.db, period);
  const orders = [];
  for (const id of new Set(rows.map((x) => x.orderId))) {
    const order = s.order(token, id),
      part = order.portions[0];
    const v = part?.illustration;
    const ok = verified(
      s,
      order,
      rows.filter((x) => x.orderId === id),
      part,
    );
    orders.push({
      id,
      country: order.country,
      seller: part?.sellerId,
      matched: ok,
      ...(ok && {
        invoice: v.invoiceCents,
        credit: v.creditCents,
        grossFee: v.grossFeeCents,
        reversed: v.reversedFeeCents,
        netFee: v.netFeeCents,
        remaining: v.residualCents,
      }),
    });
  }
  const unresolved = s.db
    .prepare(
      "SELECT count(*) AS n FROM payment_exceptions WHERE resolved=0 AND at>=? AND at<?",
    )
    .get(period.start, period.end).n;
  const held = orders.filter((x) => !x.matched).length;
  const matched = orders.filter((x) => x.matched);
  const total = (k) => {
    const n = matched.reduce((a, x) => a + x[k], 0);
    if (!safe(n)) invalid();
    return n;
  };
  return {
    rows,
    summary: {
      orders,
      held,
      unresolved,
      grossFee: total("grossFee"),
      reversed: total("reversed"),
      netFee: total("netFee"),
      remaining: total("remaining"),
    },
  };
}
