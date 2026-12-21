/** Restricted inputs for the paged rehearsal. Runs synchronously inside
 * one seller-authorized SQLite transaction. Share the existing parcel,
 * return, document and fee validators, but never construct a buyer view. */
import {
  statementPartsLimit,
  statementPageSize,
} from "../markets/statement-pages.mjs";
import { readReferences, returnView } from "./return-series.mjs";
import { parcelSummary } from "./dispatch.mjs";
import { statementShipments } from "./test-shipments.mjs";
import { sellerStatement } from "./seller-statement.mjs";
import { reconciliationWithdrawals } from "./withdrawal.mjs";
import { readReturnScan } from "./test-return-scans.mjs";
import { fail } from "./commerce-errors.mjs";

const missing = () => fail("SETTLEMENT_REVIEW_REQUIRED", 409);
export function statementInputs(store, token, shop, at) {
  const actor = store.require(token, "seller");
  if (
    actor.seller !== shop.seller ||
    !store.db.isTransaction ||
    store.checkoutPolicy !== "separate" ||
    !store.testMailbox ||
    !store.testFees ||
    !store.db
      .prepare(
        "SELECT 1 FROM sellers WHERE id=? AND company=? AND state='approved'",
      )
      .get(shop.seller, shop.company)
  )
    fail("FORBIDDEN", 403);

  // The portion is the starting set. A missing payment or lifecycle row
  // must be detected, never excluded by an inner join or paid-only filter.
  const rows = store.db
    .prepare(
      `SELECT p.order_id AS id,p.company,p.state,p.refs,
      o.created,json_remove(o.body,'$.checkout','$.buyerContact') AS body,
      m.status,m.provider,l.cancel_requested,l.expires,
      n.offer_id,n.units,n.requested_at,n.seen_at,
      EXISTS(SELECT 1 FROM withdrawals w WHERE w.order_id=p.order_id AND w.seller=p.seller) AS withdrawn,
      EXISTS(SELECT 1 FROM test_return_scans r WHERE r.order_id=p.order_id AND r.seller=p.seller)
       OR EXISTS(SELECT 1 FROM test_return_bindings b WHERE b.order_id=p.order_id AND b.seller=p.seller) AS hand_in,
      EXISTS(SELECT 1 FROM support_events e WHERE e.order_id=p.order_id AND e.seller=p.seller) AS support,
      EXISTS(SELECT 1 FROM payment_exceptions x WHERE x.order_id=p.order_id AND x.resolved=0) AS pending
    FROM portions p
    LEFT JOIN orders o ON o.id=p.order_id
    LEFT JOIN payments m ON m.order_id=p.order_id
    LEFT JOIN order_lifecycle l ON l.order_id=p.order_id
    LEFT JOIN return_notices n ON n.order_id=p.order_id AND n.seller=p.seller
    WHERE p.seller=? ORDER BY o.created DESC,p.order_id LIMIT ?`,
    )
    .all(shop.seller, statementPartsLimit + 1);
  if (rows.length > statementPartsLimit) missing();
  // Cache only prepared SQL within this transaction. No values, sessions,
  // customer details or caller-supplied SQL survive the call.
  const compiled = new Map();
  const context = {
    db: {
      prepare(sql) {
        if (!compiled.has(sql)) compiled.set(sql, store.db.prepare(sql));
        return compiled.get(sql);
      },
    },
    now: () => at,
    receivers: store.receivers,
    testReturnScans: store.testReturnScans,
  };
  let timeline;
  let next = 0;
  function read(row, body, cases) {
    const { id, company, status, provider } = row;
    const sellerId = shop.seller;
    const { lines } = body ?? {};
    if (
      !status ||
      row.cancel_requested == null ||
      !Number.isSafeInteger(row.expires) ||
      !Number.isSafeInteger(row.created) ||
      company !== shop.company ||
      !lines?.length ||
      !lines.every(
        (line) => line.sellerId === sellerId && line.company === company,
      )
    )
      missing();
    if (rows[next] !== row) missing();
    if (next % statementPageSize === 0)
      timeline = statementShipments(
        context,
        shop,
        rows.slice(next, next + statementPageSize).map((r) => r.id),
      );
    next++;
    const part = {
      sellerId,
      company,
      state: row.state,
      ...readReferences(JSON.parse(row.refs)),
      ...(row.offer_id !== null && {
        returnNotice: {
          sellerId,
          offerId: row.offer_id,
          units: row.units,
          requestedAt: new Date(row.requested_at).toISOString(),
          ...(row.seen_at !== null && {
            seenAt: new Date(row.seen_at).toISOString(),
          }),
        },
      }),
    };
    const payment = { status, pendingReview: !!row.pending };
    const tracked = {
      ...part,
      ...(row.withdrawn && reconciliationWithdrawals(context, id, part, lines)),
      ...timeline(id, part, lines),
    };
    // These validate the original invoice assignment and the exact batch
    // history even though neither document is part of the statement.
    store.testInvoicing?.documents(id, tracked);
    parcelSummary(
      context,
      id,
      tracked,
      lines,
      !row.pending && !row.cancel_requested,
      payment,
    );
    const portion = {
      ...tracked,
      ...((row.hand_in || part.returnNotice) &&
        readReturnScan(context, id, tracked, lines)),
      ...returnView(context.receivers[company], tracked, body, provider, true),
      ...sellerStatement(body, tracked, payment, provider),
    };
    return {
      id,
      createdAt: new Date(row.created).toISOString(),
      cancellationRequested: !!row.cancel_requested,
      lines,
      portions: [portion],
      payment: {
        status,
        mode: provider ? "provider:" + provider : "simulator-no-provider",
      },
      cases: cases.filter((c) => c.referred),
    };
  }
  return { rows, read };
}
