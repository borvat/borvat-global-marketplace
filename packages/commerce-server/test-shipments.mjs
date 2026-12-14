/** Synthetic tracking timeline. No carrier labels, external tracking numbers or inventory writes. */
import { createHash } from "node:crypto";
import { fail } from "./commerce-errors.mjs";
export const shipmentTables = `
CREATE TABLE IF NOT EXISTS parcel_events(
 order_id TEXT NOT NULL, seller TEXT NOT NULL, parcel TEXT NOT NULL, version INTEGER NOT NULL CHECK(version>0),
 stage TEXT NOT NULL, units INTEGER NOT NULL CHECK(units>0), recorded_at INTEGER NOT NULL, actor TEXT REFERENCES users(id),
 PRIMARY KEY(order_id,seller,version),UNIQUE(parcel,version),
 FOREIGN KEY(order_id,seller) REFERENCES portions(order_id,seller));
CREATE INDEX IF NOT EXISTS parcel_scope ON parcel_events(seller,order_id,version);
`;
const next = {
  announced: ["collected", "delay"],
  collected: ["transit", "delay"],
  delay: ["resumed"],
  resumed: ["out"],
  transit: ["out", "delay"],
  out: ["delivered", "attempted"],
  attempted: ["redelivery"],
  redelivery: ["delivered"],
  delivered: [],
};
export const SHIPMENT_CONTRACT = "test-parcel-events-v1";

export function announceParcel(store, payload, native) {
  if (typeof native.reference !== "string" || !native.reference)
    fail("NATIVE_EVIDENCE_MISSING", 502);
  const { orderId, sellerId, lines } = payload;
  const parcel =
    "TEST-" +
    createHash("sha256")
      .update(JSON.stringify([orderId, sellerId, native.reference]))
      .digest("hex")
      .slice(0, 14)
      .toUpperCase();
  const units = lines.reduce((n, l) => n + l.packQuantity * l.quantity, 0);
  store.db
    .prepare("INSERT INTO parcel_events VALUES(?,?,?,1,'announced',?,?,NULL)")
    .run(orderId, sellerId, parcel, units, store.now());
}
export function shipmentView(store, orderId, part, admin) {
  if (store.receivers[part.company]?.shipmentContract !== SHIPMENT_CONTRACT)
    return undefined;
  const rows = store.db
    .prepare(
      "SELECT parcel,stage,version,units,recorded_at FROM parcel_events WHERE order_id=? AND seller=? ORDER BY version",
    )
    .all(orderId, part.sellerId);
  const current = rows.at(-1);
  if (!current) return undefined;
  const returned = [
    "return_requested",
    "returned",
    "credited",
    "refund_recorded",
  ].includes(part.state);
  return {
    id: current.parcel,
    stage: current.stage,
    version: current.version,
    units: current.units,
    events: rows.map((r) => ({
      stage: r.stage,
      at: new Date(r.recorded_at).toISOString(),
    })),
    next: admin && !returned ? next[current.stage] : [],
  };
}
export function simulateParcel(
  store,
  token,
  orderId,
  { parcel, stage, version, sellerId, ...other },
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
    const view = part?.shipment;
    if (!view || view.id !== parcel) fail("NOT_FOUND", 404);
    // Replays reference the previous version, never a new time or a second event.
    if (view.events[version]?.stage === stage) return order;
    if (view.version !== version) fail("STALE_PARCEL", 409);
    if (!view.next.includes(stage)) fail("INVALID_PARCEL", 409);
    const at = Math.max(store.now(), Date.parse(view.events.at(-1).at));
    store.db
      .prepare("INSERT INTO parcel_events VALUES(?,?,?,?,?,?,?,?)")
      .run(
        orderId,
        sellerId,
        parcel,
        version + 1,
        stage,
        view.units,
        at,
        actor.user,
      );
    store.audit(actor.user, "test-shipment", orderId, {
      seller: sellerId,
      parcel,
      stage,
      version: version + 1,
    });
    return store.order(token, orderId);
  });
}
