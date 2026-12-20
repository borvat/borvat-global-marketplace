/** Order-side stock evidence. SQLite records intent, never a second stock count.
 * Calls to an opt-in inventory service happen outside SQLite transactions. */
import { CommerceError, fail } from "./commerce-errors.mjs";

export const inventoryTables = `
  CREATE TABLE IF NOT EXISTS inventory_order_reservations(
    order_id TEXT NOT NULL REFERENCES orders(id), offer_id TEXT NOT NULL,
    reservation_id TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL CHECK(status IN ('active','committed','released','expired')),
    quantity INTEGER NOT NULL, price_cents INTEGER NOT NULL,
    expires_at TEXT, updated INTEGER NOT NULL, PRIMARY KEY(order_id,offer_id));
  CREATE TABLE IF NOT EXISTS inventory_required(order_id TEXT PRIMARY KEY REFERENCES orders(id));
  INSERT OR IGNORE INTO inventory_required SELECT DISTINCT order_id FROM inventory_order_reservations;
  CREATE TABLE IF NOT EXISTS inventory_operations(
    order_id TEXT NOT NULL REFERENCES inventory_required(order_id),
    offer_id TEXT NOT NULL, operation TEXT NOT NULL CHECK(operation IN ('acquire','release')),
    PRIMARY KEY(order_id,offer_id));
  CREATE TABLE IF NOT EXISTS inventory_close_receipts(
    order_id TEXT NOT NULL REFERENCES inventory_required(order_id),
    offer_id TEXT NOT NULL, confirmed INTEGER NOT NULL DEFAULT 0 CHECK(confirmed IN (0,1)),
    PRIMARY KEY(order_id,offer_id));
`;

const unconfirmed = () => fail("RESERVATION_NOT_CONFIRMED", 503);
const stockErrors = new Set([
  "out_of_stock",
  "price_changed",
  "offer_unpublished",
  "inventory_snapshot_missing",
  "inventory_binding_changed",
  "inventory_identity_not_linked",
]);
const isHeld = (row) => row?.status === "active" || row?.status === "committed";

export function requireInventory(store, id) {
  if (store.inventoryReservations)
    store.db
      .prepare("INSERT OR IGNORE INTO inventory_required VALUES (?)")
      .run(id);
}

export function usesInventory(store, id) {
  return (
    !!store.inventoryReservations ||
    !!store.db
      .prepare("SELECT 1 FROM inventory_required WHERE order_id=?")
      .get(id)
  );
}

function port(store) {
  if (!store.inventoryReservations) unconfirmed();
  return store.inventoryReservations;
}

export function inventoryRows(store, id) {
  return store.db
    .prepare(
      "SELECT * FROM inventory_order_reservations WHERE order_id=? ORDER BY offer_id",
    )
    .all(id);
}

function operations(store, id) {
  return store.db
    .prepare(
      "SELECT offer_id,operation FROM inventory_operations WHERE order_id=? ORDER BY offer_id",
    )
    .all(id);
}

function start(store, id, key, op) {
  store.db
    .prepare(
      "INSERT INTO inventory_operations VALUES (?,?,?) ON CONFLICT(order_id,offer_id) DO UPDATE SET operation=excluded.operation",
    )
    .run(id, key, op);
}
function finish(store, id, key) {
  store.db
    .prepare("DELETE FROM inventory_operations WHERE order_id=? AND offer_id=?")
    .run(id, key);
}
function beginAcquisition(store, service, id, key) {
  // Another order worker can request cancellation before an RPC reaches
  // stock. Persist which keys must eventually be closed in the same local
  // transaction that checks the order is still open.
  return store.tx(() => {
    if (!open(store, id)) return false;
    if (typeof service.close === "function") {
      store.db
        .prepare(
          "INSERT OR IGNORE INTO inventory_close_receipts(order_id,offer_id) VALUES (?,?)",
        )
        .run(id, key);
    }
    start(store, id, key, "acquire");
    return true;
  });
}

function expected(store, id) {
  const { body } = store.db
    .prepare("SELECT body FROM orders WHERE id=?")
    .get(id);
  const { lines } = JSON.parse(body);
  // A checkout already requires one entry per offer. Quantity counts the
  // selected packs. The warehouse independently holds the physical units.
  const byOffer = new Map(lines.map((line) => [line.offerId, line]));
  if (!lines.length || byOffer.size !== lines.length)
    fail("QUOTE_CHANGED", 409);
  return byOffer;
}

function matches(row, line) {
  return (
    !!line &&
    row.quantity === line.quantity &&
    row.price_cents === line.unitPriceCents
  );
}

// Never use a returned ID for a different order, offer, seller, SKU or pack.
// Additional context, when supplied, must agree even on a terminal receipt.
function check(receipt, id, line, boundId) {
  if (
    !receipt ||
    !line ||
    typeof receipt.id !== "string" ||
    !receipt.id.trim() ||
    receipt.id.length > 200 ||
    (boundId !== undefined && receipt.id !== boundId) ||
    receipt.orderId !== id ||
    receipt.offerId !== line.offerId ||
    receipt.quantity !== line.quantity ||
    receipt.priceCents !== line.unitPriceCents ||
    ["sellerId", "productId", "skuId", "packQuantity"].some(
      (key) => key in receipt && receipt[key] !== line[key],
    ) ||
    !["active", "committed", "released", "expired"].includes(receipt.status) ||
    typeof receipt.expiresAt !== "string" ||
    !Number.isFinite(Date.parse(receipt.expiresAt))
  )
    unconfirmed();
}

function writeReceipt(store, id, row) {
  store.db
    .prepare(
      `INSERT INTO inventory_order_reservations VALUES (?,?,?,?,?,?,?,?)
       ON CONFLICT(order_id,offer_id) DO UPDATE SET
         reservation_id=excluded.reservation_id,status=excluded.status,
         quantity=excluded.quantity,price_cents=excluded.price_cents,
         expires_at=excluded.expires_at,updated=excluded.updated`,
    )
    .run(
      id,
      row.offerId,
      row.id,
      row.status,
      row.quantity,
      row.priceCents,
      row.expiresAt,
      store.now(),
    );
  finish(store, id, row.offerId);
}
function save(store, id, row) {
  store.tx(() => {
    // A reply from an older worker cannot reopen a closed key after the
    // cancelling worker has persisted the authoritative receipt.
    if (
      isHeld(row) &&
      store.db
        .prepare(
          "SELECT 1 FROM inventory_close_receipts WHERE order_id=? AND offer_id=? AND confirmed=1",
        )
        .get(id, row.offerId)
    )
      return;
    writeReceipt(store, id, row);
  });
}

// Share the per-order queue across retries in this worker, including when a
// cancellation is requested during a remote call. Distinct orders never wait
// on each other here. Restart recovery relies on durable intent + RPC keys.
const workers = new WeakMap();
function serialize(store, id, fn) {
  let queue = workers.get(store);
  if (!queue) workers.set(store, (queue = new Map()));
  const last = queue.get(id) ?? Promise.resolve();
  const work = last.then(fn, fn);
  queue.set(id, work);
  const clear = () => {
    if (queue.get(id) === work) queue.delete(id);
  };
  work.then(clear, clear);
  return work;
}

export function stockState(store, id) {
  return store.db
    .prepare(
      `SELECT p.status, l.cancel_requested, l.expires, EXISTS(
       SELECT 1 FROM portions WHERE order_id=p.order_id AND state IN ('cancelled','reservation_rejected')
     ) AS stopped FROM payments p JOIN order_lifecycle l ON p.order_id=l.order_id
     WHERE p.order_id=?`,
    )
    .get(id);
}
export function stopReason(store, id) {
  const state = stockState(store, id);
  if (state.cancel_requested || state.stopped) return "reservation-cancelled";
  if (["failed", "cancelled"].includes(state.status))
    return "payment-" + state.status;
  if (state.status === "not_started" && state.expires <= store.now())
    return "reservation-expired";
  return null;
}
function open(store, id) {
  return (
    !stopReason(store, id) && stockState(store, id).status === "not_started"
  );
}

/** Synchronous, including when called inside the payment transaction. */
export function requireCommitted(store, id) {
  if (!usesInventory(store, id)) return;
  const lines = expected(store, id);
  const rows = inventoryRows(store, id);
  if (
    !store.inventoryReservations ||
    rows.length !== lines.size ||
    operations(store, id).length ||
    rows.some(
      (row) =>
        row.status !== "committed" || !matches(row, lines.get(row.offer_id)),
    )
  )
    fail("RESERVATION_NOT_CONFIRMED", 409);
}

function request(id, line) {
  return {
    orderId: id,
    buyerId: null,
    offerId: line.offerId,
    quantity: line.quantity,
    expectedPriceCents: line.unitPriceCents,
    sellerId: line.sellerId,
    productId: line.productId,
    skuId: line.skuId,
    packQuantity: line.packQuantity,
  };
}

async function closeCancelledKeys(store, service, id, lines) {
  if (!stopReason(store, id)) return true;
  const pending = store.db
    .prepare(
      "SELECT offer_id FROM inventory_close_receipts WHERE order_id=? AND confirmed=0 ORDER BY offer_id",
    )
    .all(id);
  let ok = true;
  for (const { offer_id: key } of pending) {
    try {
      const line = lines.get(key);
      if (!line || typeof service.close !== "function") unconfirmed();
      const receipt = await service.close(request(id, line));
      if (receipt !== null) check(receipt, id, line);
      store.tx(() => {
        const changed = store.db
          .prepare(
            "UPDATE inventory_close_receipts SET confirmed=1 WHERE order_id=? AND offer_id=? AND confirmed=0",
          )
          .run(id, key);
        if (!changed.changes) return;
        const local = inventoryRows(store, id).find(
          (row) => row.offer_id === key,
        );
        if (
          isHeld(local) &&
          (!matches(local, line) || receipt?.id !== local.reservation_id)
        )
          unconfirmed();
        if (receipt !== null) writeReceipt(store, id, receipt);
        else finish(store, id, key);
      });
    } catch {
      // Another shop still needs its close. Known units can also be
      // released now. The unconfirmed close remains visible on restart.
      ok = false;
    }
  }
  return ok;
}

async function release(store, id) {
  const service = port(store);
  const lines = expected(store, id);
  let failed = !(await closeCancelledKeys(store, service, id, lines));
  // A lost reserve acknowledgement has no trusted local ID. Read the
  // existing operation by its key. Never take a fresh hold to cancel one.
  for (const { offer_id: key, operation } of operations(store, id)) {
    if (operation !== "acquire") continue;
    try {
      const line = lines.get(key);
      const receipt = await service.lookup(request(id, line));
      if (receipt === null) finish(store, id, key);
      else {
        check(receipt, id, line);
        save(store, id, receipt);
      }
    } catch {
      failed = true;
    }
  }
  for (const row of inventoryRows(store, id)) {
    if (!isHeld(row)) continue;
    const line = lines.get(row.offer_id);
    try {
      if (!matches(row, line)) unconfirmed();
      start(store, id, row.offer_id, "release");
      const receipt = await service.release(
        row.reservation_id,
        request(id, line),
      );
      check(receipt, id, line, row.reservation_id);
      if (isHeld(receipt)) unconfirmed();
      save(store, id, receipt);
    } catch {
      failed = true;
    }
  }
  // Other shops still receive their releases when one operation fails.
  if (failed) unconfirmed();
}

export function releaseInventory(store, id) {
  if (usesInventory(store, id))
    return serialize(store, id, () => release(store, id));
}

export function reserveInventory(store, id) {
  if (!usesInventory(store, id)) return;
  requireInventory(store, id);
  return serialize(store, id, async () => {
    const service = port(store);
    if (!open(store, id)) return;
    if (operations(store, id).some((op) => op.operation === "release"))
      await release(store, id);
    const existing = new Map(
      inventoryRows(store, id).map((r) => [r.offer_id, r]),
    );
    try {
      for (const [key, line] of expected(store, id)) {
        if (!open(store, id)) return;
        const row = existing.get(key);
        if (isHeld(row)) {
          if (!matches(row, line)) unconfirmed();
          if (
            row.status === "active" &&
            !(Date.parse(row.expires_at) > store.now())
          )
            fail("RESERVATION_EXPIRED", 409);
          continue;
        }
        const remaining = stockState(store, id).expires - store.now();
        const ttlSeconds = Math.min(
          900,
          Math.max(60, Math.ceil(remaining / 1000)),
        );
        if (!beginAcquisition(store, service, id, key)) return;
        let receipt;
        try {
          receipt = await service.reserve({ ...request(id, line), ttlSeconds });
        } catch (error) {
          if (stockErrors.has(error?.message)) {
            finish(store, id, key);
            fail("INSUFFICIENT_STOCK", 409);
          }
          unconfirmed();
        }
        check(receipt, id, line);
        save(store, id, receipt);
        if (!isHeld(receipt)) fail("RESERVATION_EXPIRED", 409);
        if (
          receipt.status === "active" &&
          Date.parse(receipt.expiresAt) <= store.now()
        )
          fail("RESERVATION_EXPIRED", 409);
      }
    } catch (error) {
      // Preserve the business error only after successful compensation.
      // Failed operations remain visible and retryable after a restart.
      await release(store, id);
      if (error instanceof CommerceError) throw error;
      unconfirmed();
    }
  });
}

export function commitInventory(store, id) {
  if (!usesInventory(store, id)) return;
  return serialize(store, id, async () => {
    const service = port(store);
    const lines = expected(store, id);
    const rows = inventoryRows(store, id);
    if (!open(store, id)) return;
    if (operations(store, id).length || rows.length !== lines.size)
      unconfirmed();
    for (const row of rows) {
      if (!open(store, id)) return;
      const line = lines.get(row.offer_id);
      if (!matches(row, line)) unconfirmed();
      if (row.status === "committed") continue;
      if (
        row.status !== "active" ||
        !(Date.parse(row.expires_at) > store.now())
      )
        fail("RESERVATION_EXPIRED", 409);
      let receipt;
      try {
        receipt = await service.commit(row.reservation_id, request(id, line));
      } catch {
        unconfirmed();
      }
      check(receipt, id, line, row.reservation_id);
      if (receipt.status === "expired") {
        save(store, id, receipt);
        fail("RESERVATION_EXPIRED", 409);
      }
      if (receipt.status !== "committed") unconfirmed();
      save(store, id, receipt);
    }
    requireCommitted(store, id);
  });
}
