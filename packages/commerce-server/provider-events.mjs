/** Normalized provider facts enter exactly once. A changed retry remains a visible exception. */
import { createHash } from "node:crypto";
import { CommerceError, fail } from "./commerce-errors.mjs";
const hash = (fields) =>
  createHash("sha256").update(JSON.stringify(fields)).digest("hex");
const recoverable = new Set([
  "INVALID_PAYMENT_TRANSITION",
  "RESERVATION_NOT_CONFIRMED",
  "RESERVATION_EXPIRED",
  "ORDER_CANCELLATION_PENDING",
  "PAYMENT_AMOUNT_MISMATCH",
  "PAYMENT_REFERENCE_MISMATCH",
  "CREDIT_NOT_CONFIRMED",
]);

export function recordPaymentIssue(
  store,
  event,
  provider,
  kind,
  issueId = event.eventId,
) {
  const result = store.db
    .prepare(
      "INSERT OR IGNORE INTO payment_exceptions(event_id,order_id,kind,status,reference,amount,provider,at) VALUES (?,?,?,?,?,?,?,?)",
    )
    .run(
      issueId,
      event.orderId,
      kind,
      event.status,
      event.reference,
      event.amountCents,
      provider,
      store.now(),
    );
  if (result.changes)
    store.audit("provider:" + provider, "payment-exception", event.orderId, {
      kind,
      eventId: event.eventId,
      issueId,
      status: event.status,
      reference: event.reference,
    });
  return { outcome: "exception", kind };
}

export const factHash = (event, provider) =>
  hash([
    provider,
    event.orderId,
    event.reference,
    event.status,
    event.amountCents,
    event.currency,
  ]);

// Previous local databases kept order/status/reference for accepted events and the amount
// on the exception. Validate remaining historical fields before upgrading on a replay.
function replayMatches(store, event, provider) {
  const previous = store.db
    .prepare("SELECT * FROM payment_exceptions WHERE event_id=?")
    .get(event.eventId);
  if (previous)
    return (
      previous.order_id === event.orderId &&
      previous.provider === provider &&
      previous.status === event.status &&
      previous.reference === event.reference &&
      previous.amount === event.amountCents &&
      event.currency === "EUR"
    );
  const accepted = store.db
    .prepare(
      `SELECT e.order_id,e.status,e.body_hash,p.provider,o.body
    FROM payment_events e JOIN orders o ON o.id=e.order_id JOIN payments p ON p.order_id=e.order_id WHERE e.event_id=?`,
    )
    .get(event.eventId);
  if (!accepted) return null;
  // Original canonical object keys were alphabetical.
  const digest = hash({
    orderId: event.orderId,
    reference: event.reference,
    status: event.status,
  });
  return (
    accepted.body_hash === digest &&
    accepted.provider === provider &&
    event.amountCents === JSON.parse(accepted.body).totalCents &&
    event.currency === "EUR"
  );
}

export function ingestProviderEvent(store, event, provider) {
  const fingerprint = factHash(event, provider);
  const result = store.tx(() => {
    const receipt = store.db
      .prepare("SELECT body_hash FROM provider_event_receipts WHERE event_id=?")
      .get(event.eventId);
    const matches = receipt
      ? receipt.body_hash === fingerprint
      : replayMatches(store, event, provider);
    if (matches === false) {
      const key = "conflict-" + hash([event.eventId, fingerprint]);
      recordPaymentIssue(store, event, provider, "IDEMPOTENCY_CONFLICT", key);
      return { outcome: "conflict" };
    }
    if (!receipt)
      store.db
        .prepare(
          "INSERT INTO provider_event_receipts(event_id,body_hash) VALUES (?,?)",
        )
        .run(event.eventId, fingerprint);
    if (matches) return { outcome: "duplicate" };
    if (!store.db.prepare("SELECT 1 FROM orders WHERE id=?").get(event.orderId))
      return recordPaymentIssue(store, event, provider, "UNKNOWN_ORDER");
    try {
      const change = store.applyPaymentEvent(event.orderId, {
        ...event,
        actor: "provider:" + provider,
        action: "provider-payment",
        provider,
        strictReference: true,
      });
      return { outcome: change.duplicate ? "duplicate" : "applied" };
    } catch (error) {
      if (error instanceof CommerceError && recoverable.has(error.message))
        return recordPaymentIssue(store, event, provider, error.message);
      throw error;
    }
  });
  // Commit the discrepancy before reporting the conflicting identity to the caller.
  if (result.outcome === "conflict") fail("IDEMPOTENCY_CONFLICT", 409);
  return result;
}
