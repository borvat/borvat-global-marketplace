/** Operator read-back of previously recorded test fulfilment commands.
 * Reservation cancellation has its own lifecycle. Payment disagreements
 * belong to payment review. Never send new instructions from this screen. */
import { canonical, hash } from "./store.mjs";
import { fail } from "./commerce-errors.mjs";
import { refundKey, refundCredit } from "./refunds.mjs";

const PAGE_SIZE = 10;
const unresolved = `
 FROM channel_commands c
 JOIN portions p ON p.company=c.company AND p.order_id=json_extract(c.envelope,'$.payload.orderId')
   AND p.seller=json_extract(c.envelope,'$.payload.sellerId')
 JOIN sellers s ON s.id=p.seller AND s.company=p.company
 JOIN order_lifecycle l ON l.order_id=p.order_id
 WHERE c.source='borvat-test' AND c.operation IN
   ('pick','pack','ship','invoice','receipt','return','inspect','credit','refund','provider-refund')
 AND NOT EXISTS(
   SELECT 1 FROM audit a WHERE json_valid(a.change) AND a.action=c.operation AND
     json_extract(a.change,'$.command')=c.id AND a.resource=p.order_id AND json_extract(a.change,'$.seller')=p.seller
 )`;
const fields = `SELECT c.*, p.seller,p.order_id,p.state AS step,p.refs,s.name AS shop,
 l.cancel_requested,s.state AS seller_state,
 EXISTS(SELECT 1 FROM payment_exceptions e WHERE e.order_id=p.order_id AND e.resolved=0) AS disputed,
 (SELECT max(a.seq) FROM audit a WHERE a.action='command-check' AND a.resource=c.id) AS last_check`;
const byId = (store, id) =>
  store.db.prepare(fields + unresolved + " AND c.id=?").get(id);
const conflict = () => fail("COMMAND_REVIEW_CHANGED", 409);

function describe(store, row, provider) {
  const event = JSON.parse(row.envelope),
    payload = event.payload,
    refs = JSON.parse(row.refs);
  const action = row.operation,
    providerCase = action === "provider-refund";
  const round = providerCase
    ? (refs.priorReturns?.length ?? 0) + 1
    : (payload.returnRound ?? 1);
  const ordinal = payload.batch?.parcel ?? round;
  const expected = providerCase
    ? refundKey(row.order_id, row.seller, round)
    : [
        row.order_id,
        row.seller,
        action,
        ...(ordinal > 1 ? [ordinal] : []),
      ].join(":");
  const key = hash(canonical([row.company, row.source, action, expected]));
  const contract = store.receivers[row.company];
  const known =
    Number.isSafeInteger(round) &&
    round > 0 &&
    row.external_key === expected &&
    row.id === key &&
    event.mode === "test" &&
    event.company_id === row.company &&
    event.operation === action &&
    event.command_id === key &&
    event.idempotency_key === key &&
    event.external_key === expected &&
    event.source === row.source &&
    hash(canonical(payload)) === row.payload_hash &&
    (!providerCase || payload.creditReference === refs.credit?.reference);
  const blocked =
    !known ||
    row.cancel_requested ||
    row.disputed ||
    row.seller_state !== "approved" ||
    !contract?.durableIdempotency ||
    !contract.lookup ||
    (providerCase &&
      (!provider?.simulated ||
        !provider.durableIdempotency ||
        provider.name !== "simulated"));
  const state =
    row.state === "rejected"
      ? "rejected"
      : blocked
        ? "review"
        : row.lease_until > store.now()
          ? "busy"
          : row.state === "completed"
            ? "recorded"
            : row.dispatches === 0
              ? "not_sent"
              : "unknown";
  const canCheck = ["unknown", "recorded"].includes(state);
  const revision = hash(
    canonical([
      row.id,
      state,
      row.updated_at,
      row.dispatches,
      row.last_check,
      row.step,
      row.refs,
      row.state,
      row.payload_hash,
    ]),
  );
  const item =
    action === "return"
      ? payload
      : action === "inspect"
        ? payload.references?.return
        : undefined;
  const amount = providerCase
    ? payload.amountCents
    : action === "refund"
      ? payload.references?.credit?.totalCents
      : action === "receipt"
        ? payload.references?.invoice?.totalCents
        : undefined;
  return {
    id: row.id,
    revision,
    order: row.order_id,
    seller: row.seller,
    shop: row.shop,
    operation: action,
    state,
    attempts: row.dispatches,
    canCheck,
    updatedAt: new Date(row.updated_at).toISOString(),
    ...(["return", "inspect", "credit", "refund", "provider-refund"].includes(
      action,
    ) && { round }),
    ...(known &&
      payload.batch && {
        parcel: payload.batch.parcel,
        parcels: payload.batch.parcels,
      }),
    ...(known && item && { sku: item.lineId, units: item.quantity }),
    ...(known && action === "inspect" && { disposition: payload.disposition }),
    ...(known &&
      Number.isSafeInteger(amount) &&
      amount > 0 && { amountCents: amount }),
  };
}
export function commandReview(store, token, page = 1, provider) {
  store.require(token, "admin");
  if (!Number.isSafeInteger(page) || page < 1)
    fail("INVALID_COMMAND_REVIEW", 422);
  return store.tx(() => {
    const { total } = store.db
      .prepare("SELECT count(*) AS total" + unresolved)
      .get();
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE)),
      active = Math.min(page, pages);
    const rows = store.db
      .prepare(
        fields +
          unresolved +
          " ORDER BY c.updated_at ASC,c.id ASC LIMIT ? OFFSET ?",
      )
      .all(PAGE_SIZE, (active - 1) * PAGE_SIZE);
    return {
      page: active,
      pages,
      total,
      entries: rows.map((r) => describe(store, r, provider)),
    };
  });
}

export async function checkCommand(store, token, input, provider) {
  store.require(token, "admin");
  if (
    !input ||
    Object.keys(input).sort().join(",") !== "id,revision" ||
    ![input.id, input.revision].every(
      (x) => typeof x === "string" && /^[a-f0-9]{64}$/.test(x),
    )
  )
    fail("INVALID_COMMAND_REVIEW", 422);
  const { entry, payload } = store.tx(() => {
    const actor = store.require(token, "admin");
    const row = byId(store, input.id);
    if (!row) conflict();
    const entry = describe(store, row, provider);
    if (entry.revision !== input.revision || !entry.canCheck) conflict();
    store.audit(actor.user, "command-check", entry.id, {
      order: entry.order,
      seller: entry.seller,
      operation: entry.operation,
      state: entry.state,
    });
    return { entry, payload: JSON.parse(row.envelope).payload };
  });
  const { order, seller, operation, round = 1, id } = entry;
  let outcome = "pending",
    failure;
  try {
    if (operation === "provider-refund") {
      await refundCredit(
        store,
        token,
        order,
        { sellerId: seller, round },
        provider,
        id,
      );
    } else {
      const data = Object.fromEntries(
        ["quantity", "lineId", "reason", "disposition"]
          .filter((k) => Object.hasOwn(payload, k))
          .map((k) => [k, payload[k]]),
      );
      if (payload.batch) {
        data.parcel = payload.batch.parcel;
        data.parcels = payload.batch.parcels;
      }
      await store.executePortion(
        token,
        order,
        seller,
        operation,
        data,
        operation,
        round,
        id,
      );
    }
  } catch (error) {
    if (error?.message !== "REFUND_CHECK_REQUIRED") failure = error;
  }
  // A receiver reply alone is insufficient. The same command must have
  // reached the order's own application transaction and audit trail.
  store.tx(() => {
    const actor = store.require(token, "admin");
    const row = byId(store, id);
    if (!row) {
      if (
        !store.db
          .prepare(
            "SELECT 1 FROM audit WHERE json_valid(change) AND action=? AND resource=? AND json_extract(change,'$.command')=? AND json_extract(change,'$.seller')=?",
          )
          .get(operation, order, id, seller)
      )
        conflict();
      outcome = "applied";
    } else {
      if (failure || row.state === "rejected" || row.state === "completed")
        outcome = "review";
    }
    store.audit(actor.user, "command-result", id, {
      order,
      seller,
      operation,
      outcome,
    });
  });
  if (failure) throw failure;
  return { outcome, order, seller, operation };
}
