/** Simulated shipment evidence and a separate buyer receipt declaration. */
import { randomUUID } from "node:crypto";
import {
  feedbackContent,
  moderateFeedback,
  publicFeedback,
} from "../markets/reviews.mjs";
import { fail } from "./commerce-errors.mjs";
import { parcelHistory } from "./test-shipments.mjs";
export const feedbackTables = `
 CREATE TABLE IF NOT EXISTS product_reviews(
  id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES orders(id),offer_id TEXT NOT NULL,
  product TEXT NOT NULL,seller TEXT NOT NULL REFERENCES sellers(id),title TEXT NOT NULL,
  stars INTEGER NOT NULL CHECK(stars BETWEEN 1 AND 5),language TEXT NOT NULL,comment TEXT NOT NULL,
  submitted INTEGER NOT NULL,status TEXT NOT NULL CHECK(status IN ('pending','published','removed')),
  reason TEXT,reviewer TEXT REFERENCES users(id),decided INTEGER,UNIQUE(order_id,offer_id));
 CREATE INDEX IF NOT EXISTS publication_by_product ON product_reviews(status,product,submitted DESC);
 CREATE TABLE IF NOT EXISTS review_arrivals(
  review_id TEXT PRIMARY KEY REFERENCES product_reviews(id),
  parcel TEXT NOT NULL,version INTEGER NOT NULL,
  sequence INTEGER NOT NULL, parcels INTEGER NOT NULL CHECK(sequence BETWEEN 1 AND parcels),
  FOREIGN KEY(parcel,version) REFERENCES parcel_events(parcel,version));
`;
const records = `SELECT r.*,a.sequence,a.parcels,e.occurred_at AS delivered
  FROM product_reviews r LEFT JOIN review_arrivals a ON a.review_id=r.id
  LEFT JOIN ${parcelHistory} e ON e.parcel=a.parcel AND e.version=a.version
    AND e.order_id=r.order_id AND e.seller=r.seller AND e.stage='delivered'`;
function record(row) {
  if (row.sequence != null && row.delivered == null)
    fail("DISPATCH_EVIDENCE_INVALID", 502);
  return {
    id: row.id,
    orderId: row.order_id,
    offerId: row.offer_id,
    productId: row.product,
    title: row.title,
    stars: row.stars,
    language: row.language,
    comment: row.comment,
    submittedAt: new Date(row.submitted).toISOString(),
    status: row.status,
    ...(row.delivered != null && {
      arrival: {
        parcel: row.sequence,
        parcels: row.parcels,
        deliveredAt: new Date(row.delivered).toISOString(),
      },
    }),
    reason: row.reason,
    ...(row.decided != null
      ? { decidedAt: new Date(row.decided).toISOString() }
      : {}),
  };
}
// Confirm only the exact product the buyer received. The tracking history has
// already been checked against the delivery documents and quantities by
// shipmentView and parcelSummary. Use the earliest matching scan in event
// order, including when parcel two got there before parcel one.
const dispatched = [
  "shipped",
  "invoiced",
  "receipted",
  "return_requested",
  "returned",
  "credited",
  "refund_recorded",
];
export function buyerFeedback(db, orderId, lines, portions, payment) {
  const submitted = db
    .prepare(records + " WHERE r.order_id=? ORDER BY r.submitted DESC,r.id")
    .all(orderId)
    .map(record);
  if (!["succeeded", "refund_pending", "refunded"].includes(payment.status))
    return { submitted, eligible: [] };
  const eligible = new Set(),
    arrivals = new Map();
  const scans = db
    .prepare(
      "SELECT seller,parcel,stage FROM parcel_events WHERE order_id=? ORDER BY version",
    )
    .all(orderId);
  for (const part of portions) {
    const seller = part.sellerId,
      rows = scans.filter((x) => x.seller === seller);
    const tracked =
      Object.hasOwn(part, "shipment") ||
      part.shipments ||
      part.references.dispatch ||
      rows.length;
    const boxes = part.shipments ?? (part.shipment ? [part.shipment] : []);
    lines
      .filter((l) => l.sellerId === seller)
      .forEach(({ offerId }, index) => {
        if (submitted.some((r) => r.offerId === offerId)) return;
        // A test receiver without tracking still requires dispatch and the
        // buyer's separate confirmation. A lost receiver never unlocks a review.
        if (!tracked) {
          if (dispatched.includes(part.state)) eligible.add(offerId);
          return;
        }
        for (const row of rows) {
          if (row.stage !== "delivered") continue;
          const box = boxes.find(
            (b) => b.id === row.parcel && b.stage === "delivered",
          );
          if (
            !box ||
            box.receiptReview ||
            (part.shipments && !(box.packs[index] > 0))
          )
            continue;
          arrivals.set(offerId, {
            parcel: box.parcel ?? 1,
            parcels: box.parcels ?? 1,
            deliveredAt: box.events.at(-1).at,
          });
          eligible.add(offerId);
          break;
        }
      });
  }
  return {
    submitted,
    eligible: lines
      .filter((l) => eligible.has(l.offerId))
      .map((l) => l.offerId),
    ...(arrivals.size && { arrivals: Object.fromEntries(arrivals) }),
  };
}
function bindArrival(db, id, order, line, arrival) {
  const part = order.portions.find((p) => p.sellerId === line.sellerId);
  const box = part.shipments?.[arrival.parcel - 1] ?? part.shipment;
  if (!box || box.stage !== "delivered") fail("FEEDBACK_NOT_AVAILABLE", 409);
  const result = db
    .prepare(
      `INSERT INTO review_arrivals
    SELECT ?,parcel,version,?,? FROM ${parcelHistory}
    WHERE order_id=? AND seller=? AND parcel=? AND stage='delivered' AND occurred_at=?`,
    )
    .run(
      id,
      arrival.parcel,
      arrival.parcels,
      order.id,
      line.sellerId,
      box.id,
      Date.parse(arrival.deliveredAt),
    );
  if (result.changes !== 1) fail("FEEDBACK_NOT_AVAILABLE", 409);
}
export function writeReview(store, token, orderId, input) {
  const principal = store.require(token, "guest");
  const content = feedbackContent(input);
  if (!content || typeof input.offerId !== "string") fail("INVALID_FEEDBACK");
  return store.tx(() => {
    const order = store.order(token, orderId);
    const line = order.lines.find((l) => l.offerId === input.offerId);
    if (!line) fail("NOT_FOUND", 404);
    const old = order.feedback.submitted.find(
      (note) => note.offerId === line.offerId,
    );
    if (old) {
      if (Object.entries(content).some(([key, value]) => old[key] !== value))
        fail("FEEDBACK_ALREADY_SUBMITTED", 409);
      return old;
    }
    if (!order.feedback.eligible.includes(line.offerId))
      fail("FEEDBACK_NOT_AVAILABLE", 409);
    const id = "feedback-" + randomUUID();
    store.db
      .prepare(
        `INSERT INTO product_reviews(id,order_id,offer_id,product,seller,title,stars,language,comment,submitted,status)
   VALUES(?,?,?,?,?,?,?,?,?,?,'pending')`,
      )
      .run(
        id,
        order.id,
        line.offerId,
        line.productId,
        line.sellerId,
        line.title,
        content.stars,
        content.language,
        content.comment,
        store.now(),
      );
    const arrivals = order.feedback.arrivals;
    const arrival =
      arrivals && Object.hasOwn(arrivals, line.offerId)
        ? arrivals[line.offerId]
        : undefined;
    if (arrival) bindArrival(store.db, id, order, line, arrival);
    store.audit(principal.owner, "feedback-submit", id, {
      ...(arrival && { arrival }),
      orderId,
      offerId: line.offerId,
      receipt: "buyer-test-confirmation",
    });
    return record(store.db.prepare(records + " WHERE r.id=?").get(id));
  });
}
export function reviewQueue(db, page) {
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000)
    fail("INVALID_PAGE");
  const size = 20;
  const { total, pending } = db
    .prepare(
      "SELECT count(*) AS total,count(*) FILTER(WHERE status='pending') AS pending FROM product_reviews",
    )
    .get();
  const pages = Math.max(1, Math.ceil(total / size));
  page = Math.min(page, pages);
  const rows = db
    .prepare(
      records +
        " ORDER BY (r.status='pending') DESC,r.submitted DESC,r.id LIMIT ? OFFSET ?",
    )
    .all(size, (page - 1) * size);
  return { items: rows.map(record), pending, total, page, pages };
}
export function decideReview(store, token, { id, status, decision }) {
  const operator = store.require(token, "admin");
  if (typeof id !== "string") fail("INVALID_FEEDBACK");
  return store.tx(() => {
    const row = store.db
      .prepare("SELECT * FROM product_reviews WHERE id=?")
      .get(id);
    if (!row) fail("NOT_FOUND", 404);
    if (operator.seller === row.seller)
      fail("INDEPENDENT_REVIEW_REQUIRED", 403);
    if (row.status !== status) fail("STALE_FEEDBACK", 409);
    if (decision === "publish" && !feedbackContent({ ...row, received: true }))
      fail("INVALID_FEEDBACK", 422);
    const next = moderateFeedback(row.status, decision);
    if (!next) fail("INVALID_FEEDBACK_DECISION", 409);
    store.db
      .prepare(
        "UPDATE product_reviews SET status=?,reason=?,reviewer=?,decided=? WHERE id=?",
      )
      .run(next.status, next.reason, operator.user, store.now(), id);
    store.audit(operator.user, "feedback-decision", id, {
      before: status,
      ...next,
    });
    return { id, ...next };
  });
}
export function publishedReviews(db, offers) {
  const products = new Set(offers.map((o) => o.product));
  // Only the five latest comments travel with a product. Counts include all published reviews.
  const rows = db
    .prepare(
      `SELECT product AS productId,stars,comment,language,submitted,status,amount,totalStars
  FROM (SELECT *,row_number() OVER (PARTITION BY product ORDER BY submitted DESC,id) AS position,
   count(*) OVER(PARTITION BY product) AS amount,sum(stars) OVER(PARTITION BY product) AS totalStars
   FROM product_reviews WHERE status='published') WHERE position<=5 ORDER BY product,position`,
    )
    .all()
    .filter((r) => products.has(r.productId));
  const publicRows = publicFeedback(
    rows.map((r) => ({
      ...r,
      submittedAt: new Date(r.submitted).toISOString(),
    })),
  );
  for (const row of rows) {
    publicRows[row.productId].count = row.amount;
    publicRows[row.productId].sum = row.totalStars;
  }
  return publicRows;
}
