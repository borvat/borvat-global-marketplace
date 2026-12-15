/** Explicit test-only recovery for the narrow case of a charge reported
 * AFTER a confirmed cancellation of an expired, fully released reservation.
 * No sale took place. Never create a delivery, invoice, stock hold or credit.
 * Ordinary return credits continue through refunds.mjs. */
import { createHash } from "node:crypto";
import { fail } from "./commerce-errors.mjs";
import { factHash } from "./provider-events.mjs";
import { PaymentProviderError } from "./payment-provider.mjs";
import { testRefundAdapter } from "./refunds.mjs";
const digest = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const action = "expired-payment-refund";
const cancelledEvent = (id) => "expired-test-intent-" + id;
const conflict = () => fail("EXPIRED_PAYMENT_CHANGED", 409);
const pending = () => fail("PAYMENT_REVIEW_UNRESOLVED", 409);
function needSimulator(p) {
  if (
    p?.name !== "simulated" ||
    p.simulated !== true ||
    p.durableIdempotency !== true ||
    typeof p.decidePending !== "function"
  )
    fail("PAYMENT_PROVIDER_NOT_CONFIGURED", 503);
}
async function verified(provider, expected, status) {
  let v;
  try {
    v = await provider.fetchStatus(expected.reference);
  } catch (e) {
    if (e instanceof PaymentProviderError)
      fail("PAYMENT_PROVIDER_UNAVAILABLE", 503);
    throw e;
  }
  if (
    v?.status !== status ||
    v.amountCents !== expected.amountCents ||
    v.reference !== expected.reference ||
    v.currency !== "EUR"
  )
    pending();
  return v;
}

/** Only a terminal provider cancellation can release a pending intent. If a
 * capture wins, reconciliation retains the reservation and there is no release. */
export async function closeExpiredIntent(s, token, id, provider) {
  needSimulator(provider);
  const read = () => {
    const actor = s.require(token, "admin");
    const order = s.order(token, id);
    if (
      actor.seller ||
      order.payment.mode !== "provider:simulated" ||
      !order.payment.reference ||
      !["pending", "cancelled"].includes(order.payment.status) ||
      order.portions.length !== 1 ||
      !["reserved", "cancelled"].includes(order.portions[0].state) ||
      !(Date.parse(order.reservationExpiresAt) <= s.now()) ||
      s.db
        .prepare(
          "SELECT 1 FROM payment_exceptions WHERE order_id=? AND resolved=0",
        )
        .get(id)
    )
      pending();
    return {
      orderId: id,
      reference: order.payment.reference,
      amountCents: order.totalCents,
      currency: "EUR",
    };
  };
  const expected = read();
  let outcome;
  try {
    outcome = provider.decidePending(expected, "cancelled");
  } catch (e) {
    if (e instanceof PaymentProviderError)
      fail("PAYMENT_PROVIDER_UNAVAILABLE", 503);
    throw e;
  }
  if (outcome !== "cancelled") pending();
  const observed = await verified(provider, expected, "cancelled");
  if (digest(read()) !== digest(expected)) conflict();
  const { rawBody, headers } = provider.signedWebhook({
    eventId: cancelledEvent(id),
    orderId: id,
    ...observed,
  });
  const result = s.applyProviderWebhook(provider, rawBody, headers);
  if (!["applied", "duplicate"].includes(result.outcome)) pending();
  return s.cancelUnpaid(token, id, "reservation-expired");
}

const query = `SELECT e.*,r.state AS stage,r.reviewer,r.updated_at,r.evidence,
 l.expires,
 h.body_hash AS observed,k.body_hash AS cancellation,
 EXISTS(SELECT 1 FROM payment_exceptions x WHERE x.order_id=e.order_id AND x.event_id<>e.event_id
   AND (x.resolved=0 OR (x.kind=e.kind AND x.status=e.status AND x.reference=e.reference AND x.provider=e.provider))) AS others
 FROM payment_exceptions e
 JOIN payments p ON p.order_id=e.order_id JOIN orders o ON o.id=e.order_id
 JOIN order_lifecycle l ON l.order_id=e.order_id
 LEFT JOIN payment_reviews r ON r.event_id=e.event_id
 LEFT JOIN provider_event_receipts h ON h.event_id=e.event_id
 LEFT JOIN provider_event_receipts k ON k.event_id='expired-test-intent-'||e.order_id
 WHERE e.status='succeeded' AND e.kind='INVALID_PAYMENT_TRANSITION' AND e.provider='simulated'
 AND p.status='cancelled' AND p.provider=e.provider AND e.reference=p.reference
 AND e.amount=json_extract(o.body,'$.totalCents') AND l.reason='reservation-expired' AND l.cancel_requested=1`;

const expected = (r, status) =>
  factHash(
    {
      orderId: r.order_id,
      reference: r.reference,
      status,
      amountCents: r.amount,
      currency: "EUR",
    },
    "simulated",
  );
const keyFor = (r) => digest([action, r.order_id, r.reference]);
const commandFor = (db, r, company) =>
  db
    .prepare(
      "SELECT id,state,dispatches,result FROM channel_commands WHERE company=? AND operation=? AND source='borvat-test' AND external_key=?",
    )
    .get(company, action, keyFor(r));

function release(db, r) {
  if (
    !r ||
    r.others ||
    r.at < r.expires ||
    r.observed !== expected(r, "succeeded") ||
    r.cancellation !== expected(r, "cancelled")
  )
    return null;
  const portions = db
    .prepare("SELECT * FROM portions WHERE order_id=?")
    .all(r.order_id);
  const part = portions[0];
  if (portions.length !== 1 || part.state !== "cancelled") return null;
  const refs = JSON.parse(part.refs);
  if (!refs.reserve || !refs.cancel || Object.keys(refs).length !== 2)
    return null;
  const row = db
    .prepare(
      "SELECT id,result FROM channel_commands WHERE company=? AND operation='cancel' AND source='borvat-test' AND external_key=? AND state='completed'",
    )
    .get(part.company, r.order_id + ":" + part.seller + ":cancel");
  if (
    !row?.result ||
    digest(JSON.parse(row.result).native) !== digest(refs.cancel)
  )
    return null;
  const ack = db
    .prepare(
      "SELECT seq,at FROM audit WHERE resource=? AND action='native-reservation-released' AND json_extract(change,'$.command')=? AND json_extract(change,'$.seller')=?",
    )
    .get(r.order_id, row.id, part.seller);
  if (!ack || ack.at > r.at || ack.at < r.expires) return null;
  // Millisecond timestamps alone cannot order two events on a fast worker.
  // Require the audit entry for this exact issue after this release.
  const observed = db
    .prepare(
      `SELECT seq FROM audit WHERE resource=? AND action='payment-exception'
    AND actor='provider:simulated' AND json_extract(change,'$.issueId')=?
    AND json_extract(change,'$.eventId')=? AND json_extract(change,'$.reference')=?
    AND json_extract(change,'$.kind')=? AND json_extract(change,'$.status')=?
    ORDER BY seq LIMIT 1`,
    )
    .get(r.order_id, r.event_id, r.event_id, r.reference, r.kind, r.status);
  if (!observed || observed.seq <= ack.seq) return null;
  return {
    company: part.company,
    seller: part.seller,
    release: row.id,
    releasedSeq: ack.seq,
    observedSeq: observed.seq,
    at: ack.at,
  };
}
function evidence(db, r, basis) {
  if (!r.resolved || !basis || r.stage !== "verified" || !r.evidence)
    return false;
  const e = JSON.parse(r.evidence);
  const cmd = commandFor(db, r, basis.company);
  const proof = cmd?.result && JSON.parse(cmd.result).receipt;
  return !!(
    cmd?.state === "completed" &&
    e.kind === action &&
    e.command === cmd.id &&
    e.release === basis.release &&
    e.provider === "simulated" &&
    e.status === "refunded" &&
    e.amountCents === r.amount &&
    e.reference === r.reference &&
    e.currency === "EUR" &&
    proof?.reference === e.refund &&
    proof.paymentEvent === r.event_id &&
    proof.totalCents === r.amount &&
    proof.currency === "EUR" &&
    !!e.approvedBy &&
    e.approvedBy !== r.reviewer
  );
}
/** Buyer and seller read-back deliberately excludes charge and refund identifiers,
 * reviewer names, internal event IDs and records of another buyer's sale. */
export function expiredPaymentNotice(db, id) {
  const rows = db.prepare(query + " AND e.order_id=? LIMIT 2").all(id);
  if (!rows.length) return {};
  const r = rows[0],
    confirmed = rows.length === 1 && evidence(db, r, release(db, r));
  return {
    expiredCharge: {
      amountCents: r.amount,
      state: confirmed ? "confirmed" : "review",
    },
  };
}
function decision(s, token, eventId) {
  const principal = s.require(token, "admin");
  if (principal.seller) fail("FORBIDDEN", 403);
  const r = s.db.prepare(query + " AND e.event_id=?").get(eventId);
  if (!r) fail("NOT_FOUND", 404);
  const basis = release(s.db, r);
  const approved = evidence(s.db, r, basis);
  const actor = principal.user;
  const starter = r.reviewer;
  const cmd = basis && commandFor(s.db, r, basis.company);
  const independent = starter && actor !== starter;
  const step = approved
    ? "confirmed"
    : !basis || r.resolved
      ? "blocked"
      : r.stage !== "escalated"
        ? "investigate"
        : cmd
          ? "retry"
          : "ready";
  const revision = digest([
    eventId,
    r.observed,
    basis,
    starter,
    r.stage,
    r.updated_at,
    step,
    cmd?.id,
    cmd?.state,
    cmd?.dispatches,
  ]);
  return {
    basis,
    actor,
    r,
    view: {
      revision,
      step,
      order: r.order_id,
      eventId,
      amountCents: r.amount,
      observedAt: r.at,
      ...(basis && { releasedAt: basis.at }),
      canConfirm: !!independent && ["ready", "retry"].includes(step),
    },
  };
}
export function lateCases(s, token, events) {
  const actor = s.require(token, "admin");
  if (actor.seller) return [];
  return events.flatMap((e) => {
    if (
      e.kind !== "INVALID_PAYMENT_TRANSITION" ||
      e.status !== "succeeded" ||
      e.provider !== "simulated"
    )
      return [];
    if (!s.db.prepare(query + " AND e.event_id=?").get(e.event_id)) return [];
    return [decision(s, token, e.event_id).view];
  });
}

export async function settleExpired(s, token, provider, request) {
  s.require(token, "admin");
  needSimulator(provider);
  if (
    !request ||
    Object.keys(request).sort().join(",") !== "eventId,revision" ||
    typeof request.eventId !== "string" ||
    typeof request.revision !== "string"
  )
    fail("INVALID_ACTION_PAYLOAD", 422);
  const { eventId, revision } = request;
  const first = decision(s, token, eventId);
  const { basis, actor, r, view } = first;
  if (view.step === "confirmed") return view;
  if (view.revision !== revision) conflict();
  if (!basis || r.stage !== "escalated" || r.resolved) pending();
  if (!view.canConfirm) fail("INDEPENDENT_REVIEW_REQUIRED", 403);
  const recheck = () => {
    const current = decision(s, token, eventId);
    if (
      current.actor !== actor ||
      !current.view.canConfirm ||
      current.r.reviewer !== r.reviewer ||
      current.r.updated_at !== r.updated_at ||
      current.r.observed !== r.observed ||
      digest(current.basis) !== digest(basis)
    )
      conflict();
    return current;
  };
  const payload = {
    orderId: r.order_id,
    reference: r.reference,
    sellerId: basis.seller,
    currency: "EUR",
    amountCents: r.amount,
    totalCents: r.amount,
    paymentEvent: eventId,
    provider: "simulated",
    release: basis.release,
    reviewer: r.reviewer,
  };
  const job = s.journal.enqueue(s.worker, {
    company: basis.company,
    source: "borvat-test",
    operation: action,
    externalKey: keyFor(r),
    payload,
  });
  const result = await s.journal.run(
    s.worker,
    basis.company,
    job.id,
    testRefundAdapter(provider, recheck),
  );
  const receipt = result.result?.receipt;
  if (
    result.state !== "completed" ||
    !receipt ||
    receipt.paymentEvent !== eventId ||
    receipt.totalCents !== r.amount ||
    receipt.currency !== "EUR"
  )
    pending();
  // Even a previously completed journal command needs matching, current
  // provider evidence. An unknown result leaves the issue open for lookup.
  let known;
  try {
    known = await provider.fetchRefund(job.id);
  } catch (e) {
    if (e instanceof PaymentProviderError)
      fail("PAYMENT_PROVIDER_UNAVAILABLE", 503);
    throw e;
  }
  if (
    !known ||
    known.orderId !== r.order_id ||
    known.reference !== r.reference ||
    known.idempotencyKey !== job.id ||
    known.status !== "refunded" ||
    known.amountCents !== r.amount ||
    known.currency !== "EUR" ||
    known.refundReference !== receipt.reference ||
    !/^rf_[a-f0-9]{32}$/.test(known.refundReference)
  )
    pending();
  await verified(provider, payload, "refunded");
  return s.tx(() => {
    const current = decision(s, token, eventId);
    if (current.view.step === "confirmed") return current.view;
    recheck();
    if (
      s.db
        .prepare(
          "SELECT 1 FROM payment_reviews WHERE json_valid(evidence) AND json_extract(evidence,'$.refund')=?",
        )
        .get(receipt.reference)
    )
      conflict();
    const at = s.now();
    const proof = {
      kind: action,
      command: job.id,
      release: basis.release,
      reference: r.reference,
      amountCents: r.amount,
      currency: "EUR",
      provider: "simulated",
      status: "refunded",
      refund: receipt.reference,
      approvedBy: actor,
      checkedAt: at,
    };
    s.db
      .prepare(
        "UPDATE payment_reviews SET evidence=?,state='verified',updated_at=? WHERE event_id=?",
      )
      .run(JSON.stringify(proof), at, eventId);
    s.db
      .prepare("UPDATE payment_exceptions SET resolved=1 WHERE event_id=?")
      .run(eventId);
    s.audit(actor, action, r.order_id, {
      eventId,
      command: job.id,
      release: basis.release,
      reviewer: r.reviewer,
      amountCents: r.amount,
      seller: basis.seller,
    });
    const final = decision(s, token, eventId).view;
    if (final.step !== "confirmed") conflict();
    return final;
  });
}
