/** Independent local withdrawal register. An arrival scan, warehouse
 * inspection, seller acknowledgement and refund are separate events. */
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual as same } from "node:util";
import { isLanguage, MARKETS } from "../markets/index.mjs";
import { fail } from "./commerce-errors.mjs";
import { mailHash, renderNotice } from "./withdrawal-mail.mjs";

export const withdrawalTables = `
 CREATE TABLE IF NOT EXISTS withdrawals(
  id TEXT PRIMARY KEY,order_id TEXT NOT NULL,seller TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>0),received INTEGER NOT NULL,
  language TEXT NOT NULL,items TEXT NOT NULL CHECK(json_valid(items)),
  message TEXT NOT NULL,sha256 TEXT NOT NULL,
  UNIQUE(order_id,seller,revision),FOREIGN KEY(order_id,seller) REFERENCES portions(order_id,seller));
 CREATE TABLE IF NOT EXISTS withdrawal_acknowledgements(
  notice TEXT PRIMARY KEY REFERENCES withdrawals(id),
  seen_at INTEGER NOT NULL,actor TEXT NOT NULL REFERENCES users(id),role TEXT NOT NULL CHECK(role IN ('seller','admin')));
 CREATE INDEX IF NOT EXISTS withdrawals_by_shop ON withdrawals(seller,order_id,revision);
`;
const bad = () => fail("INVALID_WITHDRAWAL", 422);
const stale = () => fail("WITHDRAWAL_CHANGED", 409);
const hidden = () => fail("NOT_FOUND", 404);
const validId = (s) =>
  typeof s === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(s);
const keys = (obj, allowed) =>
  obj &&
  typeof obj === "object" &&
  !Array.isArray(obj) &&
  Object.keys(obj).every((k) => allowed.includes(k));
const enabled = (store) => {
  if (!store.testMailbox) hidden();
};
const eligible = (part, payment) =>
  !["pending_reservation", "reservation_rejected", "cancelled"].includes(
    part.state,
  ) && ["succeeded", "refund_pending", "refunded"].includes(payment.status);
const itemsFor = (lines, seller) =>
  lines.filter((line) => line.sellerId === seller);
const byId = (a, b) =>
  a.offerId < b.offerId ? -1 : a.offerId > b.offerId ? 1 : 0;
export function withdrawalsFor(store, orderId, part, lines, actor, payment) {
  if (!store.testMailbox) return {};
  return registeredWithdrawals(
    store,
    orderId,
    part,
    lines,
    actor.role === "guest",
    payment,
  );
}

// Internal reconciliation only. A worker without the optional mailbox must
// still account for existing notices. No receipt content or buyer fields.
export function reconciliationWithdrawals(store, orderId, part, lines) {
  return registeredWithdrawals(store, orderId, part, lines, false);
}

function registeredWithdrawals(store, orderId, part, lines, guest, payment) {
  const rows = store.db
    .prepare(
      `SELECT w.id,w.revision,w.received,w.language,w.items,w.sha256,a.seen_at,a.role
  FROM withdrawals w LEFT JOIN withdrawal_acknowledgements a ON a.notice=w.id
  WHERE w.order_id=? AND w.seller=? ORDER BY w.revision`,
    )
    .all(orderId, part.sellerId);
  const balance = new Map(
    itemsFor(lines, part.sellerId).map((l) => [
      l.offerId,
      l.packQuantity * l.quantity,
    ]),
  );
  const entries = rows.map((row, i) => {
    const items = JSON.parse(row.items);
    if (row.revision !== i + 1 || !items.length) stale();
    for (const { offerId, units } of items) {
      if (
        !Number.isSafeInteger(units) ||
        units < 1 ||
        units > (balance.get(offerId) ?? 0)
      )
        stale();
      balance.set(offerId, balance.get(offerId) - units);
    }
    return {
      id: row.id,
      revision: row.revision,
      items,
      language: row.language,
      receivedAt: new Date(row.received).toISOString(),
      ...(guest && { sha256: row.sha256 }),
      ...(row.seen_at !== null && {
        seenAt: new Date(row.seen_at).toISOString(),
        seenBy: row.role,
      }),
    };
  });
  const remaining =
    guest && eligible(part, payment)
      ? Array.from(balance, ([offerId, units]) => ({ offerId, units })).filter(
          (x) => x.units > 0,
        )
      : [];
  if (!entries.length && !remaining.length) return {};
  return {
    withdrawals: {
      entries,
      revision: entries.length,
      ...(guest && { remaining }),
    },
  };
}

export function withdraw(store, token, orderId, input) {
  enabled(store);
  const actor = store.require(token, "guest");
  if (
    !keys(input, ["sellerId", "revision", "items", "language"]) ||
    !validId(input.sellerId) ||
    !Number.isSafeInteger(input.revision) ||
    input.revision < 0 ||
    !Array.isArray(input.items) ||
    input.items.length < 1 ||
    input.items.length > 30 ||
    (Object.hasOwn(input, "language") && !isLanguage(input.language))
  )
    bad();
  const { sellerId, revision } = input;
  const items = input.items
    .map((x) => {
      if (
        !keys(x, ["offerId", "units"]) ||
        !validId(x.offerId) ||
        !Number.isSafeInteger(x.units) ||
        x.units < 1
      )
        bad();
      return { offerId: x.offerId, units: x.units };
    })
    .sort(byId);
  if (new Set(items.map((x) => x.offerId)).size !== items.length) bad();
  return store.tx(() => {
    const order = store.order(token, orderId);
    const part = order.portions.find((x) => x.sellerId === sellerId);
    if (!part) hidden();
    const language = input.language ?? MARKETS[order.country].language;
    const previous = part.withdrawals?.entries[revision];
    if (previous) {
      if (!same(previous.items, items) || previous.language !== language)
        stale();
      return previous;
    }
    if (!eligible(part, order.payment)) fail("WITHDRAWAL_NOT_OPEN", 409);
    if (revision !== part.withdrawals?.revision) stale();
    const lines = itemsFor(order.lines, sellerId);
    const names = items.map((item) => {
      const line = lines.find((x) => x.offerId === item.offerId);
      const limit = part.withdrawals.remaining.find(
        (x) => x.offerId === item.offerId,
      );
      if (!line || !limit || item.units > limit.units) bad();
      const label = (source) =>
        store.testMailbox.label?.(source, language) ?? source;
      return {
        skuId: line.skuId,
        title: label(line.title),
        variant: line.variant ? label(line.variant) : "",
        units: item.units,
      };
    });
    const id = randomUUID();
    const at = Math.max(
      store.now(),
      Date.parse(order.createdAt),
      ...part.withdrawals.entries
        .slice(-1)
        .map((x) => Date.parse(x.receivedAt)),
    );
    const message = renderNotice({
      id,
      orderId,
      language,
      country: order.country,
      receivedAt: at,
      shop: lines[0].sellerName,
      items: names,
    });
    const sha256 = mailHash(message);
    store.db
      .prepare("INSERT INTO withdrawals VALUES(?,?,?,?,?,?,?,?,?)")
      .run(
        id,
        orderId,
        sellerId,
        revision + 1,
        at,
        language,
        JSON.stringify(items),
        message,
        sha256,
      );
    store.audit(actor.owner, "withdrawal-received", orderId, {
      seller: sellerId,
      id,
      revision: revision + 1,
    });
    return {
      id,
      revision: revision + 1,
      items,
      language,
      receivedAt: new Date(at).toISOString(),
      sha256,
    };
  });
}

function scoped(store, token, orderId, input) {
  if (!keys(input, ["id"]) || !validId(input.id)) bad();
  const order = store.order(token, orderId);
  for (const p of order.portions) {
    const receipt = p.withdrawals?.entries.find((x) => x.id === input.id);
    if (receipt) return { part: p, receipt };
  }
  hidden();
}
export function captureNotice(store, token, orderId, input) {
  enabled(store);
  store.require(token, "guest");
  const { part, receipt } = scoped(store, token, orderId, input);
  const row = store.db
    .prepare(
      "SELECT message FROM withdrawals WHERE id=? AND order_id=? AND seller=?",
    )
    .get(receipt.id, orderId, part.sellerId);
  if (!row || mailHash(row.message) !== receipt.sha256)
    fail("WITHDRAWAL_RECEIPT_UNAVAILABLE", 409);
  return { id: receipt.id, sha256: receipt.sha256, message: row.message };
}
export function seeWithdrawal(store, token, orderId, input) {
  enabled(store);
  const actor = store.require(token);
  if (!["seller", "admin"].includes(actor.role)) fail("FORBIDDEN", 403);
  return store.tx(() => {
    const { part, receipt } = scoped(store, token, orderId, input);
    if (
      actor.role === "seller" &&
      (part.sellerId !== actor.seller ||
        store.db
          .prepare("SELECT state FROM sellers WHERE id=?")
          .get(actor.seller)?.state !== "approved")
    )
      fail("FORBIDDEN", 403);
    if (receipt.seenAt) return receipt;
    const at = Math.max(store.now(), Date.parse(receipt.receivedAt));
    store.db
      .prepare("INSERT INTO withdrawal_acknowledgements VALUES(?,?,?,?)")
      .run(receipt.id, at, actor.user, actor.role);
    store.audit(actor.user, "withdrawal-seen", orderId, {
      seller: part.sellerId,
      id: receipt.id,
      revision: receipt.revision,
    });
    return {
      ...receipt,
      seenAt: new Date(at).toISOString(),
      seenBy: actor.role,
    };
  });
}
