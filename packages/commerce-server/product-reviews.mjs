/** A buyer can attest receipt after simulated dispatch. This is separate from carrier evidence. */
import { randomUUID } from "node:crypto";
import {
  feedbackContent,
  moderateFeedback,
  publicFeedback,
} from "../markets/reviews.mjs";
import { fail } from "./commerce-errors.mjs";
export const feedbackTables = `
 CREATE TABLE IF NOT EXISTS product_reviews(
  id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES orders(id),offer_id TEXT NOT NULL,
  product TEXT NOT NULL,seller TEXT NOT NULL REFERENCES sellers(id),title TEXT NOT NULL,
  stars INTEGER NOT NULL CHECK(stars BETWEEN 1 AND 5),language TEXT NOT NULL,comment TEXT NOT NULL,
  submitted INTEGER NOT NULL,status TEXT NOT NULL CHECK(status IN ('pending','published','removed')),
  reason TEXT,reviewer TEXT REFERENCES users(id),decided INTEGER,UNIQUE(order_id,offer_id));
 CREATE INDEX IF NOT EXISTS publication_by_product ON product_reviews(status,product,submitted DESC);
`;
function record(row) {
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
    reason: row.reason,
    ...(row.decided != null
      ? { decidedAt: new Date(row.decided).toISOString() }
      : {}),
  };
}
export function buyerFeedback(db, orderId, lines, portions, payment) {
  const submitted = db
    .prepare(
      "SELECT * FROM product_reviews WHERE order_id=? ORDER BY submitted DESC,id",
    )
    .all(orderId)
    .map(record);
  const dispatched = new Set(
    portions
      .filter((p) =>
        [
          "shipped",
          "invoiced",
          "receipted",
          "return_requested",
          "returned",
          "credited",
          "refund_recorded",
        ].includes(p.state),
      )
      .map((p) => p.sellerId),
  );
  const eligible = ["succeeded", "refund_pending", "refunded"].includes(
    payment.status,
  )
    ? lines
        .filter(
          (l) =>
            dispatched.has(l.sellerId) &&
            !submitted.some((note) => note.offerId === l.offerId),
        )
        .map((l) => l.offerId)
    : [];
  return { submitted, eligible };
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
    store.audit(principal.owner, "feedback-submit", id, {
      orderId,
      offerId: line.offerId,
      receipt: "buyer-test-confirmation",
    });
    return record(
      store.db.prepare("SELECT * FROM product_reviews WHERE id=?").get(id),
    );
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
      `SELECT * FROM product_reviews ORDER BY (status='pending') DESC,submitted DESC,id LIMIT ? OFFSET ?`,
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
