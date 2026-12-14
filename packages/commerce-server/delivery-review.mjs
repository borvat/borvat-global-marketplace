/** Append-only, versioned review of seller shipping terms in the synthetic store.
 * A pending request never changes the rates in the public catalogue.
 */
import { COUNTRIES, isCountry } from "../markets/index.mjs";
import {
  RATE_CONTRACT,
  changeDelivery,
  deliveryState,
  isRate,
} from "../markets/delivery-rates.mjs";
import { fail } from "./commerce-errors.mjs";

export const deliveryTables = `
  CREATE TABLE IF NOT EXISTS seller_delivery_steps(
    seller TEXT NOT NULL REFERENCES sellers(id), country TEXT NOT NULL,
    version INTEGER NOT NULL CHECK(version>0), action TEXT NOT NULL CHECK(action IN ('propose','approve','decline','withdraw')),
    profile TEXT NOT NULL, actor TEXT NOT NULL REFERENCES users(id), at INTEGER NOT NULL,
    active TEXT, revision INTEGER, PRIMARY KEY(seller,country,version),
    CHECK((active IS NULL AND revision IS NULL) OR (active IS NOT NULL AND revision IS NOT NULL AND revision BETWEEN 1 AND version))
  );
`;

const latest = `SELECT d.* FROM seller_delivery_steps d WHERE NOT EXISTS(
  SELECT 1 FROM seller_delivery_steps n WHERE n.seller=d.seller AND n.country=d.country AND n.version>d.version)`;

function state(sellerId, country, row) {
  const binding = deliveryState(sellerId, country);
  if (!row) return binding;
  const active =
    row.active !== null
      ? { id: row.active, revision: row.revision }
      : undefined;
  if (active && !isRate(active)) fail("DELIVERY_REVIEW_UNAVAILABLE", 503);
  return {
    ...binding,
    version: row.version,
    lastAction: row.action,
    ...(row.action === "propose" && { pending: row.profile }),
    ...(active && { active }),
  };
}

function capable(store, company) {
  const receiver = store.receivers[company];
  return (
    store.checkoutPolicy === "separate" &&
    receiver?.shippingContract === "single-seller-test-v1" &&
    receiver?.rateContract === RATE_CONTRACT
  );
}

export function sellerRate(store, lines, country) {
  if (store.checkoutPolicy !== "separate") {
    // Switching the deployment policy cannot silently discard a published rate.
    const configured = store.db
      .prepare(
        latest +
          " AND d.country=? AND d.active IS NOT NULL AND d.active!='base'",
      )
      .all(country);
    if (
      configured.some((row) =>
        lines.some((line) => line.sellerId === row.seller),
      )
    )
      fail("SEPARATE_CHECKOUT_REQUIRED", 422);
    return undefined;
  }
  const { sellerId, company } = lines[0];
  const row = store.db
    .prepare(
      "SELECT * FROM seller_delivery_steps WHERE seller=? AND country=? ORDER BY version DESC LIMIT 1",
    )
    .get(sellerId, country);
  const rate = state(sellerId, country, row).active;
  if (rate && !capable(store, company))
    fail("DELIVERY_REVIEW_UNAVAILABLE", 503);
  return rate;
}

export function visibleRates(store, offers) {
  const visible = new Map(offers.map((o) => [o.seller, o.company]));
  const active = [];
  for (const row of store.db
    .prepare(latest + " AND d.active IS NOT NULL ORDER BY d.seller,d.country")
    .all()) {
    if (!visible.has(row.seller)) continue;
    if (store.checkoutPolicy !== "separate" && row.active === "base") continue;
    if (!capable(store, visible.get(row.seller)))
      fail("DELIVERY_REVIEW_UNAVAILABLE", 503);
    active.push({
      sellerId: row.seller,
      country: row.country,
      rate: state(row.seller, row.country, row).active,
    });
  }
  return active;
}

export function operatorRates(store, token) {
  const actor = store.require(token);
  if (!["seller", "admin"].includes(actor.role)) fail("FORBIDDEN", 403);
  if (store.checkoutPolicy !== "separate") return [];
  const admin = actor.role === "admin";
  const selection = admin ? [] : [actor.seller];
  const sellers = store.db
    .prepare(
      `SELECT id,name,company FROM sellers WHERE state='approved' ${admin ? "" : "AND id=?"} ORDER BY id`,
    )
    .all(...selection);
  const rows = store.db
    .prepare(latest + (admin ? "" : " AND d.seller=?"))
    .all(...selection);
  const map = new Map(rows.map((r) => [r.seller + "/" + r.country, r]));
  return sellers
    .filter((s) => capable(store, s.company))
    .flatMap((s) =>
      COUNTRIES.map((country) => {
        const r = map.get(s.id + "/" + country);
        return {
          ...state(s.id, country, r),
          sellerName: s.name,
          mayReview:
            admin &&
            r?.action === "propose" &&
            actor.seller !== s.id &&
            actor.user !== r.actor,
        };
      }),
    );
}

export function reviewRate(store, token, command) {
  return store.tx(() => {
    const actor = store.require(token);
    if (!["admin", "seller"].includes(actor.role)) fail("FORBIDDEN", 403);
    const admin = actor.role === "admin";
    if (
      !command ||
      typeof command.sellerId !== "string" ||
      !isCountry(command.country)
    )
      fail("INVALID_DELIVERY_SCOPE");
    const { sellerId, country, action, profileId } = command;
    if (
      (admin && actor.seller === sellerId) ||
      (!admin && actor.seller !== sellerId)
    )
      fail("FORBIDDEN", 403);
    if (
      !(admin ? ["approve", "decline"] : ["propose", "withdraw"]).includes(
        action,
      )
    )
      fail("FORBIDDEN", 403);
    const seller = store.db
      .prepare("SELECT company,state FROM sellers WHERE id=?")
      .get(sellerId);
    if (seller?.state !== "approved") fail("FORBIDDEN", 403);
    if (!capable(store, seller.company))
      fail("DELIVERY_REVIEW_UNAVAILABLE", 409);
    const row = store.db
      .prepare(
        "SELECT * FROM seller_delivery_steps WHERE seller=? AND country=? ORDER BY version DESC LIMIT 1",
      )
      .get(sellerId, country);
    if (admin && row?.action === "propose" && row.actor === actor.user)
      fail("INDEPENDENT_REVIEW_REQUIRED", 403);
    const previous = state(sellerId, country, row);
    let next;
    try {
      next = changeDelivery(previous, command, actor.role);
    } catch (e) {
      if (e.message === "DELIVERY_REVIEW_CHANGED")
        fail("DELIVERY_REVIEW_CHANGED", 409);
      fail("INVALID_DELIVERY_REVIEW", 422);
    }
    store.db
      .prepare(
        "INSERT INTO seller_delivery_steps(seller,country,version,action,profile,actor,at,active,revision) VALUES(?,?,?,?,?,?,?,?,?)",
      )
      .run(
        sellerId,
        country,
        next.version,
        action,
        profileId,
        actor.user,
        store.now(),
        next.active?.id ?? null,
        next.active?.revision ?? null,
      );
    store.audit(actor.user, "delivery-" + action, sellerId, {
      country,
      profileId,
      version: next.version,
      prior: previous.active?.id ?? "base",
    });
    return next;
  });
}
