/** Derive seller-scoped EUR estimates only from the test checkout's own
 * confirmed order, parcel, return and accounting observations. */
import { createHash } from "node:crypto";
import { statementInputs } from "./statement-inputs.mjs";
import { wasReferred } from "./support.mjs";
import { statementPages } from "./statement-pages.mjs";
import { settlement } from "../markets/settlement.mjs";
import { testCredit } from "../markets/test-credit.mjs";
import { feeShares } from "./seller-statement.mjs";
import {
  assignedIssuer,
  firstNotices,
  storedReferences,
} from "./return-series.mjs";
import { reconciliationWithdrawals } from "./withdrawal.mjs";
import { readReturnScan } from "./test-return-scans.mjs";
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
  function append(parcel, packs, receivedAt, units, reportedAt) {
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
    parts.push({
      parcel,
      receivedAt,
      grossCents,
      feeCents,
      ...(reportedAt !== undefined && { reportedAt }),
    });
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
      receivedAt === null || event.reportedAt === undefined
        ? undefined
        : Date.parse(event.reportedAt),
    );
    const piece = parts.at(-1);
    if (parcel.receiptReview) {
      ensure(Number.isSafeInteger(parcel.reviewStarted));
      piece.reviewStarted = parcel.reviewStarted;
    }
    if (event.correctedFrom)
      piece.correctedFrom = Date.parse(event.correctedFrom);
    if (event.method) piece.method = event.method;
    if (parcel.awaitingEvidence) piece.awaitingEvidence = true;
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

export function returnClaims(
  order,
  part,
  invoice,
  shares,
  proofs = new Map(),
  asOf = 0,
  ticketPrefix = order.id,
) {
  const lines = order.lines;
  const claims = [],
    earlier = [],
    quantities = new Map(),
    amounts = new Map(),
    reversed = new Map();
  const active = part.references;
  const current = {
    ...active,
    notice: part.returnNotice,
    transitAt: part.testReturnScan?.at,
    transitReview: part.testReturnScan?.review,
  };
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
    if (ticketPrefix !== order.id && id.startsWith(ticketPrefix + "-R")) {
      // Old proofs under a bare order/round key cannot be attributed safely.
      ensure(!proofs.has(order.id + id.slice(ticketPrefix.length)));
    }
    const observed = proofs.get(id);
    const disputed = order.cases?.some(
      (c) =>
        c.sellerId === part.sellerId &&
        c.offerId === line.offerId &&
        ["wrongItem", "damage", "refund"].includes(c.topic) &&
        (["review", "appealed"].includes(c.state) ||
          (c.state === "decided" && Date.parse(c.dueAt) > asOf)),
    );
    ensure(
      observed === undefined || observed === "transit" || observed === "review",
    );
    const status = completed
      ? "credited"
      : entry.return
        ? "received"
        : observed === "review" || entry.transitReview
          ? "review"
          : disputed
            ? "dispute"
            : entry.transitAt != null
              ? "transit"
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
    const id = ticketPrefix + "-R" + (i + 1);
    if (!n || r) {
      cover(id, line, n?.units ?? r.quantity, openedAt, entry);
      continue;
    }
    const chunks = firstNotices(
      part,
      line.offerId,
      quantities.get(line.offerId) ?? 0,
      n.units,
      openedAt,
    );
    for (const [index, chunk] of chunks.entries()) {
      cover(
        id + (index ? "-" + (index + 1) : ""),
        line,
        chunk.units,
        chunk.at,
        entry,
      );
    }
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
export function settlementOrder(order, body, shop, proofs, asOf) {
  const { seller, company } = shop;
  const [part] = order.portions;
  const lines = body.lines.filter((l) => l.sellerId === seller);
  const separate =
    body.checkoutPolicy === "separate" && body.lines.length === lines.length;
  // Joined checkout can contribute only independently reconciled seller
  // merchandise. Until freight has a seller allocation, do not infer one.
  const joined =
    body.checkoutPolicy === "combined" &&
    body.shippingCents === 0 &&
    body.deliveryRate === undefined;
  ensure(
    part?.sellerId === seller &&
      part.company === company &&
      order.portions.length === 1 &&
      (separate || joined) &&
      body.currency === "EUR" &&
      lines.length === order.lines.length &&
      lines.every((l, i) => {
        const row = order.lines[i];
        return (
          l.company === company &&
          [
            "sellerId",
            "company",
            "offerId",
            "skuId",
            "quantity",
            "unitPriceCents",
            "packQuantity",
          ].every((key) => l[key] === row[key])
        );
      }),
  );
  const shippingCents = joined ? 0 : body.shippingCents;
  const grossCents = joined
    ? lines.reduce((sum, line) => sum + line.quantity * line.unitPriceCents, 0)
    : body.totalCents;
  ensure(Number.isSafeInteger(grossCents) && grossCents > 0);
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
    totalCents: grossCents,
    shippingCents,
    ...(body.deliveryRate && {
      shippingBasis: { rate: body.deliveryRate, method: body.shippingMethod },
    }),
  };
  // A single proof map can cover all reviewed shops. Round one of a
  // combined checkout is a different ticket in every participating shop.
  // Keep the existing separate-order references stable.
  const ticketPrefix =
    joined && body.lines.length !== lines.length
      ? "BVT-PART-" +
        createHash("sha256")
          .update(JSON.stringify([order.id, seller, company]))
          .digest("hex")
      : order.id;
  const claims = review
    ? []
    : returnClaims(order, part, invoice, shares, proofs, asOf, ticketPrefix);
  const feeCents = shares.reduce((a, b) => a + b.feeCents, 0);
  if (state === "matched") {
    ensure(v.invoiceCents === grossCents && v.grossFeeCents === feeCents);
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
    grossCents,
    feeCents,
    parts: deliveredParts(order, part, shares, shippingCents),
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
    const shop = activeShop(store, token);
    return shopStatement(store, token, shop, transfers, proofs, store.now());
  });
}

function activeShop(store, token) {
  const actor = store.require(token, "seller");
  const shop = store.db
    .prepare("SELECT id AS seller,company,name,state FROM sellers WHERE id=?")
    .get(actor.seller);
  if (shop?.state !== "approved") fail("FORBIDDEN", 403);
  return shop;
}

// Separate local protocol. The bound is higher only on the segmented path,
// where a buyer or stale employee session cannot select another tenant.
export function sellerStatementPages(
  store,
  { transfers = [], proofs = new Map() } = {},
) {
  if (
    store.checkoutPolicy !== "separate" ||
    !store.testMailbox ||
    !store.testFees
  )
    fail("TEST_SCOPE_REQUIRED", 409);
  return statementPages(
    store,
    (token) => activeShop(store, token),
    (token, shop, at) =>
      shopStatement(
        store,
        token,
        shop,
        transfers,
        proofs,
        at,
        false,
        statementInputs(store, token, shop, at),
      ),
    (shop) =>
      JSON.stringify([
        transfers.filter((t) => t.seller === shop.seller),
        [...proofs],
      ]),
  );
}

// Read one consistent, simulated review snapshot for a platform operator.
// A broken company view cannot leak its history to another seller or make
// the operator's total look complete. Never use this as a payment command.
export function merchantReview(
  store,
  token,
  { transfers = [], proofs = new Map() } = {},
) {
  return store.tx(() => {
    store.require(token, "admin");
    const asOf = store.now();
    const shops = store.db
      .prepare(
        "SELECT id AS seller,company,name FROM sellers WHERE state='approved' ORDER BY id LIMIT 51",
      )
      .all();
    ensure(shops.length <= 50);
    const rows = shops.map((shop) => {
      try {
        const { summary: s } = shopStatement(
          store,
          token,
          shop,
          transfers,
          proofs,
          asOf,
          true,
        );
        return {
          ...shop,
          statement: {
            next: s.next,
            upcomingCents: s.upcomingCents,
            heldCents: s.heldCents,
            awaitingCents: s.awaitingCents,
            shortfallCents: s.shortfallCents,
            pending: s.pending,
            claims: s.claims
              .filter((c) =>
                [
                  "open",
                  "received",
                  "transit",
                  "dispute",
                  "review",
                  "unlinkedRefund",
                ].includes(c.status),
              )
              .map(({ order, status, amountCents, id }) => ({
                order,
                status,
                amountCents,
                id,
              })),
          },
        };
      } catch (error) {
        if ([401, 403].includes(error?.status)) throw error;
        return { ...shop, statement: null };
      }
    });
    return { asOf, simulation: true, rows };
  });
}
function shopStatement(
  store,
  token,
  shop,
  transfers,
  proofs,
  asOf,
  operator = false,
  inputs = null,
) {
  // An unshared dispute must protect its ticket too. Read only the current
  // state for the calculation. The seller's own inbox remains role-filtered.
  const statuses = store.db
    .prepare(`SELECT seller AS sellerId, offer_id AS offerId, topic, state, due_at AS dueAt,
     ${wasReferred} AS referred
    FROM support_events e WHERE order_id=? AND seller=? AND NOT EXISTS(
      SELECT 1 FROM support_events n WHERE n.order_id=e.order_id AND n.offer_id=e.offer_id
      AND n.version>e.version)`);
  const rows =
    inputs?.rows ??
    store.db
      .prepare(
        `SELECT o.id,o.body,p.company FROM portions p JOIN orders o ON o.id=p.order_id
     WHERE p.seller=? ORDER BY o.created DESC,o.id LIMIT 2001`,
      )
      .all(shop.seller);
  if (!inputs) ensure(rows.length <= 2000);
  // An isolated database that assigns an issuer on order creation must
  // retain its reader after a restart. Missing bindings are evidence gaps.
  if (rows.length && !store.testInvoicing)
    ensure(
      !store.db
        .prepare(
          "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='test_invoice_bindings'",
        )
        .get(),
    );
  const historyOnly =
    !store.testMailbox &&
    store.db
      .prepare(
        "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='withdrawals'",
      )
      .get();
  const sales = [],
    tasks = [];
  for (const row of rows) {
    ensure(row.company === shop.company);
    const body = JSON.parse(row.body);
    const cases =
      inputs && !row.support ? [] : statuses.all(row.id, shop.seller);
    const order = inputs
      ? inputs.read(row, body, cases)
      : operator
        ? store.reviewPortion(token, row.id, shop.seller)
        : store.order(token, row.id);
    const [part] = order.portions;
    ensure(
      order.portions.length === 1 &&
        part.sellerId === shop.seller &&
        part.company === shop.company,
    );
    if (part.references.invoice?.testIssuer) ensure(store.testInvoicing);
    // The commission and refund projections depend on the applied evidence,
    // even when an edited reference happens to leave the arithmetic intact.
    if (store.testInvoicing)
      assignedIssuer(
        store,
        row.id,
        shop.seller,
        shop.company,
        storedReferences(part),
        part.state,
      );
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
    if (historyOnly) {
      // Only enrich this transaction's private calculation. No change to
      // the public order API, sender configuration or acknowledgement rights.
      Object.assign(
        part,
        reconciliationWithdrawals(store, row.id, part, order.lines),
      );
      if (part.withdrawals && part.testReturnScan)
        Object.assign(part, readReturnScan(store, row.id, part, order.lines));
    }
    const fact = settlementOrder({ ...order, cases }, body, shop, proofs, asOf);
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
    const awaitingDispatch = [
      "reserved",
      "picked",
      "packed",
      "partially_shipped",
    ].includes(part.state);
    const paused = !!(
      part.returnNotice ||
      part.withdrawals?.entries.length ||
      part.returnReview ||
      order.payment.status !== "succeeded"
    );
    if (awaitingDispatch && !paused && fact.state !== "review") add("dispatch");
    if (["shipped", "invoiced"].includes(part.state)) add("documents");
    if (
      [part.shipment, ...(part.shipments ?? [])].some((p) =>
        ["attempted", "delay"].includes(p?.stage),
      )
    )
      add("delay");
    if (
      fact.state === "review" ||
      (awaitingDispatch && paused) ||
      fact.claims.some((c) => c.status === "review")
    )
      add("check");
  }
  const own = transfers.filter((t) => t.seller === shop.seller);
  let projection;
  try {
    projection = settlement({
      ...shop,
      asOf,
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
    if ((p.state === "review" || p.receiptReview) && !checked.has(p.order)) {
      checked.add(p.order);
      tasks.push({
        order: p.order,
        kind: "check",
        at: new Date(created.get(p.order)).toISOString(),
      });
    }
  }
  return { name: shop.name, summary: projection, tasks: tasks.reverse() };
}
