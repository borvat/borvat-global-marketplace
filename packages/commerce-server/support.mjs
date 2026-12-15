/** A service-case event is not a stock movement, carrier claim, credit or refund. */
import {
  advance,
  caseForRole,
  isReferral,
  responseWarningMs,
} from "../markets/support.mjs";
import { fail } from "./commerce-errors.mjs";
export const supportTables = `
 CREATE TABLE IF NOT EXISTS support_events(
  order_id TEXT NOT NULL,offer_id TEXT NOT NULL,seller TEXT NOT NULL,
  version INTEGER NOT NULL CHECK(version>0),topic TEXT NOT NULL,
  state TEXT NOT NULL,due_at TEXT,actor TEXT REFERENCES users(id),
  role TEXT NOT NULL,action TEXT NOT NULL,language TEXT NOT NULL,
  message TEXT NOT NULL,created TEXT NOT NULL,
  PRIMARY KEY(order_id,offer_id,version),
  FOREIGN KEY(order_id,seller) REFERENCES portions(order_id,seller));
 CREATE INDEX IF NOT EXISTS support_by_seller ON support_events(seller,order_id,version);
 CREATE INDEX IF NOT EXISTS support_targets ON support_events(state,due_at,seller,order_id,offer_id,version) WHERE due_at IS NOT NULL;
 CREATE INDEX IF NOT EXISTS support_referrals ON support_events(order_id,offer_id,seller) WHERE role='admin' AND action='consult';
`;
export const wasReferred = `EXISTS(SELECT 1 FROM support_events q
  WHERE q.order_id=e.order_id AND q.offer_id=e.offer_id AND q.seller=e.seller
  AND q.role='admin' AND q.action='consult')`;

function timelines(db, orderId, scope, viewer) {
  const rows = db
    .prepare(
      `SELECT order_id,offer_id,seller,version,topic,state,due_at,role,action,language,message,created,actor
 FROM support_events WHERE order_id=? AND (? IS NULL OR seller=?) ORDER BY offer_id,version`,
    )
    .all(orderId, scope, scope);
  const items = new Map();
  const reviewedHere = new Set();
  for (const row of rows) {
    const item = items.get(row.offer_id) ?? {
      orderId,
      offerId: row.offer_id,
      sellerId: row.seller,
      topic: row.topic,
      events: [],
    };
    if (
      viewer?.role === "admin" &&
      viewer.user === row.actor &&
      (row.action === "accept" || row.action === "decline")
    )
      reviewedHere.add(row.offer_id);
    item.state = row.state;
    item.version = row.version;
    item.dueAt = row.due_at;
    item.events.push({
      action: row.action,
      role: row.role,
      message: row.message,
      language: row.language,
      at: row.created,
    });
    items.set(row.offer_id, item);
  }
  for (const item of items.values()) {
    // Older synthetic records went straight to the seller. Preserve the log,
    // but send any outstanding question to BORVAT until a new explicit referral.
    if (item.state === "waitingSeller" && !item.events.some(isReferral))
      item.state = "waitingPlatform";
    if (
      item.state === "waitingBuyer" &&
      item.events.at(-1)?.role === "seller"
    ) {
      // Old seller answers have no customer-safe reply or due date. Let
      // support write one, without exposing the historic text to the buyer.
      item.state = "waitingPlatform";
      item.dueAt = new Date(
        Date.parse(item.events.at(-1).at) + 48 * 3600000,
      ).toISOString();
    }
  }
  // Only the need for a different reviewer crosses the read boundary.
  // Keep historic actor identities, including the reviewer, out of conversations.
  if (viewer?.role === "admin") {
    for (const item of items.values()) {
      if (
        db.prepare("SELECT state FROM sellers WHERE id=?").get(item.sellerId)
          ?.state !== "approved"
      )
        item.sellerUnavailable = true;
      if (
        (item.state === "appealed" || item.state === "review") &&
        (viewer.seller === item.sellerId || reviewedHere.has(item.offerId))
      )
        item.needsAnotherReviewer = true;
    }
  }
  if (
    items.size &&
    viewer?.role === "seller" &&
    db.prepare("SELECT state FROM sellers WHERE id=?").get(viewer.seller)
      ?.state !== "approved"
  )
    for (const item of items.values()) item.sellerReadOnly = true;
  return [...items.values()];
}
export function casesForOrder(db, orderId, scope, viewer) {
  const role = viewer.role === "guest" ? "buyer" : viewer.role;
  return timelines(db, orderId, scope, viewer)
    .filter((c) => role !== "admin" || viewer.seller !== c.sellerId)
    .map((c) => caseForRole(c, role))
    .filter(Boolean);
}
export function updateCase(store, token, orderId, input) {
  return store.tx(() => {
    const user = store.require(token);
    const role = user.role === "guest" ? "buyer" : user.role;
    const order = store.order(token, orderId);
    const line = order.lines.find((l) => l.offerId === input?.offerId);
    if (!line) fail("NOT_FOUND", 404);
    if (
      role === "seller" &&
      (user.seller !== line.sellerId ||
        store.db
          .prepare("SELECT state FROM sellers WHERE id=?")
          .get(user.seller)?.state !== "approved")
    )
      fail("FORBIDDEN", 403);
    if (role === "admin" && user.seller === line.sellerId)
      fail("INDEPENDENT_REVIEW_REQUIRED", 403);
    const current = timelines(store.db, orderId, line.sellerId, user).find(
      (row) => row.offerId === line.offerId,
    );
    if (role === "seller" && !current?.events.some(isReferral))
      fail("CASE_ACTION_UNAVAILABLE", 409);
    if (role === "admin" && ["confirm", "revise"].includes(input.action)) {
      const reviewer = store.db
        .prepare(
          "SELECT actor FROM support_events WHERE order_id=? AND offer_id=? AND action IN ('accept','decline')",
        )
        .get(orderId, line.offerId);
      if (reviewer?.actor === user.user)
        fail("INDEPENDENT_REVIEW_REQUIRED", 403);
    }
    const result = advance(
      current,
      role,
      input,
      new Date(store.now()).toISOString(),
    );
    if (result.error)
      fail(
        result.error,
        ["INVALID_CASE", "WRITE_NEW_MESSAGE"].includes(result.error)
          ? 422
          : 409,
      );
    const { thread, replay } = result;
    if (replay) {
      const last = store.db
        .prepare(
          "SELECT actor FROM support_events WHERE order_id=? AND offer_id=? AND version=?",
        )
        .get(orderId, line.offerId, current.version);
      if (last?.actor !== (user.user ?? null)) fail("STALE_CASE", 409);
    } else {
      const e = thread.events.at(-1),
        version = thread.events.length;
      store.db
        .prepare(
          `INSERT INTO support_events(order_id,offer_id,seller,version,topic,state,due_at,actor,role,action,language,message,created)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .run(
          orderId,
          line.offerId,
          line.sellerId,
          version,
          thread.topic,
          thread.state,
          thread.dueAt,
          user.user ?? null,
          role,
          e.action,
          e.language,
          e.message,
          e.at,
        );
      store.audit(user.user ?? "buyer", "support-event", orderId, {
        offerId: line.offerId,
        seller: line.sellerId,
        action: e.action,
        state: thread.state,
        version,
      });
    }
    const visible = casesForOrder(store.db, orderId, line.sellerId, user).find(
      (c) => c.offerId === line.offerId,
    );
    if (!visible) fail("NOT_FOUND", 404);
    return visible;
  });
}

/** Counts are by conversation. Pages are by order. Rank the matching orders
 * before applying the limit, even if the oldest case is on a very old sale.
 * These are the existing 48-hour exercise targets, never legal deadlines. */
export function replyPage(store, principal, number, page, limit, includeRows) {
  const now = store.now();
  const asOf = new Date(now).toISOString();
  const soon = new Date(now + responseWarningMs).toISOString();
  const where = [
    "e.due_at IS NOT NULL",
    "NOT EXISTS(SELECT 1 FROM support_events n WHERE n.order_id=e.order_id AND n.offer_id=e.offer_id AND n.version>e.version)",
  ];
  const values = [];
  if (principal.role === "seller") {
    where.push(
      "e.state='waitingSeller'",
      wasReferred,
      "e.seller=?",
      "EXISTS(SELECT 1 FROM sellers s WHERE s.id=e.seller AND s.state='approved')",
    );
    values.push(principal.seller);
  } else if (principal.role === "admin") {
    where.push(
      `(e.state IN ('waitingPlatform','review','appealed') OR
        (e.state='waitingBuyer' AND e.role='seller') OR
        (e.state='waitingSeller' AND (NOT ${wasReferred} OR e.due_at<=? OR
        NOT EXISTS(SELECT 1 FROM sellers s WHERE s.id=e.seller AND s.state='approved'))))`,
      "e.seller IS NOT ?",
      `(e.state!='appealed' OR NOT EXISTS(
       SELECT 1 FROM support_events d WHERE d.order_id=e.order_id AND d.offer_id=e.offer_id
       AND d.action IN ('accept','decline') AND d.actor=?))`,
    );
    values.push(asOf, principal.seller ?? null, principal.user);
  } else return null;
  if (number) {
    where.push("instr(upper(e.order_id),upper(?))>0");
    values.push(number);
  }
  const source =
    principal.role === "admin"
      ? `(SELECT order_id,offer_id,seller,version,state,role,
       CASE WHEN state='waitingBuyer' AND role='seller'
         THEN strftime('%Y-%m-%dT%H:%M:%fZ',created,'+2 days') ELSE due_at END AS due_at
       FROM support_events)`
      : "support_events";
  const from = " FROM " + source + " e WHERE " + where.join(" AND ");
  const summary = store.db
    .prepare(
      `SELECT count(*) AS conversations,count(DISTINCT e.order_id) AS orders,
     count(*) FILTER(WHERE e.due_at<=?) AS overdue,
     count(*) FILTER(WHERE e.due_at>? AND e.due_at<=?) AS soon,
     min(e.due_at) AS firstDue` + from,
    )
    .get(asOf, asOf, soon, ...values);
  const pages = Math.max(1, Math.ceil(summary.orders / limit));
  const active = Math.min(page, pages);
  const rows = includeRows
    ? store.db
        .prepare(
          "SELECT e.order_id AS id" +
            from +
            " GROUP BY e.order_id ORDER BY min(e.due_at) ASC,e.order_id ASC LIMIT ? OFFSET ?",
        )
        .all(...values, limit, (active - 1) * limit)
    : [];
  return { summary: { asOf, ...summary }, pages, active, rows };
}
