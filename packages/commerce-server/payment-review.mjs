/** Manual investigation only. No button or review decision changes payments or releases stock. */
import { fail } from "./commerce-errors.mjs";
import { PaymentProviderError } from "./payment-provider.mjs";

export const reviewTables = `
  CREATE TABLE IF NOT EXISTS provider_event_receipts(
    event_id TEXT PRIMARY KEY, body_hash TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS payment_intent_times(
    order_id TEXT PRIMARY KEY REFERENCES orders(id), started_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS payment_reviews(
    event_id TEXT PRIMARY KEY REFERENCES payment_exceptions(event_id),
    reviewer TEXT NOT NULL REFERENCES users(id),
    state TEXT NOT NULL CHECK(state IN ('reviewing','escalated','verified')),
    updated_at INTEGER NOT NULL, evidence TEXT
  );
  CREATE INDEX IF NOT EXISTS payment_review_queue ON payment_exceptions(resolved,at,event_id);
`;

const joined = `SELECT e.*, r.reviewer,r.updated_at,r.state AS review_state,u.enabled AS reviewer_enabled
  FROM payment_exceptions e LEFT JOIN payment_reviews r ON e.event_id=r.event_id
  LEFT JOIN users u ON u.id=r.reviewer`;
const projection = (row, actor) => {
  const { reviewer_enabled, ...issue } = row;
  return {
    ...issue,
    mine: issue.reviewer === actor,
    canClaim: !issue.resolved && (!issue.reviewer || !reviewer_enabled),
    review_state: issue.review_state ?? (issue.resolved ? "verified" : "open"),
  };
};
export function paymentQueue(store, actor, requestedPage = 1) {
  const counts = store.db
    .prepare(
      "SELECT count(*) AS total,count(*) FILTER(WHERE resolved=0) AS open FROM payment_exceptions",
    )
    .get();
  const reviewPages = Math.max(1, Math.ceil(counts.total / 100));
  if (!Number.isSafeInteger(requestedPage) || requestedPage < 1)
    fail("INVALID_NUMBER");
  const reviewPage = Math.min(requestedPage, reviewPages);
  const rows = store.db
    .prepare(
      joined +
        ` ORDER BY e.resolved ASC, e.at DESC, e.event_id LIMIT 100 OFFSET ?`,
    )
    .all((reviewPage - 1) * 100);
  return {
    paymentExceptions: rows.map((r) => projection(r, actor)),
    openExceptionCount: counts.open,
    reviewPage,
    reviewPages,
  };
}

function eventForReview(store, token, eventId) {
  const actor = store.require(token, "admin").user;
  const row = store.db.prepare(joined + " WHERE e.event_id=?").get(eventId);
  if (!row) fail("NOT_FOUND", 404);
  return { actor, issue: projection(row, actor) };
}

const definitive = new Set(["failed", "cancelled", "succeeded", "refunded"]);
function checkLocal(store, issue) {
  const row = store.db
    .prepare(
      `SELECT p.*,o.body FROM payments p JOIN orders o ON p.order_id=o.id WHERE p.order_id=?`,
    )
    .get(issue.order_id);
  if (
    !row ||
    !definitive.has(row.status) ||
    row.reference !== issue.reference ||
    row.provider !== issue.provider ||
    JSON.parse(row.body).totalCents !== issue.amount ||
    !["INVALID_PAYMENT_TRANSITION", "PAID_LOCALLY_NOT_AT_PROVIDER"].includes(
      issue.kind,
    ) ||
    (issue.kind === "INVALID_PAYMENT_TRANSITION" && issue.status !== row.status)
  )
    fail("PAYMENT_REVIEW_UNRESOLVED", 409);
  return row.status;
}

export async function reviewPayment(
  store,
  token,
  { eventId, action },
  provider,
) {
  if (
    typeof eventId !== "string" ||
    !eventId ||
    eventId.length > 200 ||
    !["claim", "escalate", "verify"].includes(action)
  )
    fail("INVALID_ACTION");
  const ticket = eventForReview(store, token, eventId);
  if (ticket.issue.resolved) {
    if (action === "verify" && ticket.issue.mine) return ticket.issue;
    fail("PAYMENT_REVIEW_CLOSED", 409);
  }
  let check;
  if (action === "verify") {
    if (!ticket.issue.mine) fail("PAYMENT_REVIEW_OWNER_REQUIRED", 409);
    if (!provider || provider.name !== ticket.issue.provider)
      fail("PAYMENT_PROVIDER_NOT_CONFIGURED", 503);
    const expected = checkLocal(store, ticket.issue);
    let status;
    try {
      status = await provider.fetchStatus(ticket.issue.reference);
    } catch (e) {
      if (e instanceof PaymentProviderError)
        fail("PAYMENT_PROVIDER_UNAVAILABLE", 503);
      throw e;
    }
    if (
      !status ||
      status.reference !== ticket.issue.reference ||
      status.status !== expected ||
      status.amountCents !== ticket.issue.amount ||
      status.currency !== "EUR"
    )
      fail("PAYMENT_REVIEW_UNRESOLVED", 409);
    check = {
      provider: provider.name,
      reference: status.reference,
      status: status.status,
      amountCents: status.amountCents,
      currency: status.currency,
    };
  }
  return store.tx(() => {
    const { actor, issue } = eventForReview(store, token, eventId);
    if (issue.resolved) {
      if (action === "verify" && issue.mine) return issue;
      fail("PAYMENT_REVIEW_CLOSED", 409);
    }
    const now = store.now();
    if (action === "claim") {
      if (issue.mine) return issue;
      if (!issue.canClaim) fail("PAYMENT_REVIEW_ALREADY_ASSIGNED", 409);
      store.db
        .prepare(
          `INSERT INTO payment_reviews(event_id,reviewer,state,updated_at) VALUES (?,?,'reviewing',?)
       ON CONFLICT(event_id) DO UPDATE SET reviewer=excluded.reviewer, updated_at=excluded.updated_at`,
        )
        .run(eventId, actor, now);
    } else {
      if (!issue.mine || actor !== ticket.actor)
        fail("PAYMENT_REVIEW_OWNER_REQUIRED", 409);
      if (action === "escalate" && issue.review_state === "escalated")
        return issue;
      if (action === "verify") {
        if (checkLocal(store, issue) !== check.status)
          fail("PAYMENT_REVIEW_UNRESOLVED", 409);
        store.db
          .prepare("UPDATE payment_exceptions SET resolved=1 WHERE event_id=?")
          .run(eventId);
      }
      store.db
        .prepare(
          "UPDATE payment_reviews SET state=?,updated_at=?,evidence=? WHERE event_id=?",
        )
        .run(
          action === "verify" ? "verified" : "escalated",
          now,
          check ? JSON.stringify({ ...check, checkedAt: now }) : null,
          eventId,
        );
    }
    store.audit(actor, "payment-review-" + action, issue.order_id ?? eventId, {
      eventId,
      kind: issue.kind,
      ...(check
        ? {
            provider: check.provider,
            amount: check.amountCents,
            status: check.status,
          }
        : {}),
    });
    return eventForReview(store, token, eventId).issue;
  });
}
