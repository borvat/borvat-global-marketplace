/** A proposal never touches a visible offer. The independent approval and all
 * offer version changes commit together, so an old basket cannot be repriced
 * in part. Price sheets use their own revision, independent of offer versions. */
import { fail } from "./commerce-errors.mjs";
import { productBlock } from "./product-safety.mjs";

export const priceTables = `
 CREATE TABLE IF NOT EXISTS offer_price_reviews(
   seller TEXT NOT NULL REFERENCES sellers(id),
   version INTEGER NOT NULL CHECK(version>0),
   action TEXT NOT NULL CHECK(action IN ('propose','withdraw','approve','decline')),
   actor TEXT NOT NULL REFERENCES users(id),
   at INTEGER NOT NULL,
   lines TEXT NOT NULL CHECK(json_valid(lines)),
   reason TEXT CHECK(reason IS NULL OR reason IN ('checkPrice','checkPack','checkStock','suspension')),
   PRIMARY KEY(seller,version)
 );
`;

const latest = (db, seller) =>
  db
    .prepare(
      "SELECT * FROM offer_price_reviews WHERE seller=? ORDER BY version DESC LIMIT 1",
    )
    .get(seller);

const identifier = (s) =>
  typeof s === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(s);
const cents = (x) => Number.isSafeInteger(x) && x > 0 && x <= 100_000_000;
const exact = (row, keys) =>
  row !== null &&
  typeof row === "object" &&
  Object.keys(row).length === keys.length &&
  keys.every((k) => Object.hasOwn(row, k));

function normalize(changes) {
  if (!Array.isArray(changes) || !changes.length || changes.length > 50)
    fail("INVALID_PRICE_SHEET", 422);
  const seen = new Set();
  const lines = changes.map((line) => {
    if (!exact(line, ["offerId", "version", "before", "after"]))
      fail("INVALID_PRICE_SHEET", 422);
    const { offerId, version, before, after } = line;
    if (
      !identifier(offerId) ||
      seen.has(offerId) ||
      !Number.isSafeInteger(version) ||
      version < 1 ||
      version >= 1_000_000 ||
      !cents(before) ||
      !cents(after) ||
      before === after
    )
      fail("INVALID_PRICE_SHEET", 422);
    seen.add(offerId);
    return { offerId, version, before, after };
  });
  return lines.sort((a, b) =>
    a.offerId === b.offerId ? 0 : a.offerId < b.offerId ? -1 : 1,
  );
}

export function priceHeld(db, seller, offerId) {
  const last = latest(db, seller);
  return (
    last?.action === "propose" &&
    JSON.parse(last.lines).some((line) => line.offerId === offerId)
  );
}

function issue(store, seller, lines) {
  const read = store.db
    .prepare(`SELECT o.*,s.company,s.state AS seller_state FROM offers o
    JOIN sellers s ON s.id=o.seller WHERE o.id=? AND o.seller=?`);
  for (const { offerId, version, before, after } of lines) {
    const row = read.get(offerId, seller);
    if (!row) return ["NOT_FOUND", 404];
    if (row.seller_state !== "approved") return ["SELLER_SUSPENDED", 403];
    // A recall also increments the offer version. Give staff the underlying reason.
    const block = productBlock(store.db, row.product);
    if (block)
      return [
        block === "recall" ? "PRODUCT_RECALLED" : "PRODUCT_INFO_REQUIRED",
        409,
      ];
    if (
      row.version !== version ||
      row.state !== "published" ||
      row.price !== before
    )
      return ["STALE_PRICE_SHEET", 409];
    if (
      !store.isBoundOffer(row) ||
      !store.isBoundOffer({ ...row, price: after })
    )
      return ["OFFER_BINDING_REQUIRED", 409];
  }
}

function view(store, actor, latest) {
  const { seller, version, at, action, reason } = latest;
  const lines = JSON.parse(latest.lines);
  const pending = action === "propose";
  const independent =
    actor.role === "admin" &&
    actor.seller !== seller &&
    latest.actor !== actor.user;
  return {
    seller,
    version,
    action,
    at,
    lines,
    ...(reason && { reason }),
    ...(pending && {
      ready: !issue(store, seller, lines),
      canReview: independent,
    }),
  };
}

export function priceSheets(store, token) {
  const user = store.require(token);
  if (!["admin", "seller"].includes(user.role)) fail("FORBIDDEN", 403);
  if (user.role === "seller") {
    const row = latest(store.db, user.seller);
    return row ? [view(store, user, row)] : [];
  }
  return store.db
    .prepare(
      `SELECT p.* FROM offer_price_reviews p
    WHERE p.action='propose' AND NOT EXISTS(SELECT 1 FROM offer_price_reviews n WHERE n.seller=p.seller AND n.version>p.version)
    ORDER BY p.at,p.seller`,
    )
    .all()
    .map((r) => view(store, user, r));
}

function save(store, actor, seller, version, action, lines, reason) {
  const at = store.now();
  store.db
    .prepare(
      `INSERT INTO offer_price_reviews(seller,version,action,actor,at,lines,reason)
    VALUES(?,?,?,?,?,?,?)`,
    )
    .run(
      seller,
      version,
      action,
      actor.user,
      at,
      JSON.stringify(lines),
      reason,
    );
  store.audit(actor.user, "price-sheet-" + action, seller, {
    version,
    lines,
    ...(reason && { reason }),
  });
  return { seller, version, action };
}

// Reopening a suspended shop must not reactivate an old request.
export function closePricesOnSuspension(store, actor, seller) {
  const last = latest(store.db, seller);
  if (last?.action === "propose")
    save(
      store,
      actor,
      seller,
      last.version + 1,
      "decline",
      JSON.parse(last.lines),
      "suspension",
    );
}

export function changePrices(store, token, input) {
  return store.tx(() => {
    const actor = store.require(token);
    const { seller, action, version } = input ?? {};
    const proposal = action === "propose";
    const decision = action === "approve" || action === "decline";
    const fields = [
      "seller",
      "version",
      "action",
      ...(proposal ? ["lines"] : action === "decline" ? ["reason"] : []),
    ];
    if (
      !identifier(seller) ||
      !Number.isSafeInteger(version) ||
      version < 0 ||
      (!proposal && !decision && action !== "withdraw") ||
      !exact(input, fields) ||
      (action === "decline" &&
        !["checkPrice", "checkPack", "checkStock"].includes(input.reason))
    )
      fail("INVALID_PRICE_SHEET", 422);
    if (decision) {
      if (actor.role !== "admin") fail("FORBIDDEN", 403);
      if (actor.seller === seller) fail("INDEPENDENT_REVIEW_REQUIRED", 403);
    } else if (actor.role !== "seller" || actor.seller !== seller)
      fail("FORBIDDEN", 403);

    const current = latest(store.db, seller);
    const proposed = proposal ? normalize(input.lines) : null;
    const reason = input.reason ?? null;
    if (
      current &&
      current.version === version + 1 &&
      current.actor === actor.user &&
      current.action === action &&
      current.reason === reason &&
      (!proposed || JSON.stringify(proposed) === current.lines)
    )
      return { seller, version: current.version, action };
    if (
      version !== (current?.version ?? 0) ||
      (proposal ? current?.action === "propose" : current?.action !== "propose")
    )
      fail("STALE_PRICE_SHEET", 409);
    if (decision && current.actor === actor.user)
      fail("INDEPENDENT_REVIEW_REQUIRED", 403);
    const lines = proposed ?? JSON.parse(current.lines);
    if (proposal || action === "approve") {
      const problem = issue(store, seller, lines);
      if (problem) fail(...problem);
    }
    if (action === "approve") {
      const update = store.db
        .prepare(`UPDATE offers SET price=?,version=version+1
        WHERE id=? AND seller=? AND version=? AND state='published' AND price=?`);
      for (const row of lines) {
        if (
          update.run(row.after, row.offerId, seller, row.version, row.before)
            .changes !== 1
        )
          fail("STALE_PRICE_SHEET", 409);
      }
    }
    return save(store, actor, seller, version + 1, action, lines, reason);
  });
}
