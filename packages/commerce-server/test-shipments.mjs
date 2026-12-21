/** Synthetic tracking timeline. No carrier labels, external tracking numbers or inventory writes. */
import { createHash } from "node:crypto";
import { fail } from "./commerce-errors.mjs";
import {
  carrierTables,
  carrierState,
  batchCarrierStates,
  parcelHistory,
} from "./carrier-evidence.mjs";
export { parcelHistory };
export const shipmentTables = `
CREATE TABLE IF NOT EXISTS parcel_events(
 order_id TEXT NOT NULL, seller TEXT NOT NULL, parcel TEXT NOT NULL, version INTEGER NOT NULL CHECK(version>0),
 stage TEXT NOT NULL, units INTEGER NOT NULL CHECK(units>0), recorded_at INTEGER NOT NULL, actor TEXT REFERENCES users(id),
 PRIMARY KEY(order_id,seller,version),UNIQUE(parcel,version),
 FOREIGN KEY(order_id,seller) REFERENCES portions(order_id,seller));
CREATE INDEX IF NOT EXISTS parcel_scope ON parcel_events(seller,order_id,version);
CREATE TABLE IF NOT EXISTS test_late_handovers(
 order_id TEXT NOT NULL, seller TEXT NOT NULL, version INTEGER NOT NULL,
 handed_at INTEGER NOT NULL, parcel TEXT NOT NULL UNIQUE,
 PRIMARY KEY(order_id,seller,version),
 FOREIGN KEY(order_id,seller,version) REFERENCES parcel_events(order_id,seller,version));
${carrierTables}
`;
const next = {
  announced: ["collected", "delay"],
  collected: ["transit", "delay"],
  delay: ["resumed"],
  resumed: ["out"],
  transit: ["out", "delay"],
  // Reaching a collection point is not customer receipt. The final delivered
  // event represents physical handover at the door or collection by the customer.
  out: ["delivered", "attempted", "pickup"],
  pickup: ["delivered"],
  attempted: ["redelivery"],
  redelivery: ["delivered"],
  delivered: [],
};
export const SHIPMENT_CONTRACT = "test-parcel-events-v1";

function tracking(orderId, sellerId, reference) {
  return (
    "TEST-" +
    createHash("sha256")
      .update(JSON.stringify([orderId, sellerId, reference]))
      .digest("hex")
      .slice(0, 14)
      .toUpperCase()
  );
}
// The existing version column is a log position per order and seller. Its
// values remain monotonic, while each buyer-facing parcel has its own cursor.
export const parcelPosition = (store, order, seller) =>
  store.db
    .prepare(
      "SELECT COALESCE(max(version),0)+1 AS n FROM parcel_events WHERE order_id=? AND seller=?",
    )
    .get(order, seller).n;
export function announceParcel(store, payload, native) {
  if (typeof native.reference !== "string" || !native.reference)
    fail("NATIVE_EVIDENCE_MISSING", 502);
  const { orderId, sellerId, lines, batch } = payload;
  const parcel = tracking(orderId, sellerId, native.reference);
  const units = lines.reduce(
    (n, l, i) => n + l.packQuantity * (batch?.packs[i] ?? l.quantity),
    0,
  );
  store.db
    .prepare("INSERT INTO parcel_events VALUES(?,?,?,?,'announced',?,?,NULL)")
    .run(
      orderId,
      sellerId,
      parcel,
      parcelPosition(store, orderId, sellerId),
      units,
      store.now(),
    );
}

export function shipmentView(store, orderId, part, admin, lines) {
  if (store.receivers[part.company]?.shipmentContract !== SHIPMENT_CONTRACT)
    return {};
  const rows = store.db
    .prepare(
      `SELECT p.* FROM ${parcelHistory} p
       WHERE p.order_id=? AND p.seller=? ORDER BY p.version`,
    )
    .all(orderId, part.sellerId);
  const inbox = carrierState(store.db, orderId, part.sellerId);
  return verifiedShipments(orderId, part, admin, lines, rows, inbox);
}

// Bound each read by order IDs under the same approved seller snapshot.
// The grouped path must use the exact same timeline and pack validation.
export function statementShipments(store, shop, orders) {
  if (store.receivers[shop.company]?.shipmentContract !== SHIPMENT_CONTRACT)
    return () => ({});
  const scope = new Set(orders);
  const batch = JSON.stringify(orders);
  const rows = store.db
    .prepare(
      `SELECT p.* FROM ${parcelHistory} p
    WHERE p.seller=? AND p.order_id IN (SELECT value FROM json_each(?))
    ORDER BY p.order_id,p.version`,
    )
    .all(shop.seller, batch);
  const history = Map.groupBy(rows, (row) => row.order_id);
  const state = batchCarrierStates(store.db, shop.seller, batch);
  return (orderId, part, lines) => {
    if (
      part.company !== shop.company ||
      part.sellerId !== shop.seller ||
      !scope.has(orderId)
    )
      fail("DISPATCH_EVIDENCE_INVALID", 502);
    return verifiedShipments(
      orderId,
      part,
      false,
      lines,
      history.get(orderId) ?? [],
      state.get(orderId) ?? new Map(),
    );
  };
}
function verifiedShipments(orderId, part, admin, lines, rows, inbox) {
  const returned = [
    "return_requested",
    "returned",
    "credited",
    "refund_recorded",
  ].includes(part.state);
  const logs = new Map();
  for (const [i, r] of rows.entries()) {
    if (r.version !== i + 1) fail("DISPATCH_EVIDENCE_INVALID", 502);
    const log = logs.get(r.parcel) ?? [];
    log.push(r);
    logs.set(r.parcel, log);
  }
  const split = part.references.dispatch;
  const ships = split?.batches.filter((row) => row.ship);
  if ((ships && ships.length !== logs.size) || (!split && logs.size > 1))
    fail("DISPATCH_EVIDENCE_INVALID", 502);
  const parcels = Array.from(logs, ([parcel, events], i) => {
    const current = events.at(-1);
    const pending = inbox.get(parcel);
    if (pending && pending.company !== part.company)
      fail("DISPATCH_EVIDENCE_INVALID", 502);
    const reference = ships
      ? ships[i].ship.reference
      : part.references.ship?.reference;
    if (!reference || tracking(orderId, part.sellerId, reference) !== parcel)
      fail("DISPATCH_EVIDENCE_INVALID", 502);
    const units = lines.reduce(
      (n, l, j) =>
        n + l.packQuantity * (ships?.[i].ship.batch.packs[j] ?? l.quantity),
      0,
    );
    const expected =
      current.units === units &&
      events.every(
        (row, i) =>
          row.units === current.units &&
          (row.scan === null
            ? i === 0 || row.actor !== null
            : row.actor === null &&
              row.handed_at === null &&
              row.scan_company === part.company &&
              row.original_report <= row.recorded_at &&
              row.original_at >= events[i - 1]?.occurred_at &&
              row.occurred_at <= row.reported_at &&
              ((row.method === "ready" && row.stage === "pickup") ||
                (["home", "collection"].includes(row.method) &&
                  row.stage === "delivered"))) &&
          (row.handed_at === null ||
            (i > 0 &&
              row.stage === "delivered" &&
              row.proof === row.parcel &&
              Number.isSafeInteger(row.handed_at) &&
              row.handed_at >= events[i - 1].recorded_at &&
              row.handed_at <= row.recorded_at)) &&
          (i
            ? row.recorded_at >= events[i - 1].recorded_at &&
              row.occurred_at >= events[i - 1].occurred_at &&
              next[events[i - 1].stage]?.includes(row.stage)
            : row.stage === "announced"),
      );
    if (!expected) fail("DISPATCH_EVIDENCE_INVALID", 502);
    return {
      id: parcel,
      stage: current.stage,
      version: events.length,
      units: current.units,
      ...(ships && {
        parcel: i + 1,
        parcels: split.parcels,
        packs: ships[i].ship.batch.packs,
      }),
      events: events.map((r) => ({
        stage: r.stage,
        at: new Date(r.occurred_at).toISOString(),
        ...(r.method && { method: r.method }),
        ...(r.revision !== null && {
          correctedFrom: new Date(r.original_at).toISOString(),
        }),
        ...((r.handed_at !== null || r.reported_at !== r.occurred_at) && {
          reportedAt: new Date(r.reported_at).toISOString(),
        }),
      })),
      ...(pending?.review && {
        receiptReview: true,
        reviewStarted: pending.review,
      }),
      ...(pending?.waiting && { awaitingEvidence: true }),
      next: admin && !returned && !pending ? next[current.stage] : [],
    };
  });
  return split ? { shipments: parcels } : { shipment: parcels[0] };
}
export function simulateParcel(store, token, orderId, input) {
  return appendEvent(store, token, orderId, input);
}
// Fixture-only carrier feed. Browser input cannot supply a handover clock.
// Preserve the ingestion timestamp and the time the customer actually got it.
export function simulateLateHandover(store, token, orderId, input, handedAt) {
  if (
    !store.testMailbox ||
    !store.testFees ||
    store.checkoutPolicy !== "separate"
  )
    fail("TEST_SCOPE_REQUIRED", 409);
  if (!Number.isSafeInteger(handedAt) || input.stage !== "delivered")
    fail("INVALID_PARCEL");
  return appendEvent(store, token, orderId, input, handedAt);
}
function appendEvent(
  store,
  token,
  orderId,
  { parcel, stage, version, sellerId, ...other },
  handedAt,
) {
  const actor = store.require(token, "admin");
  if (
    Object.keys(other).length ||
    typeof sellerId !== "string" ||
    typeof parcel !== "string" ||
    typeof stage !== "string" ||
    !Number.isSafeInteger(version) ||
    version < 1
  )
    fail("INVALID_PARCEL");
  return store.tx(() => {
    const order = store.order(token, orderId);
    const part = order.portions.find((p) => p.sellerId === sellerId);
    const view =
      part?.shipments?.find((x) => x.id === parcel) ?? part?.shipment;
    if (!view || view.id !== parcel) fail("NOT_FOUND", 404);
    // Replays reference the previous version, never a new time or a second event.
    if (view.events[version]?.stage === stage) {
      if (
        handedAt !== undefined &&
        Date.parse(view.events[version].at) !== handedAt
      )
        fail("STALE_PARCEL", 409);
      return order;
    }
    if (view.version !== version) fail("STALE_PARCEL", 409);
    if (!view.next.includes(stage)) fail("INVALID_PARCEL", 409);
    const previous = Date.parse(view.events.at(-1).at),
      now = store.now();
    if (handedAt !== undefined && (handedAt < previous || handedAt > now))
      fail("INVALID_PARCEL");
    const at = Math.max(now, previous);
    const offset = parcelPosition(store, orderId, sellerId);
    store.db
      .prepare("INSERT INTO parcel_events VALUES(?,?,?,?,?,?,?,?)")
      .run(
        orderId,
        sellerId,
        parcel,
        offset,
        stage,
        view.units,
        at,
        actor.user,
      );
    if (handedAt !== undefined)
      store.db
        .prepare("INSERT INTO test_late_handovers VALUES(?,?,?,?,?)")
        .run(orderId, sellerId, offset, handedAt, parcel);
    store.audit(actor.user, "test-shipment", orderId, {
      ...(handedAt !== undefined && { handedAt, reportedAt: at }),
      seller: sellerId,
      parcel,
      stage,
      version: version + 1,
    });
    return store.order(token, orderId);
  });
}
