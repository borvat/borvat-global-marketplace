/** Derive seller-scoped EUR estimates only from the test checkout's own
 * confirmed order, parcel, return and accounting observations. */
import { settlement } from "../markets/settlement.mjs";
import { testCredit } from "../markets/test-credit.mjs";
import { feeShares } from "./seller-statement.mjs";
import { fail } from "./commerce-errors.mjs";
const unavailable = () => fail("SETTLEMENT_REVIEW_REQUIRED", 409);
function ensure(ok) {
  if (!ok) unavailable();
}
const ratio = (value, n, d) =>
  Number((BigInt(value) * BigInt(n) + BigInt(d) / 2n) / BigInt(d));

// Split by actual packs, using cumulative rounding per line. All line totals
// and fees must close to the frozen invoice. Assign delivery exactly once to
// the last customer receipt, including when parcels arrive out of sequence.
export function deliveredParts(order, part, shares, shippingCents) {
  const lines = order.lines;
  const shipments = part.shipments ?? (part.shipment ? [part.shipment] : []);
  const remaining = lines.map((l) => l.quantity);
  const parts = [];
  function append(parcel, packs, receivedAt, units) {
    ensure(packs?.length === lines.length);
    let grossCents = 0,
      feeCents = 0,
      count = 0;
    for (const [i, l] of lines.entries()) {
      const n = packs[i];
      ensure(Number.isSafeInteger(n) && n >= 0 && n <= remaining[i]);
      const share = shares.find((s) => s.offerId === l.offerId);
      ensure(share);
      const used = l.quantity - remaining[i];
      grossCents += n * l.unitPriceCents;
      feeCents +=
        ratio(share.feeCents, used + n, l.quantity) -
        ratio(share.feeCents, used, l.quantity);
      remaining[i] -= n;
      count += n * l.packQuantity;
    }
    ensure(count > 0 && (units === undefined || units === count));
    parts.push({ parcel, receivedAt, grossCents, feeCents });
  }
  for (const parcel of shipments) {
    const event = parcel.events.at(-1);
    ensure(event && parcel.stage === event.stage);
    const receivedAt =
      event.stage === "delivered" ? Date.parse(event.at) : null;
    append(
      parcel.id,
      parcel.packs ?? lines.map((l) => l.quantity),
      receivedAt,
      parcel.units,
    );
  }
  if (remaining.some((n) => n > 0)) {
    ensure(!part.references.invoice || !shipments.length);
    append("waiting-" + order.id, remaining.slice(), null);
  }
  const last =
    parts.find((p) => p.receivedAt === null) ??
    parts.reduce((a, b) => (a.receivedAt > b.receivedAt ? a : b));
  last.grossCents += shippingCents;
  return parts;
}

// Each return round consumes a distinct prefix of physical SKU units. A
// withdrawal and a parcel notice can concern the same units. Only reserve
// the union. An explicit warehouse arrival always outranks a timer.
export function returnClaims(order, part, invoice, shares, proofs = new Map()) {
  const lines = order.lines;
  const claims = [],
    earlier = [],
    quantities = new Map(),
    amounts = new Map(),
    reversed = new Map();
  const active = part.references;
  const current = { ...active, notice: part.returnNotice };
  const history = part.priorReturns ?? [];
  function cover(id, line, units, openedAt, entry = {}) {
    const received = entry.return ?? {
      lineId: line.skuId,
      quantity: units,
      reference: "TEST-ESTIMATE-" + id,
      disposition: "quarantine",
    };
    ensure(line.skuId === received.lineId && received.quantity === units);
    const quote = testCredit(lines, invoice, received, earlier);
    ensure(quote);
    const credit = entry.credit ?? { ...quote, reference: "TEST-CREDIT-" + id };
    ensure(credit.totalCents === quote.totalCents);
    const completed = !!(entry.credit && entry.providerRefund && entry.refund);
    const observed = proofs.get(id);
    ensure(
      observed === undefined || observed === "transit" || observed === "review",
    );
    const status = completed
      ? "credited"
      : entry.return
        ? "received"
        : (observed ?? "open");
    const claim = { id, openedAt, amountCents: quote.totalCents, status };
    if (completed) {
      const share = shares.find((s) => s.offerId === line.offerId);
      const total = (amounts.get(line.skuId) ?? 0) + quote.itemsCents;
      const reversal = ratio(share.feeCents, total, share.amountCents);
      claim.feeRestoredCents = reversal - (reversed.get(line.skuId) ?? 0);
      claim.credit = credit.reference;
      amounts.set(line.skuId, total);
      reversed.set(line.skuId, reversal);
    }
    quantities.set(line.offerId, (quantities.get(line.offerId) ?? 0) + units);
    earlier.push({ return: received, credit });
    claims.push(claim);
  }
  for (const [i, entry] of [...history, current].entries()) {
    const n = entry.notice,
      r = entry.return;
    if (!n && !r) continue;
    const line = lines.find((l) =>
      n ? l.offerId === n.offerId : l.skuId === r.lineId,
    );
    ensure(line && (!n || n.sellerId === part.sellerId));
    // A warehouse-first receipt without a prior notice is never expired.
    const openedAt = n ? Date.parse(n.requestedAt) : null;
    cover(
      order.id + "-R" + (i + 1),
      line,
      n?.units ?? r.quantity,
      openedAt,
      entry,
    );
  }
  const requested = new Map();
  for (const event of part.withdrawals?.entries ?? []) {
    for (const item of event.items) {
      const line = lines.find((l) => l.offerId === item.offerId);
      ensure(line);
      const total = (requested.get(line.offerId) ?? 0) + item.units;
      requested.set(line.offerId, total);
      const excess = total - (quantities.get(line.offerId) ?? 0);
      if (excess > 0)
        cover(
          event.id + "-" + lines.indexOf(line),
          line,
          excess,
          Date.parse(event.receivedAt),
        );
    }
  }
  return claims;
}
export function settlementOrder(order, body, shop, proofs) {
  const { seller, company } = shop;
  const [part] = order.portions;
  ensure(
    part?.sellerId === seller &&
      part.company === company &&
      order.portions.length === 1 &&
      body.checkoutPolicy === "separate" &&
      body.currency === "EUR" &&
      body.lines.length === order.lines.length &&
      body.lines.every((l) => l.sellerId === seller && l.company === company),
  );
  const terms = body.illustrativeTerms?.find(
    (p) => p.sellerId === seller && p.company === company,
  );
  ensure(terms);
  const shares = feeShares(order.lines, terms.itemsBps);
  const v = part.illustration;
  const review = !v || v.state === "review" || part.returnReview;
  const confirmed =
    part.references.receipt &&
    v?.invoice &&
    order.payment.mode === "provider:simulated";
  const state = review ? "review" : confirmed ? "matched" : "pending";
  const invoice = part.references.invoice ?? {
    reference: "TEST-ORDER-" + order.id,
    currency: "EUR",
    totalCents: body.totalCents,
    shippingCents: body.shippingCents,
    ...(body.deliveryRate && {
      shippingBasis: { rate: body.deliveryRate, method: body.shippingMethod },
    }),
  };
  const claims = review
    ? []
    : returnClaims(order, part, invoice, shares, proofs);
  const feeCents = shares.reduce((a, b) => a + b.feeCents, 0);
  if (state === "matched") {
    ensure(v.invoiceCents === body.totalCents && v.grossFeeCents === feeCents);
    if (v.state === "matched") {
      const credits = claims.filter((c) => c.status === "credited");
      ensure(
        credits.reduce((s, c) => s + c.amountCents, 0) === v.creditCents &&
          credits.reduce((s, c) => s + c.feeRestoredCents, 0) ===
            v.reversedFeeCents,
      );
    }
  }
  return {
    seller,
    company,
    currency: "EUR",
    order: order.id,
    createdAt: Date.parse(order.createdAt),
    state,
    grossCents: body.totalCents,
    feeCents,
    parts: deliveredParts(order, part, shares, body.shippingCents),
    claims,
  };
}

// No client-selected seller, dates, matched copies, transfer amounts or filters.
// Always consider the full shop history including paid orders. An over-limit
// shop is unavailable rather than a silently incomplete statement.
export function sellerOverview(
  store,
  token,
  { transfers = [], proofs = new Map() } = {},
) {
  return store.tx(() => {
    const actor = store.require(token, "seller");
    const shop = store.db
      .prepare("SELECT id AS seller,company,name,state FROM sellers WHERE id=?")
      .get(actor.seller);
    if (shop?.state !== "approved") fail("FORBIDDEN", 403);
    const rows = store.db
      .prepare(
        `SELECT o.id,o.body,p.company FROM portions p JOIN orders o ON o.id=p.order_id
     WHERE p.seller=? ORDER BY o.created DESC,o.id LIMIT 2001`,
      )
      .all(shop.seller);
    ensure(rows.length <= 2000);
    const sales = [],
      tasks = [];
    for (const row of rows) {
      ensure(row.company === shop.company);
      const order = store.order(token, row.id);
      const [part] = order.portions;
      if (
        order.cancellationRequested ||
        ["reservation_rejected", "cancelled"].includes(part.state)
      )
        continue;
      if (
        !["succeeded", "refunded", "refund_pending"].includes(
          order.payment.status,
        )
      )
        continue;
      const fact = settlementOrder(order, JSON.parse(row.body), shop, proofs);
      sales.push(fact);
      const add = (kind) =>
        tasks.push({ order: order.id, kind, at: order.createdAt });
      if (order.cases.some((c) => c.state === "waitingSeller")) add("reply");
      if (
        (part.returnNotice && !part.returnNotice.seenAt) ||
        part.withdrawals?.entries.some((w) => !w.seenAt)
      )
        add("return");
      else if (fact.claims.some((c) => c.status === "received")) add("credit");
      if (
        ["reserved", "picked", "packed", "partially_shipped"].includes(
          part.state,
        )
      )
        add("dispatch");
      if (["shipped", "invoiced"].includes(part.state)) add("documents");
      if (
        [part.shipment, ...(part.shipments ?? [])].some((p) =>
          ["attempted", "delay"].includes(p?.stage),
        )
      )
        add("delay");
      if (fact.state === "review") add("check");
    }
    const own = transfers.filter((t) => t.seller === shop.seller);
    let projection;
    try {
      projection = settlement({
        ...shop,
        asOf: store.now(),
        sales,
        transfers: own,
      });
    } catch {
      unavailable();
    }
    const checked = new Set(
      tasks.filter((t) => t.kind === "check").map((t) => t.order),
    );
    const created = new Map(sales.map((s) => [s.order, s.createdAt]));
    for (const p of projection.deliveries) {
      if (p.state === "review" && !checked.has(p.order)) {
        checked.add(p.order);
        tasks.push({
          order: p.order,
          kind: "check",
          at: new Date(created.get(p.order)).toISOString(),
        });
      }
    }
    return { name: shop.name, summary: projection, tasks: tasks.reverse() };
  });
}
