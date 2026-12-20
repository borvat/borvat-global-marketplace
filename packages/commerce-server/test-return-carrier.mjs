/** Isolated return hand-in contract. An opaque, single-round reference is
 * provisioned in-process. No address, shipping label, amount or customer
 * identity is supplied to the fixture sender or accepted from a callback. */
import { randomBytes } from "node:crypto";
import { fail } from "./commerce-errors.mjs";
import { testCarrierVerifier } from "./test-carrier-transport.mjs";
import { handInFacts, verifyTicket } from "./test-return-scans.mjs";
import {
  readReferences,
  returnView,
  roundOf,
  changed,
} from "./return-series.mjs";
import { shipmentView } from "./test-shipments.mjs";
import { reconciliationWithdrawals } from "./withdrawal.mjs";

const scope = "test-return-carrier-v1";
const missing = () => fail("NOT_FOUND", 404);
const invalid = () => fail("INVALID_CARRIER_EVENT", 422);
const identifier = (v) => typeof v === "string" && /^[a-f0-9]{32}$/.test(v);

function parse(raw, now) {
  if (raw.length > 512) invalid();
  let msg;
  try {
    msg = JSON.parse(raw.toString("utf8"));
  } catch {
    invalid();
  }
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) invalid();
  const { event, ticket, kind, occurredAt } = msg;
  const data = { event, ticket, kind, occurredAt };
  if (
    !identifier(event) ||
    !identifier(ticket) ||
    kind !== "handIn" ||
    !Number.isSafeInteger(occurredAt) ||
    occurredAt <= 0 ||
    occurredAt > now ||
    !Buffer.from(JSON.stringify(data)).equals(raw)
  )
    invalid();
  return data;
}

function allowed(s) {
  if (
    s.testReturnScans?.scope !== "isolated-return-scan-v1" ||
    s.checkoutPolicy !== "separate" ||
    !s.testMailbox ||
    !s.testFees
  )
    fail("TEST_SCOPE_REQUIRED", 409);
}
function open(part) {
  if (
    !part.returnNotice ||
    part.returnReview ||
    part.references.return ||
    part.references.credit ||
    ["cancelled", "reservation_rejected", "refund_recorded"].includes(
      part.state,
    )
  )
    changed();
}

function enroll(s, token, id, input, bindings) {
  const actor = s.require(token, "admin");
  if (
    !input ||
    Object.keys(input).sort().join(",") !== "round,sellerId" ||
    typeof input.sellerId !== "string" ||
    !Number.isSafeInteger(input.round) ||
    input.round <= 0
  )
    fail("INVALID_RETURN_SCAN", 422);
  const { sellerId, round } = input;
  if (actor.seller === sellerId) fail("INDEPENDENT_REVIEW_REQUIRED", 403);
  const {
    portions: [part],
    lines,
    cancellationRequested,
    payment,
  } = s.reviewPortion(token, id, sellerId);
  if (
    round !== roundOf(part) ||
    !part.testReturnScan ||
    cancellationRequested ||
    payment.status !== "succeeded" ||
    !bindings.some(
      (b) => b.seller === sellerId && b.company === part.company,
    ) ||
    !s.db
      .prepare(
        "SELECT 1 FROM sellers WHERE id=? AND company=? AND state='approved'",
      )
      .get(sellerId, part.company)
  )
    changed();
  open(part);
  const existing = s.db
    .prepare(
      "SELECT ticket FROM test_return_bindings WHERE order_id=? AND seller=? AND round=?",
    )
    .get(id, sellerId, round);
  if (existing) return existing.ticket; // reviewPortion verified the entire binding
  if (part.testReturnScan.at !== null) fail("RETURN_ALREADY_OBSERVED", 409);
  const now = s.now();
  const { line, opened, deadline } = handInFacts(part, lines, now);
  if (now >= deadline) fail("RETURN_SCAN_REVIEW_REQUIRED", 409);
  const ticket = randomBytes(16).toString("hex");
  s.db
    .prepare(
      `INSERT INTO test_return_bindings
  (ticket,order_id,seller,company,round,offer,sku,pack,quantity,units,opened,bound,actor)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      ticket,
      id,
      sellerId,
      part.company,
      round,
      line.offerId,
      line.skuId,
      line.packQuantity,
      line.quantity,
      part.returnNotice.units,
      opened,
      now,
      actor.user,
    );
  s.audit(actor.user, "test-return-carrier-bound", id, {
    seller: sellerId,
    round,
  });
  return ticket;
}

// Read only this order's shop and its current notice. The carrier is not
// logged in as an employee and cannot select a shop or lookup buyer data.
function factsAt(s, ticket, at) {
  const { order_id: id, seller, company } = ticket;
  const row = s.db
    .prepare(
      `SELECT p.state,p.refs,n.offer_id,n.units,n.requested_at,
       json_extract(o.body,'$.lines') AS lines,
       json_extract(o.body,'$.checkoutPolicy') AS policy,
       json_extract(o.body,'$.deliveryRate') AS rate,
       json_extract(o.body,'$.shippingMethod') AS method,
       m.provider,m.status,l.cancel_requested
   FROM portions p JOIN orders o ON o.id=p.order_id
   JOIN return_notices n USING(order_id,seller)
   JOIN payments m USING(order_id) JOIN order_lifecycle l USING(order_id)
   WHERE p.order_id=? AND p.seller=? AND p.company=?`,
    )
    .get(id, seller, company);
  if (
    !row ||
    row.status !== "succeeded" ||
    row.cancel_requested ||
    row.policy !== "separate"
  )
    changed();
  const lines = JSON.parse(row.lines);
  if (
    !lines.length ||
    lines.some((l) => l.sellerId !== seller || l.company !== company)
  )
    changed();
  const part = {
    sellerId: seller,
    company,
    state: row.state,
    ...readReferences(JSON.parse(row.refs)),
    returnNotice: {
      sellerId: seller,
      offerId: row.offer_id,
      units: row.units,
      requestedAt: new Date(row.requested_at).toISOString(),
    },
  };
  // Later rounds also need the original invoiced delivery basis. Reuse the
  // same history check as the ordinary order view, without a checkout body.
  if (roundOf(part) !== ticket.round) changed();
  if (part.priorReturns) {
    const basis = {
      lines,
      shippingMethod: row.method,
      ...(row.rate !== null && { deliveryRate: JSON.parse(row.rate) }),
    };
    Object.assign(
      part,
      returnView(s.receivers[company], part, basis, row.provider, false),
    );
  }
  open(part);
  Object.assign(
    part,
    shipmentView(s, id, part, false, lines),
    reconciliationWithdrawals(s, id, part, lines),
  );
  return verifyTicket(ticket, part, lines, at);
}

function commit(s, owner, msg, now) {
  const { seller, company } = owner;
  const { event, ticket, occurredAt } = msg;
  const bound = s.db
    .prepare(
      `SELECT b.* FROM test_return_bindings b
   JOIN sellers a ON a.id=b.seller AND a.company=b.company AND a.state='approved'
   JOIN portions p USING(order_id,seller,company)
   WHERE b.ticket=? AND b.seller=? AND b.company=?`,
    )
    .get(ticket, seller, company);
  if (!bound) missing();
  const previous = s.db
    .prepare(
      "SELECT * FROM test_return_carrier_events WHERE ticket=? OR (seller=? AND event=?)",
    )
    .all(ticket, seller, event);
  if (previous.length) {
    const [first] = previous;
    if (
      previous.length === 1 &&
      first.ticket === ticket &&
      first.seller === seller &&
      first.event === event &&
      first.occurred === occurredAt
    )
      return { state: first.disposition, replay: true };
    s.audit("carrier:test", "test-return-carrier-conflict", bound.order_id, {
      seller,
      round: bound.round,
    });
    return { conflict: true };
  }
  if (occurredAt < bound.bound) fail("CARRIER_SEQUENCE_CONFLICT", 409);
  const { deadline, possessed } = factsAt(s, bound, occurredAt);
  if (!possessed) fail("RETURN_POSSESSION_REQUIRED", 409);
  const state = now >= deadline ? "review" : "transit";
  s.db
    .prepare(
      "INSERT INTO test_return_carrier_events(ticket,seller,event,occurred,reported,disposition) VALUES(?,?,?,?,?,?)",
    )
    .run(ticket, seller, event, occurredAt, now, state);
  s.audit("carrier:test", "test-return-carrier-observed", bound.order_id, {
    seller,
    round: bound.round,
    occurred: occurredAt,
    reported: now,
    state,
  });
  return { state, replay: false };
}

export function testReturnCarrier(s, keys) {
  allowed(s);
  const verify = testCarrierVerifier(s, keys, scope);
  const bindings = keys.map(({ seller, company }) => ({ seller, company }));
  return Object.freeze({
    enroll: (token, id, input) =>
      s.tx(() => {
        allowed(s);
        return enroll(s, token, id, input, bindings);
      }),
    port: Object.freeze({
      scope,
      receive(raw, signature) {
        const now = s.now();
        const owner = verify(raw, signature, now);
        const msg = parse(raw, now);
        const result = s.tx(() => {
          allowed(s);
          return commit(s, owner, msg, now);
        });
        if (result.conflict) fail("CARRIER_EVENT_CONFLICT", 409);
        return result;
      },
    }),
  });
}
