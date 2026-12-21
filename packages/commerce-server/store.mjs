/** Isolated test order service. Stock and financial documents are external references only. */
import {
  acceptsPostalCode,
  acceptsPhone,
  isCountry,
} from "../markets/index.mjs";
import { SHIPPING_POLICY, isCheckoutPolicy } from "../markets/delivery.mjs";
import {
  deliveryPrice,
  deliveryProfile,
  sameRate,
  RATE_CONTRACT,
} from "../markets/delivery-rates.mjs";
import { deliveryWindow, validWindow } from "../markets/delivery-calendar.mjs";
import {
  applyParcel,
  nextParcel,
  parcelSummary,
  parcelScope,
  transitionFor,
} from "./dispatch.mjs";
import { lookupOnly } from "./lookup-only.mjs";
import { deliveryTables, sellerRate } from "./delivery-review.mjs";
import {
  shipmentTables,
  shipmentView,
  SHIPMENT_CONTRACT,
  announceParcel,
} from "./test-shipments.mjs";
import {
  applicationTables,
  enrollmentRequired,
} from "./seller-applications.mjs";
import { returnScanTables, readReturnScan } from "./test-return-scans.mjs";
import { feeTerms, sellerStatement } from "./seller-statement.mjs";
import { matchesCredit, CREDIT_RULE } from "../markets/test-credit.mjs";
import {
  actionScope,
  assignedIssuer,
  buyerOptions,
  changed,
  isSeriesAction,
  readReferences,
  returnView,
  recordNotice,
  roundOf,
  cashMatches,
} from "./return-series.mjs";
import { RETURN_SERIES, creditSequence } from "../markets/test-credit.mjs";
import { refundView, fullyRefunded } from "./refunds.mjs";
import { DatabaseSync } from "node:sqlite";
import {
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { existsSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { CommandJournal } from "../integration-contracts/command-journal.mjs";
import {
  PaymentProviderError,
  PROVIDER_STATUSES,
} from "./payment-provider.mjs";

import {
  inventoryTables,
  inventoryRows,
  requireInventory,
  usesInventory,
  stopReason,
  stockState,
  reserveInventory,
  commitInventory,
  releaseInventory,
  requireCommitted,
} from "./order-inventory.mjs";
import { CommerceError, fail } from "./commerce-errors.mjs";
import {
  safetyTables,
  installSheets,
  productBlock,
  recallSummaries,
  checkOrderProducts,
  orderNotices,
} from "./product-safety.mjs";
import {
  feedbackTables,
  buyerFeedback,
  reviewQueue,
} from "./product-reviews.mjs";
import { withdrawalTables, withdrawalsFor } from "./withdrawal.mjs";
import { orderIndexes, orderWindow } from "./order-feed.mjs";
import {
  priceTables,
  priceHeld,
  closePricesOnSuspension,
} from "./price-sheets.mjs";
import { supportTables, casesForOrder } from "./support.mjs";
import { merchantSupportTables } from "./merchant-support.mjs";
import { questionTables } from "./questions.mjs";
import { publicOffers } from "./catalog.mjs";
import {
  buyerFields,
  checkoutTag,
  protectContact,
  shippingFields,
  staffShippingFields,
  addressHasContact,
} from "./buyer-contact.mjs";
import { expiredPaymentNotice } from "./expired-payment.mjs";
import { paymentQueue, reviewTables } from "./payment-review.mjs";
import {
  ingestProviderEvent,
  recordPaymentIssue,
  factHash,
} from "./provider-events.mjs";
export { CommerceError };
export const hash = (value) => createHash("sha256").update(value).digest("hex");
export function canonical(value) {
  if (value === null || typeof value === "string" || typeof value === "boolean")
    return JSON.stringify(value);
  if (typeof value === "number" && Number.isFinite(value))
    return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && Object.getPrototypeOf(value) === Object.prototype)
    return (
      "{" +
      Object.keys(value)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonical(value[k]))
        .join(",") +
      "}"
    );
  fail("INVALID_JSON");
}
const id = (value) =>
  typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value)
    ? value
    : fail("INVALID_ID");
const integer = (value, min, max) =>
  Number.isSafeInteger(value) && value >= min && value <= max
    ? value
    : fail("INVALID_NUMBER");
const secret = () => randomBytes(32).toString("base64url");
const parse = (text) => JSON.parse(text);

/** Only an explicitly compatible test document receiver can carry a whole-order delivery fee.
 * Mixed-seller allocation and receivers without an explicit binding stay blocked. */
function deliveryCharge(receiver, order, sellerId) {
  if (
    (!order.shippingCents && !order.deliveryRate) ||
    (order.deliveryRate && receiver?.rateContract !== RATE_CONTRACT) ||
    receiver?.shippingContract !== "single-seller-test-v1" ||
    order.checkoutPolicy !== "separate" ||
    order.currency !== "EUR" ||
    order.shippingPolicy !== SHIPPING_POLICY ||
    !order.lines.every((l) => l.sellerId === sellerId) ||
    order.totalCents !== order.subtotalCents + order.shippingCents ||
    order.shippingCents !==
      deliveryPrice(
        order.shippingMethod,
        order.subtotalCents,
        order.deliveryRate,
      )
  )
    return null;
  return {
    currency: order.currency,
    shippingCents: order.shippingCents,
    totalCents: order.totalCents,
    ...(order.deliveryRate && {
      shippingBasis: { rate: order.deliveryRate, method: order.shippingMethod },
    }),
  };
}

export class CommerceStore {
  constructor({
    path,
    now = Date.now,
    receivers = {},
    checkoutPolicy = "combined",
    testFees = null,
    testMailbox = null,
    inventoryReservations = null,
  }) {
    if (
      inventoryReservations !== null &&
      !["reserve", "commit", "release"].every(
        (method) => typeof inventoryReservations[method] === "function",
      )
    )
      throw new Error("INVALID_INVENTORY_RESERVATIONS");
    this.inventoryReservations = inventoryReservations;
    if (!isCheckoutPolicy(checkoutPolicy))
      throw new Error("INVALID_CHECKOUT_POLICY");
    this.checkoutPolicy = checkoutPolicy;
    this.testFees = testFees;
    this.testMailbox =
      testMailbox?.capture === "local-only" ? testMailbox : null;
    // Deliberate local/test deployment opt-in. Refuse an arbitrary existing cloud DB or repository path.
    if (
      !isAbsolute(path) ||
      !existsSync(join(dirname(path), ".borvat-synthetic-only")) ||
      statSync(dirname(path)).mode & 0o077 ||
      realpathSync(dirname(path)) !== dirname(path)
    )
      throw Error(
        "A private, explicitly marked synthetic data directory is required",
      );
    this.now = now;
    this.receivers = receivers;
    this.db = new DatabaseSync(path);
    this.db
      .exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS sellers(id TEXT PRIMARY KEY,company TEXT UNIQUE NOT NULL,name TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('review','approved','suspended')));
      CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,salt TEXT NOT NULL,password TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('seller','admin')),seller TEXT REFERENCES sellers(id),enabled INTEGER NOT NULL CHECK(enabled IN (0,1)));
      CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,owner TEXT NOT NULL,user TEXT REFERENCES users(id),expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS login_attempts(key TEXT PRIMARY KEY,attempts INTEGER NOT NULL,until_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS offers(id TEXT PRIMARY KEY,product TEXT NOT NULL,sku TEXT NOT NULL,seller TEXT NOT NULL REFERENCES sellers(id),price INTEGER NOT NULL CHECK(price>0),pack INTEGER NOT NULL CHECK(pack>0),version INTEGER NOT NULL,state TEXT NOT NULL CHECK(state IN ('draft','published')),info TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS offer_submissions(offer_id TEXT PRIMARY KEY REFERENCES offers(id),version INTEGER NOT NULL,submitted_by TEXT NOT NULL REFERENCES users(id),submitted_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS quotes(id TEXT PRIMARY KEY,owner TEXT NOT NULL,body TEXT NOT NULL,expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,owner TEXT NOT NULL,external_key TEXT NOT NULL,body_hash TEXT NOT NULL,quote_id TEXT NOT NULL UNIQUE REFERENCES quotes(id),body TEXT NOT NULL,created INTEGER NOT NULL,UNIQUE(owner,external_key));
      CREATE TABLE IF NOT EXISTS portions(order_id TEXT NOT NULL REFERENCES orders(id),seller TEXT NOT NULL REFERENCES sellers(id),company TEXT NOT NULL,state TEXT NOT NULL,refs TEXT NOT NULL,PRIMARY KEY(order_id,seller));
      CREATE TABLE IF NOT EXISTS return_notices(
        order_id TEXT NOT NULL, seller TEXT NOT NULL, offer_id TEXT NOT NULL,
        units INTEGER NOT NULL CHECK(units>0),requested_at INTEGER NOT NULL,
        seen_at INTEGER,seen_by TEXT REFERENCES users(id),
        PRIMARY KEY(order_id,seller), FOREIGN KEY(order_id,seller) REFERENCES portions(order_id,seller)
      );
      CREATE TABLE IF NOT EXISTS payment_events(event_id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES orders(id),body_hash TEXT NOT NULL,status TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS payments(order_id TEXT PRIMARY KEY REFERENCES orders(id),status TEXT NOT NULL CHECK(status IN ('not_started','pending','failed','cancelled','succeeded','refund_pending','refunded')),reference TEXT,provider TEXT);
      CREATE TABLE IF NOT EXISTS payment_exceptions(event_id TEXT PRIMARY KEY,order_id TEXT,kind TEXT NOT NULL,status TEXT,reference TEXT,amount INTEGER,provider TEXT,at INTEGER NOT NULL,resolved INTEGER NOT NULL DEFAULT 0 CHECK(resolved IN (0,1)));
      CREATE INDEX IF NOT EXISTS pending_payment_review ON payment_exceptions(order_id) WHERE resolved=0;
      ${applicationTables}
      ${deliveryTables}
      ${reviewTables}
      ${safetyTables}
      ${feedbackTables}
      ${supportTables}
      ${merchantSupportTables}
      ${questionTables}
      ${priceTables}
      ${shipmentTables}
      ${returnScanTables}
      ${this.testMailbox ? withdrawalTables : ""}
      ${orderIndexes}
      CREATE TABLE IF NOT EXISTS order_lifecycle(order_id TEXT PRIMARY KEY REFERENCES orders(id),cancel_requested INTEGER NOT NULL DEFAULT 0,expires INTEGER NOT NULL,reason TEXT);
      ${inventoryTables}
      INSERT OR IGNORE INTO order_lifecycle(order_id,expires) SELECT id,created+900000 FROM orders;
      CREATE TABLE IF NOT EXISTS audit(seq INTEGER PRIMARY KEY AUTOINCREMENT,actor TEXT NOT NULL,action TEXT NOT NULL,resource TEXT NOT NULL,at INTEGER NOT NULL,change TEXT NOT NULL);
    `);
    if (
      !this.db
        .prepare("PRAGMA table_info(payments)")
        .all()
        .some((column) => column.name === "provider")
    )
      this.db.exec("ALTER TABLE payments ADD COLUMN provider TEXT");
    this.journal = new CommandJournal({
      path,
      now,
      authorize: (principal, company) =>
        principal === this.worker &&
        this.db
          .prepare("SELECT 1 FROM sellers WHERE company=?")
          .get(company) !== undefined,
    });
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS command_application ON audit(action,json_extract(change,'$.command'),resource) WHERE json_valid(change);
      CREATE INDEX IF NOT EXISTS command_reviews ON audit(resource,action,seq);
      CREATE INDEX IF NOT EXISTS command_activity ON channel_commands(source,updated_at,id);
    `);
    this.worker = Object.freeze({ internalWorker: randomUUID() });
  }
  close() {
    this.journal.close();
    this.db.close();
  }
  tx(fn) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const out = fn();
      this.db.exec("COMMIT");
      return out;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  audit(actor, action, resource, change) {
    this.db
      .prepare(
        "INSERT INTO audit(actor,action,resource,at,change) VALUES (?,?,?,?,?)",
      )
      .run(actor, action, resource, this.now(), canonical(change));
  }
  /** Bootstrap is a local operator API, NEVER an HTTP route; password must not be committed. */
  bootstrap({ sellers, users, offers, products = [] }) {
    if (this.db.prepare("SELECT 1 FROM users LIMIT 1").get())
      fail("ALREADY_INITIALIZED", 409);
    this.tx(() => {
      for (const s of sellers)
        this.db
          .prepare("INSERT INTO sellers VALUES (?,?,?,?)")
          .run(id(s.id), id(s.company), s.name, "review");
      const invited = new Set(
        sellers.filter((s) => s.invitation === true).map((s) => s.id),
      );
      for (const seller of invited)
        this.db
          .prepare("INSERT INTO shop_invitations VALUES(?,?)")
          .run(seller, this.now());
      for (const u of users) {
        if (
          !["admin", "seller"].includes(u.role) ||
          (u.role === "seller" && !u.seller) ||
          typeof u.password !== "string" ||
          u.password.length < 16 ||
          u.password.length > 128
        )
          fail("INVALID_BOOTSTRAP");
        const salt = secret();
        this.db
          .prepare("INSERT INTO users VALUES (?,?,?,?,?,?,1)")
          .run(
            id(u.id),
            u.email.toLowerCase(),
            salt,
            scryptSync(u.password, salt, 64).toString("hex"),
            u.role,
            u.seller ?? null,
          );
      }
      installSheets(this.db, products, offers);
      for (const o of offers)
        this.db
          .prepare("INSERT INTO offers VALUES (?,?,?,?,?,?,1,?,?)")
          .run(
            id(o.id),
            id(o.product),
            id(o.sku),
            id(o.seller),
            integer(o.price, 1, 100_000_000),
            integer(o.pack, 1, 100),
            invited.has(o.seller) || productBlock(this.db, o.product)
              ? "draft"
              : "published",
            canonical(o.info),
          );
      this.audit("local-bootstrap", "initialize", "synthetic-test", {
        sellers: sellers.map((s) => s.id),
        users: users.map((u) => u.id),
      });
    });
  }
  createSession(user = null) {
    const token = secret(),
      owner = user ? "user:" + user : "guest:" + randomUUID();
    this.db
      .prepare("INSERT INTO sessions VALUES (?,?,?,?)")
      .run(hash(token), owner, user, this.now() + 30 * 86400_000);
    return { token, principal: this.identity(token) };
  }
  identity(token) {
    if (typeof token !== "string" || token.length > 100) return null;
    const row = this.db
      .prepare(
        `SELECT s.owner,s.expires,s.user,u.role,u.seller,u.enabled FROM sessions s LEFT JOIN users u ON u.id=s.user WHERE s.token=?`,
      )
      .get(hash(token));
    if (!row || row.expires <= this.now() || (row.user && !row.enabled))
      return null;
    return {
      owner: row.owner,
      user: row.user,
      role: row.role ?? "guest",
      seller: row.seller,
    };
  }
  require(token, role) {
    const p = this.identity(token);
    if (!p) fail("AUTH_REQUIRED", 401);
    if (role && p.role !== role) fail("FORBIDDEN", 403);
    return p;
  }
  login(email, password, oldToken, clientKey) {
    if (
      typeof email !== "string" ||
      email.length > 254 ||
      typeof password !== "string" ||
      password.length > 128
    )
      fail("INVALID_LOGIN", 401);
    const bucket = hash(String(clientKey));
    const attempt = this.db
      .prepare("SELECT * FROM login_attempts WHERE key=?")
      .get(bucket);
    if (attempt && attempt.until_at > this.now() && attempt.attempts >= 8)
      fail("LOGIN_RATE_LIMIT", 429);
    const u = this.db
      .prepare("SELECT * FROM users WHERE email=?")
      .get(email.toLowerCase());
    const candidate = scryptSync(password, u?.salt ?? "invalid-user-salt", 64);
    if (
      !u?.enabled ||
      !timingSafeEqual(candidate, Buffer.from(u.password, "hex"))
    ) {
      this.db
        .prepare(
          `INSERT INTO login_attempts VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN until_at<=? THEN 1 ELSE attempts+1 END,until_at=?`,
        )
        .run(bucket, this.now() + 900_000, this.now(), this.now() + 900_000);
      fail("INVALID_LOGIN", 401);
    }
    return this.tx(() => {
      if (oldToken)
        this.db
          .prepare("DELETE FROM sessions WHERE token=?")
          .run(hash(oldToken));
      this.db.prepare("DELETE FROM login_attempts WHERE key=?").run(bucket);
      const s = this.createSession(u.id);
      this.audit(u.id, "login", u.id, {});
      return s;
    });
  }
  logout(token) {
    if (token)
      this.db.prepare("DELETE FROM sessions WHERE token=?").run(hash(token));
  }
  approve(token, seller, state) {
    const p = this.require(token, "admin");
    if (!["approved", "suspended"].includes(state)) fail("INVALID_STATE");
    if (p.seller === seller) fail("INDEPENDENT_REVIEW_REQUIRED", 403);
    return this.tx(() => {
      const old = this.db
        .prepare("SELECT * FROM sellers WHERE id=?")
        .get(id(seller));
      if (!old) fail("NOT_FOUND", 404);
      if (enrollmentRequired(this.db, seller))
        fail("APPLICATION_REQUIRED", 409);
      this.db
        .prepare("UPDATE sellers SET state=? WHERE id=?")
        .run(state, seller);
      if (state === "suspended") closePricesOnSuspension(this, p, seller);
      this.audit(p.user, "seller-review", seller, {
        before: old.state,
        after: state,
      });
      return { id: seller, state };
    });
  }
  setUserEnabled(token, user, enabled) {
    const p = this.require(token, "admin");
    if (user === p.user || typeof enabled !== "boolean")
      fail("INVALID_USER_CHANGE");
    return this.tx(() => {
      if (!this.db.prepare("SELECT 1 FROM users WHERE id=?").get(id(user)))
        fail("NOT_FOUND", 404);
      this.db
        .prepare("UPDATE users SET enabled=? WHERE id=?")
        .run(enabled ? 1 : 0, user);
      this.audit(p.user, "user-enabled", user, { enabled });
    });
  }
  /** The existing published/draft schema stays readable. Review is a versioned draft submission. */
  operatorOffers(token) {
    const p = this.require(token);
    if (!["seller", "admin"].includes(p.role)) fail("FORBIDDEN", 403);
    const sql = `SELECT o.*,s.company,s.name AS seller_name,s.state AS seller_state,
      r.submitted_at FROM offers o JOIN sellers s ON s.id=o.seller
      LEFT JOIN offer_submissions r ON r.offer_id=o.id AND r.version=o.version`;
    const rows =
      p.role === "admin"
        ? this.db.prepare(sql + " ORDER BY o.id").all()
        : this.db
            .prepare(sql + " WHERE o.seller=? ORDER BY o.id")
            .all(p.seller);
    return rows.map(({ info, ...row }) => ({
      ...row,
      info: parse(info),
      state: row.submitted_at !== null ? "review" : row.state,
      supported: this.isBoundOffer(row),
      productIssue: productBlock(this.db, row.product),
    }));
  }
  isBoundOffer(offer) {
    const receiver = this.receivers[offer.company];
    return (
      !!receiver &&
      (!receiver.supportsOffer || receiver.supportsOffer(offer) === true)
    );
  }
  setPrice(token, offerId, price, version) {
    return this.offerDecision(token, offerId, version, "edit", price);
  }
  submitOffer(token, offerId, version) {
    return this.offerDecision(token, offerId, version, "submit");
  }
  reviewOffer(token, offerId, version, decision) {
    if (!["publish", "return"].includes(decision)) fail("INVALID_ACTION");
    return this.offerDecision(token, offerId, version, decision);
  }
  offerDecision(token, offerId, version, action, price) {
    const actor = this.require(token);
    const reviewing = action === "publish" || action === "return";
    if (!["submit", "edit", "publish", "return"].includes(action))
      fail("INVALID_ACTION");
    if (
      (reviewing && actor.role !== "admin") ||
      (action === "submit" && actor.role !== "seller")
    )
      fail("FORBIDDEN", 403);
    if (action === "edit") integer(price, 1, 100_000_000);
    integer(version, 1, 1_000_000);
    return this.tx(() => {
      const offer = this.db
        .prepare(
          `SELECT o.*,s.company,s.state AS seller_state,r.submitted_by
        FROM offers o JOIN sellers s ON s.id=o.seller
        LEFT JOIN offer_submissions r ON r.offer_id=o.id AND r.version=o.version
        WHERE o.id=?`,
        )
        .get(id(offerId));
      if (
        !offer ||
        (actor.role !== "admin" &&
          (actor.role !== "seller" || actor.seller !== offer.seller))
      )
        fail("NOT_FOUND", 404);
      if (reviewing && actor.seller === offer.seller)
        fail("INDEPENDENT_REVIEW_REQUIRED", 403);
      if (offer.version !== version) fail("STALE_OFFER", 409);
      if (action === "edit" && priceHeld(this.db, offer.seller, offer.id))
        fail("PRICE_SHEET_PENDING", 409);
      if (offer.seller_state !== "approved" && action !== "return")
        fail("SELLER_SUSPENDED", 403);
      if (
        (action === "submit" &&
          (offer.state !== "draft" || offer.submitted_by)) ||
        (reviewing &&
          (!offer.submitted_by ||
            offer.state !== "draft" ||
            offer.submitted_by === actor.user))
      )
        fail("INVALID_TRANSITION", 409);
      if (action === "publish" || action === "submit") {
        const issue = productBlock(this.db, offer.product);
        if (issue)
          fail(
            issue === "recall" ? "PRODUCT_RECALLED" : "PRODUCT_INFO_REQUIRED",
            409,
          );
      }
      if (action === "publish" && !this.isBoundOffer(offer))
        fail("OFFER_BINDING_REQUIRED", 409);
      const state = action === "publish" ? "published" : "draft";
      const before = offer.submitted_by ? "review" : offer.state;
      const after = action === "submit" ? "review" : state;
      const nextPrice = action === "edit" ? price : offer.price;
      this.db
        .prepare(
          "UPDATE offers SET state=?,price=?,version=version+1 WHERE id=?",
        )
        .run(state, nextPrice, offer.id);
      this.db
        .prepare("DELETE FROM offer_submissions WHERE offer_id=?")
        .run(offer.id);
      if (action === "submit") {
        this.db
          .prepare("INSERT INTO offer_submissions VALUES (?,?,?,?)")
          .run(offer.id, version + 1, actor.user, this.now());
      }
      this.audit(
        actor.user,
        action === "edit" ? "offer-price" : "offer-" + action,
        offer.id,
        {
          before: offer.price,
          after: nextPrice,
          from: before,
          to: after,
          version: version + 1,
        },
      );
      return {
        id: offer.id,
        price: nextPrice,
        state: after,
        version: version + 1,
      };
    });
  }
  catalogCompanies() {
    return this.db
      .prepare(`SELECT DISTINCT s.company ${publicOffers} ORDER BY s.company`)
      .all()
      .map((row) => row.company);
  }
  catalog(offerIds) {
    const sheets = new Map();
    const scope = offerIds
      ? `AND o.id IN (${offerIds.map(() => "?").join(",")})`
      : "";
    return this.db
      .prepare(
        `SELECT o.*,s.company,s.name seller_name,p.public_info ${publicOffers} ${scope} ORDER BY o.id`,
      )
      .all(...(offerIds ?? []))
      .map(({ public_info, ...o }) => {
        if (!sheets.has(o.product)) sheets.set(o.product, parse(public_info));
        return {
          ...o,
          info: parse(o.info),
          productInfo: sheets.get(o.product),
        };
      });
  }
  priceLines(lines, country, unavailable = "OFFER_UNAVAILABLE") {
    const offers = this.catalog(lines.map((l) => l.offerId));
    return lines.map((l) => {
      const o = offers.find((o) => o.id === l.offerId);
      if (o && !this.receivers[o.company]) fail("WMS_NOT_CONNECTED", 503);
      if (o && !this.isBoundOffer(o)) fail("OFFER_BINDING_REQUIRED", 409);
      if (!o || (o.info.countries && !o.info.countries.includes(country)))
        fail(unavailable, 409);
      return {
        offerId: o.id,
        productId: o.product,
        skuId: o.sku,
        sellerId: o.seller,
        company: o.company,
        title: o.info.title,
        sellerName: o.seller_name,
        variant: o.info.variant,
        packQuantity: o.pack,
        unitPriceCents: o.price,
        quantity: integer(l.quantity, 1, 10),
        version: o.version,
      };
    });
  }
  async quote(token, { lines, shippingMethod = "standaard", country = "NL" }) {
    const p = this.require(token, "guest");
    if (
      !Array.isArray(lines) ||
      !isCountry(country) ||
      lines.length < 1 ||
      lines.length > 30 ||
      lines.some((l) => typeof l?.offerId !== "string") ||
      new Set(lines.map((l) => l.offerId)).size !== lines.length ||
      !["standaard", "express"].includes(shippingMethod)
    )
      fail("INVALID_CART");
    const policy = this.checkoutPolicy;
    const accepted = this.priceLines(lines, country);
    if (
      this.checkoutPolicy === "separate" &&
      new Set(accepted.map((l) => l.sellerId)).size > 1
    )
      fail("SEPARATE_CHECKOUT_REQUIRED", 422);
    // Availability is read from WMS, never a local quantity/reservation table. Receiver rechecks atomically at reserve.
    const rate = sellerRate(this, accepted, country);
    if (shippingMethod === "express" && !deliveryProfile(rate).express)
      fail("DELIVERY_METHOD_UNAVAILABLE", 422);
    for (const company of new Set(accepted.map((l) => l.company))) {
      const receiver = this.receivers[company];
      if (!receiver) fail("WMS_NOT_CONNECTED", 503);
      const availability = await receiver.availability();
      const totals = new Map();
      for (const l of accepted.filter((l) => l.company === company))
        totals.set(
          l.skuId,
          (totals.get(l.skuId) ?? 0) + l.quantity * l.packQuantity,
        );
      for (const [sku, quantity] of totals)
        if (!Number.isFinite(availability[sku]) || availability[sku] < quantity)
          fail("INSUFFICIENT_STOCK", 409);
    }
    // Never hold a SQLite transaction across a receiver call. Re-read all commercial
    // terms in the same transaction that freezes them after the last remote read.
    return this.tx(() => {
      if (this.require(token, "guest").owner !== p.owner)
        fail("FORBIDDEN", 403);
      if (
        policy !== this.checkoutPolicy ||
        !sameRate(rate, sellerRate(this, accepted, country)) ||
        canonical(accepted) !== canonical(this.priceLines(accepted, country))
      )
        fail("QUOTE_CHANGED", 409);
      const subtotal = accepted.reduce(
        (s, l) => s + l.unitPriceCents * l.quantity,
        0,
      );
      const shipping = deliveryPrice(shippingMethod, subtotal, rate);
      const quotedAt = this.now();
      const quote = {
        id: "quote-" + randomUUID(),
        lines: accepted,
        checkoutPolicy: this.checkoutPolicy,
        shippingPolicy: SHIPPING_POLICY,
        country,
        subtotalCents: subtotal,
        shippingCents: shipping,
        totalCents: subtotal + shipping,
        shippingMethod,
        ...(rate && { deliveryRate: rate }),
        deliveryWindow: deliveryWindow(quotedAt, country, shippingMethod, rate),
        expiresAt: quotedAt + 300_000,
        currency: "EUR",
        tax: "synthetic-native-zero-v1",
      };
      // Fee terms never cross the public quote, customer order or warehouse payload.
      const terms = feeTerms(quote.lines, this.testFees);
      const frozen = terms.length
        ? { ...quote, illustrativeTerms: terms }
        : quote;
      this.db
        .prepare("INSERT INTO quotes VALUES (?,?,?,?)")
        .run(quote.id, p.owner, canonical(frozen), quote.expiresAt);
      return quote;
    });
  }
  place(token, { quoteId, checkout, idempotencyKey }) {
    const p = this.require(token, "guest");
    id(idempotencyKey);
    id(quoteId);
    if (!checkout || typeof checkout !== "object" || Array.isArray(checkout))
      fail("INVALID_ADDRESS");
    const fields = [
      "firstName",
      "lastName",
      "email",
      "phone",
      "street",
      "houseNumber",
      "addition",
      "postalCode",
      "city",
      "country",
    ];
    if (Object.keys(checkout).some((k) => !fields.includes(k)))
      fail("UNEXPECTED_CHECKOUT_FIELD");
    for (const field of fields)
      if (
        typeof checkout[field] !== "string" ||
        checkout[field].length > 200 ||
        (!["addition"].includes(field) && !checkout[field].trim())
      )
        fail("INVALID_ADDRESS");
    checkout = Object.fromEntries(
      fields.map((field) => [field, checkout[field].trim()]),
    );
    if (
      Object.values(checkout).some((value) =>
        /[\u0000-\u001f\u007f]/.test(value),
      )
    )
      fail("INVALID_ADDRESS");
    checkout.email = checkout.email.toLowerCase();
    checkout.country = checkout.country.toUpperCase();
    checkout.postalCode = checkout.postalCode.toUpperCase();
    const person = /^[\p{L}][\p{L}\s'.-]{0,59}$/u;
    if (
      !person.test(checkout.firstName) ||
      !person.test(checkout.lastName) ||
      addressHasContact(checkout) ||
      checkout.email.length > 120 ||
      checkout.phone.length > 30 ||
      !/^\d{1,5}$/.test(checkout.houseNumber) ||
      (checkout.addition && !/^[\p{L}\d-]{1,6}$/u.test(checkout.addition)) ||
      !acceptsPhone(checkout.phone, checkout.country)
    )
      fail("INVALID_ADDRESS");
    if (!acceptsPostalCode(checkout.country, checkout.postalCode))
      fail("INVALID_ADDRESS");
    if (
      !/^[^\s@]+@[^\s@]+[.]test$/.test(checkout.email) ||
      !isCountry(checkout.country)
    )
      fail("SYNTHETIC_ADDRESS_REQUIRED");
    const requestBody = canonical({ quoteId, checkout });
    const bodyHash = checkoutTag(token, requestBody);
    return this.tx(() => {
      const old = this.db
        .prepare("SELECT * FROM orders WHERE owner=? AND external_key=?")
        .get(p.owner, idempotencyKey);
      if (old) {
        const expected = old.body_hash.startsWith("v1.")
          ? bodyHash
          : hash(requestBody);
        if (old.body_hash !== expected) fail("IDEMPOTENCY_CONFLICT", 409);
        return this.order(token, old.id);
      }
      const q = this.db
        .prepare("SELECT * FROM quotes WHERE id=? AND owner=?")
        .get(quoteId, p.owner);
      if (!q || q.expires <= this.now()) fail("QUOTE_EXPIRED", 409);
      if (this.db.prepare("SELECT 1 FROM orders WHERE quote_id=?").get(quoteId))
        fail("QUOTE_ALREADY_USED", 409);
      const quote = parse(q.body);
      if (
        canonical(quote.illustrativeTerms ?? []) !==
          canonical(feeTerms(quote.lines, this.testFees)) ||
        quote.country !== checkout.country ||
        quote.checkoutPolicy !== this.checkoutPolicy ||
        quote.shippingPolicy !== SHIPPING_POLICY ||
        !sameRate(
          quote.deliveryRate,
          sellerRate(this, quote.lines, quote.country),
        ) ||
        (quote.deliveryWindow !== undefined &&
          (!validWindow(
            quote.deliveryWindow,
            quote.country,
            quote.shippingMethod,
            quote.deliveryRate,
          ) ||
            quote.deliveryWindow.quotedAt + 300_000 !== q.expires)) ||
        quote.shippingCents !==
          deliveryPrice(
            quote.shippingMethod,
            quote.subtotalCents,
            quote.deliveryRate,
          ) ||
        quote.totalCents !== quote.subtotalCents + quote.shippingCents
      )
        fail("QUOTE_CHANGED", 409);
      if (
        canonical(quote.lines) !==
        canonical(this.priceLines(quote.lines, quote.country, "QUOTE_CHANGED"))
      )
        fail("QUOTE_CHANGED", 409);
      const orderId = "BVT-TEST-" + randomUUID();
      this.db.prepare("INSERT INTO orders VALUES (?,?,?,?,?,?,?)").run(
        orderId,
        p.owner,
        idempotencyKey,
        bodyHash,
        quoteId,
        canonical({
          ...quote,
          checkout: shippingFields(checkout),
          buyerContact: protectContact(
            token,
            { order: orderId, owner: p.owner, quote: quoteId },
            checkout,
          ),
        }),
        this.now(),
      );
      for (const seller of new Set(quote.lines.map((l) => l.sellerId)))
        this.db
          .prepare(
            "INSERT INTO portions VALUES (?,?,?,'pending_reservation','{}')",
          )
          .run(
            orderId,
            seller,
            quote.lines.find((l) => l.sellerId === seller).company,
          );
      this.db
        .prepare(
          "INSERT INTO payments(order_id,status,reference) VALUES (?,'not_started',NULL)",
        )
        .run(orderId);
      this.db
        .prepare("INSERT INTO order_lifecycle(order_id,expires) VALUES (?,?)")
        .run(orderId, this.now() + 900000);
      requireInventory(this, orderId);
      this.audit(p.user ?? p.owner, "order-created", orderId, {
        quote: quoteId,
      });
      return this.order(token, orderId);
    });
  }
  /** Resolve one interrupted checkout for its original buyer, with no address or payment data. */
  checkoutResult(token, key) {
    const { owner } = this.require(token);
    const row = this.db
      .prepare("SELECT id,body FROM orders WHERE owner=? AND external_key=?")
      .get(owner, id(key));
    if (!row) return { order: null };
    return {
      order: {
        id: row.id,
        lines: parse(row.body).lines.map(({ offerId, quantity }) => ({
          offerId,
          quantity,
        })),
      },
    };
  }
  requestReturn(token, orderId, offerId, units, round = 1) {
    return recordNotice(this, token, orderId, id(offerId), units, round);
  }
  seeReturn(token, orderId, sellerId, round = 1) {
    const principal = this.require(token, "seller");
    if (principal.seller !== id(sellerId)) fail("FORBIDDEN", 403);
    this.tx(() => {
      if (
        this.db.prepare("SELECT state FROM sellers WHERE id=?").get(sellerId)
          ?.state !== "approved"
      )
        fail("SELLER_SUSPENDED", 403);
      const order = this.order(token, orderId);
      const part = order.portions.find((p) => p.sellerId === sellerId);
      if (!part) fail("NOT_FOUND", 404);
      if (round !== roundOf(part)) changed();
      const notice = part.returnNotice;
      if (!notice) fail("NOT_FOUND", 404);
      if (notice.seenAt) return;
      this.db
        .prepare(
          "UPDATE return_notices SET seen_at=?,seen_by=? WHERE order_id=? AND seller=? AND seen_at IS NULL",
        )
        .run(this.now(), principal.user, orderId, sellerId);
      this.audit(principal.user, "return-notice-seen", orderId, {
        seller: sellerId,
        ...(round > 1 && { round }),
      });
    });
    return this.order(token, orderId);
  }
  order(token, orderId) {
    return this.#readOrder(token, orderId);
  }
  // Internal reconciliation only. A multi-shop checkout must be narrowed
  // before parsing references or attributing return and shipment evidence.
  reviewPortion(token, orderId, sellerId) {
    const order = this.#readOrder(token, orderId, id(sellerId));
    if (order.portions.length !== 1 || !order.lines.length)
      fail("NOT_FOUND", 404);
    return {
      id: order.id,
      createdAt: order.createdAt,
      lines: order.lines,
      portions: order.portions,
      cancellationRequested: order.cancellationRequested,
      payment: { mode: order.payment.mode, status: order.payment.status },
      cases: order.cases.map(({ state }) => ({ state })),
    };
  }
  #readOrder(token, orderId, reviewedSeller) {
    const p = this.require(
      token,
      reviewedSeller !== undefined ? "admin" : undefined,
    );
    const row = this.db
      .prepare("SELECT * FROM orders WHERE id=?")
      .get(id(orderId));
    if (!row) fail("NOT_FOUND", 404);
    const body = parse(row.body);
    const allowed =
      p.role === "admin" ||
      row.owner === p.owner ||
      (p.role === "seller" && body.lines.some((l) => l.sellerId === p.seller));
    if (!allowed) fail("NOT_FOUND", 404);
    const sellerView = p.role === "seller" || reviewedSeller !== undefined;
    const sellerScope = sellerView ? (reviewedSeller ?? p.seller) : null;
    const notices = new Map(
      this.db
        .prepare("SELECT * FROM return_notices WHERE order_id=?")
        .all(orderId)
        .filter((row) => !sellerView || row.seller === sellerScope)
        .map((row) => [
          row.seller,
          {
            sellerId: row.seller,
            offerId: row.offer_id,
            units: row.units,
            requestedAt: new Date(row.requested_at).toISOString(),
            ...(row.seen_at == null
              ? {}
              : { seenAt: new Date(row.seen_at).toISOString() }),
          },
        ]),
    );
    const portions = this.db
      .prepare("SELECT * FROM portions WHERE order_id=?")
      .all(orderId)
      .filter((x) => !sellerView || x.seller === sellerScope)
      .map((x) => ({
        sellerId: x.seller,
        company: x.company,
        state: x.state,
        ...readReferences(parse(x.refs)),
        ...(notices.has(x.seller)
          ? { returnNotice: notices.get(x.seller) }
          : {}),
      }));
    const lines = body.lines.filter(
      (l) => !sellerView || l.sellerId === sellerScope,
    );
    const subtotal = lines.reduce(
      (s, l) => s + l.quantity * l.unitPriceCents,
      0,
    );
    const { provider: paymentProvider, ...payment } = this.db
      .prepare(
        "SELECT status,reference,provider FROM payments WHERE order_id=?",
      )
      .get(orderId);
    const pendingReview = !!this.db
      .prepare(
        "SELECT 1 FROM payment_exceptions WHERE order_id=? AND resolved=0 LIMIT 1",
      )
      .get(orderId);
    const lifecycle = this.db
      .prepare("SELECT * FROM order_lifecycle WHERE order_id=?")
      .get(orderId);
    const tracked = portions.map((part) => ({
      ...part,
      ...withdrawalsFor(this, orderId, part, lines, p, payment),
      ...shipmentView(
        this,
        orderId,
        part,
        p.role === "admin",
        lines.filter((l) => l.sellerId === part.sellerId),
      ),
    }));
    return {
      id: orderId,
      ...(p.role === "guest"
        ? {
            feedback: buyerFeedback(this.db, orderId, lines, tracked, payment),
          }
        : {}),
      cases: casesForOrder(this.db, orderId, sellerScope, p),
      productNotices: orderNotices(this.db, orderId, lines, sellerView),
      cancellationRequested: !!lifecycle.cancel_requested,
      reservationExpiresAt: new Date(lifecycle.expires).toISOString(),
      createdAt: new Date(row.created).toISOString(),
      lines,
      portions: tracked.map((part) => ({
        ...part,
        ...readReturnScan(this, orderId, part, lines),
        ...(this.testInvoicing && {
          testDocuments: this.testInvoicing.documents(orderId, part),
        }),
        ...returnView(
          this.receivers[part.company],
          part,
          body,
          paymentProvider,
          p.role !== "guest",
        ),
        ...(p.role !== "guest" &&
          this.receivers[part.company]?.returnInspection ===
            "test-quarantine-v1" &&
          part.references.return?.disposition === "quarantine" && {
            inspection: part.references.inspect?.disposition ?? "quarantine",
          }),
        ...(["seller", "admin"].includes(p.role)
          ? sellerStatement(
              body,
              part,
              { ...payment, pendingReview },
              paymentProvider,
            )
          : {}),
        ...parcelSummary(
          this,
          orderId,
          part,
          lines.filter((l) => l.sellerId === part.sellerId),
          p.role !== "guest" && !pendingReview && !lifecycle.cancel_requested,
          payment,
        ),
        refund: refundView(this.db, orderId, part, {
          provider: paymentProvider,
        }),
        invoiceBlocked:
          !!(body.shippingCents || body.deliveryRate) &&
          !deliveryCharge(this.receivers[part.company], body, part.sellerId),
        ...(p.role === "guest" &&
          buyerOptions({
            receiver: this.receivers[part.company],
            part,
            body,
            payment,
            provider: paymentProvider,
            cancelled: !!lifecycle.cancel_requested,
            pendingReview,
          })),
      })),
      subtotalCents: subtotal,
      shippingCents: sellerView ? null : body.shippingCents,
      totalCents: sellerView ? subtotal : body.totalCents,
      currency: "EUR",
      tax: body.tax,
      country: body.country ?? body.checkout.country,
      shippingMethod: body.shippingMethod,
      shippingPolicy: body.shippingPolicy ?? null,
      ...(body.deliveryWindow && { deliveryWindow: body.deliveryWindow }),
      ...(body.deliveryRate && { deliveryRate: body.deliveryRate }),
      checkoutPolicy: body.checkoutPolicy ?? null,
      payment: {
        ...payment,
        ...(paymentProvider === "simulated" &&
        payment.status === "cancelled" &&
        lifecycle.cancel_requested
          ? expiredPaymentNotice(this.db, orderId)
          : {}),
        mode: paymentProvider
          ? "provider:" + paymentProvider
          : "simulator-no-provider",
      },
      checkout:
        p.role === "guest"
          ? buyerFields(
              token,
              { order: orderId, owner: p.owner, quote: row.quote_id },
              body,
            )
          : staffShippingFields(body.checkout),
    };
  }
  list(token) {
    return orderWindow(this, token).orders;
  }
  inventoryRows(orderId) {
    return inventoryRows(this, orderId);
  }
  async #confirmInventory(orderId) {
    try {
      await commitInventory(this, orderId);
    } catch (error) {
      // Cancel the whole unpaid checkout using the frozen order, even if a
      // seller's session expired while a remote commit was outstanding.
      await this.#cancelReservations(
        orderId,
        "inventory-not-confirmed",
        "reservation-worker",
      );
      throw error;
    }
  }
  async reserveOrder(token, orderId) {
    const principal = this.require(token),
      order = this.order(token, orderId);
    if (
      principal.role !== "admin" &&
      this.db.prepare("SELECT owner FROM orders WHERE id=?").get(orderId)
        ?.owner !== principal.owner
    )
      fail("FORBIDDEN", 403);
    if (
      this.db
        .prepare(
          "SELECT cancel_requested FROM order_lifecycle WHERE order_id=?",
        )
        .get(orderId).cancel_requested
    )
      return this.cancelUnpaid(token, orderId, "retry-cancellation");
    if (order.productNotices.length && order.payment.status === "not_started")
      return this.cancelUnpaid(token, orderId, "product-recalled");
    const guarded = usesInventory(this, orderId);
    if (guarded) {
      const reason = stopReason(this, orderId);
      if (reason) return this.cancelUnpaid(token, orderId, reason);
      if (order.payment.status !== "not_started") return order;
    }
    const body = JSON.parse(
      this.db.prepare("SELECT body FROM orders WHERE id=?").get(orderId).body,
    );
    // Unified-inventory hold first: if stock cannot be held, no native
    // reservation is attempted and the order stays unpaid/pending.
    try {
      await reserveInventory(this, orderId);
    } catch (error) {
      if (error.message === "RESERVATION_EXPIRED")
        await this.#cancelReservations(
          orderId,
          "reservation-expired",
          "reservation-worker",
        );
      throw error;
    }
    for (const portion of order.portions) {
      if (portion.state !== "pending_reservation") continue;
      if (guarded) {
        const reason = stopReason(this, orderId);
        if (reason) return this.cancelUnpaid(token, orderId, reason);
        if (stockState(this, orderId).status !== "not_started")
          return this.order(token, orderId);
      }
      const receiver = this.receivers[portion.company];
      if (!receiver) continue;
      const intent = this.journal.enqueue(this.worker, {
        company: portion.company,
        source: "borvat-test",
        operation: "reserve",
        externalKey: orderId + ":" + portion.sellerId + ":reserve",
        payload: {
          orderId,
          sellerId: portion.sellerId,
          lines: body.lines.filter((l) => l.sellerId === portion.sellerId),
          references: {},
        },
      });
      if (
        this.db
          .prepare(
            "SELECT cancel_requested FROM order_lifecycle WHERE order_id=?",
          )
          .get(orderId).cancel_requested
      )
        continue;
      const result = await this.journal.run(
        this.worker,
        portion.company,
        intent.id,
        receiver,
      );
      this.tx(() => {
        if (result.state === "completed" && result.result?.native) {
          const changed = this.db
            .prepare(
              "UPDATE portions SET state='reserved',refs=? WHERE order_id=? AND seller=? AND state='pending_reservation'",
            )
            .run(
              canonical({ reserve: result.result.native }),
              orderId,
              portion.sellerId,
            );
          if (changed.changes)
            this.audit(principal.user ?? principal.owner, "reserve", orderId, {
              seller: portion.sellerId,
              command: intent.id,
              references: result.result.references,
            });
        } else if (result.state === "rejected")
          this.db
            .prepare(
              "UPDATE portions SET state='reservation_rejected' WHERE order_id=? AND seller=? AND state='pending_reservation'",
            )
            .run(orderId, portion.sellerId);
      });
    }
    const portions = this.db
      .prepare("SELECT * FROM portions WHERE order_id=?")
      .all(orderId);
    if (guarded) {
      const reason = stopReason(this, orderId);
      if (reason) return this.cancelUnpaid(token, orderId, reason);
    }
    if (portions.some((p) => p.state === "reservation_rejected")) {
      // Across independent companies, compensate confirmed holds before allowing payment.
      for (const portion of portions.filter((p) => p.state === "reserved")) {
        const receiver = this.receivers[portion.company];
        const intent = this.journal.enqueue(this.worker, {
          company: portion.company,
          source: "borvat-test",
          operation: "cancel",
          externalKey: orderId + ":" + portion.seller + ":cancel",
          payload: {
            orderId,
            sellerId: portion.seller,
            lines: body.lines.filter((l) => l.sellerId === portion.seller),
            references: JSON.parse(portion.refs),
          },
        });
        const result = await this.journal.run(
          this.worker,
          portion.company,
          intent.id,
          receiver,
        );
        if (result.state === "completed")
          this.tx(() => {
            this.db
              .prepare(
                "UPDATE portions SET state='cancelled',refs=? WHERE order_id=? AND seller=? AND state='reserved'",
              )
              .run(
                canonical({
                  ...JSON.parse(portion.refs),
                  cancel: result.result.native,
                }),
                orderId,
                portion.seller,
              );
            this.audit(
              "reservation-worker",
              "compensate-reservation",
              orderId,
              { seller: portion.seller, command: intent.id },
            );
          });
      }
    }
    if (
      this.db
        .prepare(
          "SELECT cancel_requested FROM order_lifecycle WHERE order_id=?",
        )
        .get(orderId).cancel_requested
    )
      return this.cancelUnpaid(token, orderId, "retry-cancellation");
    const current = this.db
      .prepare("SELECT state FROM portions WHERE order_id=?")
      .all(orderId);
    if (current.length && current.every((p) => p.state === "reserved")) {
      // Order confirmed: commit the inventory holds. If a hold expired,
      // cancel the unpaid order (releasing native + inventory) instead
      // of letting payment proceed without stock.
      await this.#confirmInventory(orderId);
      if (guarded) {
        const reason = stopReason(this, orderId);
        if (reason) return this.cancelUnpaid(token, orderId, reason);
      }
    }
    return this.order(token, orderId);
  }
  async cancelUnpaid(token, orderId, reason = "buyer-cancellation") {
    const principal = this.require(token);
    this.order(token, orderId);
    if (
      principal.role !== "admin" &&
      this.db.prepare("SELECT owner FROM orders WHERE id=?").get(orderId)
        ?.owner !== principal.owner
    )
      fail("FORBIDDEN", 403);
    if (typeof reason !== "string" || !reason.trim() || reason.length > 200)
      fail("INVALID_REASON");
    await this.#cancelReservations(
      orderId,
      reason,
      principal.user ?? principal.owner,
    );
    return this.order(token, orderId);
  }
  #requestCancellation(orderId, reason, actor) {
    this.tx(() => {
      const payment = this.db
        .prepare("SELECT status FROM payments WHERE order_id=?")
        .get(orderId);
      if (!["not_started", "failed", "cancelled"].includes(payment.status))
        fail("PAYMENT_RECONCILIATION_REQUIRED", 409);
      const changed = this.db
        .prepare(
          "UPDATE order_lifecycle SET cancel_requested=1,reason=? WHERE order_id=? AND cancel_requested=0",
        )
        .run(reason.trim(), orderId);
      if (changed.changes)
        this.audit(actor, "cancellation-requested", orderId, {
          reason: reason.trim(),
        });
    });
  }
  async #cancelReservations(orderId, reason, actor) {
    this.#requestCancellation(orderId, reason, actor);
    const body = JSON.parse(
      this.db.prepare("SELECT body FROM orders WHERE id=?").get(orderId).body,
    );
    for (let portion of this.db
      .prepare("SELECT * FROM portions WHERE order_id=?")
      .all(orderId)) {
      const receiver = this.receivers[portion.company];
      if (portion.state === "pending_reservation") {
        const reserve = this.db
          .prepare(
            "SELECT id FROM channel_commands WHERE company=? AND source='borvat-test' AND operation='reserve' AND external_key=?",
          )
          .get(portion.company, orderId + ":" + portion.seller + ":reserve");
        if (!reserve) {
          this.db
            .prepare(
              "UPDATE portions SET state='cancelled' WHERE order_id=? AND seller=? AND state='pending_reservation'",
            )
            .run(orderId, portion.seller);
          continue;
        }
        if (!receiver) continue;
        const known = await this.journal.run(
          this.worker,
          portion.company,
          reserve.id,
          receiver,
        );
        if (known.state === "rejected") {
          this.db
            .prepare(
              "UPDATE portions SET state='cancelled' WHERE order_id=? AND seller=? AND state='pending_reservation'",
            )
            .run(orderId, portion.seller);
          continue;
        }
        if (known.state !== "completed" || !known.result?.native) continue;
        this.db
          .prepare(
            "UPDATE portions SET state='reserved',refs=? WHERE order_id=? AND seller=? AND state='pending_reservation'",
          )
          .run(
            canonical({ reserve: known.result.native }),
            orderId,
            portion.seller,
          );
        portion = this.db
          .prepare("SELECT * FROM portions WHERE order_id=? AND seller=?")
          .get(orderId, portion.seller);
      }
      if (portion.state !== "reserved" || !receiver) continue;
      const intent = this.journal.enqueue(this.worker, {
        company: portion.company,
        source: "borvat-test",
        operation: "cancel",
        externalKey: orderId + ":" + portion.seller + ":cancel",
        payload: {
          orderId,
          sellerId: portion.seller,
          lines: body.lines.filter((l) => l.sellerId === portion.seller),
          references: JSON.parse(portion.refs),
        },
      });
      const result = await this.journal.run(
        this.worker,
        portion.company,
        intent.id,
        receiver,
      );
      if (result.state === "completed" && result.result?.native)
        this.tx(() => {
          const changed = this.db
            .prepare(
              "UPDATE portions SET state='cancelled',refs=? WHERE order_id=? AND seller=? AND state='reserved'",
            )
            .run(
              canonical({
                ...JSON.parse(portion.refs),
                cancel: result.result.native,
              }),
              orderId,
              portion.seller,
            );
          if (changed.changes)
            this.audit(
              "reservation-worker",
              "native-reservation-released",
              orderId,
              {
                seller: portion.seller,
                command: intent.id,
                references: result.result.references,
              },
            );
        });
    }
    // Unpaid cancellation / payment failure / expiry all funnel here:
    // release active holds and restock committed ones. A failure throws
    // so the caller can retry; recorded rows make the retry converge.
    await releaseInventory(this, orderId);
  }
  async expireUnpaid(token) {
    this.require(token, "admin");
    const rows = this.db
      .prepare(
        `SELECT l.order_id FROM order_lifecycle l JOIN payments p ON p.order_id=l.order_id
         WHERE (l.expires<=? OR l.cancel_requested=1 OR p.status IN ('failed','cancelled'))
           AND p.status IN ('not_started','failed','cancelled')
           AND (EXISTS(SELECT 1 FROM portions s WHERE s.order_id=l.order_id AND s.state IN ('reserved','pending_reservation'))
           OR EXISTS(SELECT 1 FROM inventory_order_reservations i WHERE i.order_id=l.order_id AND i.status IN ('active','committed'))
           OR EXISTS(SELECT 1 FROM inventory_operations o WHERE o.order_id=l.order_id)
           OR EXISTS(SELECT 1 FROM inventory_close_receipts c WHERE c.order_id=l.order_id AND c.confirmed=0))
         ORDER BY l.expires LIMIT 100`,
      )
      .all(this.now());
    const results = [],
      releaseErrors = [];
    for (const row of rows) {
      try {
        const order = await this.cancelUnpaid(
          token,
          row.order_id,
          stopReason(this, row.order_id) ?? "reservation-expired",
        );
        results.push({
          order: order.id,
          states: order.portions.map((p) => p.state),
        });
      } catch (error) {
        if (
          !(error instanceof CommerceError) ||
          error.message !== "RESERVATION_NOT_CONFIRMED"
        )
          throw error;
        releaseErrors.push({ order: row.order_id, code: error.message });
      }
    }
    return {
      mode: "manual-test-sweep; not a hosted scheduler",
      results,
      releaseErrors,
    };
  }
  async executePortion(
    token,
    orderId,
    sellerId,
    action,
    payload = {},
    externalKey = action,
    round = 1,
    verifyId,
  ) {
    const p = this.require(token);
    this.order(token, orderId);
    if (p.role !== "admin" && (p.role !== "seller" || p.seller !== sellerId))
      fail("FORBIDDEN", 403);
    if (
      p.role === "seller" &&
      this.db.prepare("SELECT state FROM sellers WHERE id=?").get(p.seller)
        ?.state !== "approved"
    )
      fail("SELLER_SUSPENDED", 403);
    const portion = this.db
      .prepare("SELECT * FROM portions WHERE order_id=? AND seller=?")
      .get(orderId, id(sellerId));
    if (!portion) fail("NOT_FOUND", 404);
    const receiver = this.receivers[portion.company];
    if (!receiver) fail("WMS_NOT_CONNECTED", 503);
    const scope = actionScope(
      parse(portion.refs),
      action,
      round,
      receiver,
      externalKey,
    );
    const refs = scope.refs,
      body = parse(
        this.db.prepare("SELECT body FROM orders WHERE id=?").get(orderId).body,
      );
    const lifecycle = this.db
      .prepare("SELECT cancel_requested FROM order_lifecycle WHERE order_id=?")
      .get(orderId);
    if (lifecycle.cancel_requested && action !== "cancel")
      fail("ORDER_CANCELLATION_PENDING", 409);
    if (
      action === "cancel" &&
      !["not_started", "failed", "cancelled"].includes(
        this.db
          .prepare("SELECT status FROM payments WHERE order_id=?")
          .get(orderId).status,
      )
    )
      fail("PAYMENT_RECONCILIATION_REQUIRED", 409);
    const transitions = {
      reserve: ["pending_reservation", "reserved"],
      pick: ["reserved", "picked"],
      pack: ["picked", "packed"],
      ship: ["packed", "shipped"],
      invoice: ["shipped", "invoiced"],
      receipt: ["invoiced", "receipted"],
      return: [round > 1 ? "return_requested" : "receipted", "returned"],
      credit: ["returned", "credited"],
      refund: ["credited", "refund_recorded"],
      cancel: ["reserved", "cancelled"],
    };
    if (["reserve", "pick", "pack", "ship"].includes(action))
      checkOrderProducts(this.db, orderId, sellerId);
    // An inspected return is a stock decision. Recording it must never move
    // a credit or a refund back to an earlier state, even when they overlap.
    if (
      action === "refund" &&
      this.db
        .prepare("SELECT provider FROM payments WHERE order_id=?")
        .get(orderId).provider &&
      !refs.providerRefund
    )
      fail("REFUND_CHECK_REQUIRED", 409);
    const inspection = action === "inspect";
    if (inspection) {
      if (receiver.returnInspection !== "test-quarantine-v1")
        fail("INVALID_ACTION");
      if (
        (!scope.earlier &&
          !["returned", "credited", "refund_recorded"].includes(
            portion.state,
          )) ||
        refs.return?.disposition !== "quarantine"
      )
        fail("INVALID_TRANSITION", 409);
      if (
        externalKey !== action ||
        !["held", "released"].includes(payload?.disposition)
      )
        fail("INVALID_ACTION_PAYLOAD");
      if (payload.disposition === "released")
        checkOrderProducts(this.db, orderId, sellerId);
    }
    const saleLines = body.lines.filter((l) => l.sellerId === sellerId);
    const batch = parcelScope({
      receiver,
      action,
      externalKey,
      refs,
      payload,
      lines: saleLines,
    });
    if (
      batch &&
      this.db.prepare("SELECT state FROM sellers WHERE id=?").get(sellerId)
        ?.state !== "approved"
    )
      fail("SELLER_SUSPENDED", 403);
    const transition = batch
      ? transitionFor(batch, action)
      : inspection
        ? [portion.state, portion.state]
        : transitions[action];
    if (!Array.isArray(transition)) fail("INVALID_ACTION");
    const commandKey =
      orderId +
      ":" +
      sellerId +
      ":" +
      id(externalKey) +
      (batch?.parcel > 1 ? ":" + batch.parcel : round === 1 ? "" : ":" + round);
    const commandPayload = {
      orderId,
      sellerId,
      lines: saleLines,
      references: refs,
      ...(batch ? { batch } : payload),
      ...scope.extra,
    };
    // Refuse client field overriding the trusted order/identity/document bindings.
    if (
      !batch &&
      Object.keys(payload).some((k) =>
        inspection
          ? k !== "disposition"
          : !["quantity", "lineId", "reason"].includes(k),
      )
    )
      fail("INVALID_ACTION_PAYLOAD");
    if (action === "return") {
      // The test receiver accepts one distinct SKU in the selected seller's delivery.
      const matches = commandPayload.lines.filter(
        (line) => line.skuId === payload.lineId,
      );
      if (
        matches.length !== 1 ||
        !Number.isSafeInteger(payload.quantity) ||
        payload.quantity < 1 ||
        payload.quantity > matches[0].quantity * matches[0].packQuantity
      )
        fail("INVALID_RETURN_QUANTITY");
      if (
        round > 1 &&
        !creditSequence(
          commandPayload.lines,
          refs.invoice,
          scope.prior,
        )?.expected({
          lineId: payload.lineId,
          quantity: payload.quantity,
          reference: "pending:" + round,
          disposition: "quarantine",
        })
      )
        fail("INVALID_RETURN_QUANTITY");
    }
    const oldCommand = this.db
      .prepare(
        "SELECT id,state,envelope FROM channel_commands WHERE company=? AND source=? AND operation=? AND external_key=?",
      )
      .get(portion.company, "borvat-test", action, commandKey);
    if (
      verifyId !== undefined &&
      (p.role !== "admin" || !oldCommand || oldCommand.id !== verifyId)
    )
      fail("COMMAND_REVIEW_CHANGED", 409);
    if (action === "return" && !oldCommand) {
      // A later round always requires a fresh buyer notice.
      const notice = this.db
        .prepare(
          "SELECT offer_id,units FROM return_notices WHERE order_id=? AND seller=?",
        )
        .get(orderId, sellerId);
      if (
        (!notice && round > 1) ||
        (notice &&
          (notice.units !== payload.quantity ||
            !commandPayload.lines.some(
              (line) =>
                line.offerId === notice.offer_id &&
                line.skuId === payload.lineId,
            )))
      )
        fail("RETURN_NOTICE_MISMATCH", 409);
    }
    if (batch && !oldCommand) nextParcel(saleLines, refs, batch, action);
    if (portion.state !== transition[0] && !oldCommand)
      fail("INVALID_TRANSITION", 409);
    if (
      ["pick", "pack", "ship"].includes(action) &&
      this.db
        .prepare("SELECT status FROM payments WHERE order_id=?")
        .get(orderId).status !== "succeeded"
    )
      fail("PAYMENT_NOT_CONFIRMED", 409);
    if (
      batch &&
      this.db
        .prepare(
          "SELECT 1 FROM payment_exceptions WHERE order_id=? AND resolved=0 LIMIT 1",
        )
        .get(orderId)
    )
      fail("PAYMENT_RECONCILIATION_REQUIRED", 409);
    if (
      action === "invoice" &&
      (body.shippingCents !== 0 || body.deliveryRate)
    ) {
      const verified = deliveryCharge(receiver, body, sellerId);
      if (!verified) fail("SHIPPING_ACCOUNTING_BINDING_REQUIRED", 409);
      commandPayload.deliveryCharge = verified;
    }
    const documentAction = ["invoice", "credit", "receipt", "refund"].includes(
      action,
    );
    const issuer = (part, references) =>
      assignedIssuer(this, orderId, sellerId, part.company, references, part.state);
    const acceptedIssuer = documentAction
      ? issuer(portion, parse(portion.refs))
      : null;
    if (acceptedIssuer && (action === "invoice" || action === "credit")) {
      commandPayload.invoiceSource = acceptedIssuer;
    }
    // Freeze original dependencies on replay; only external command metadata can advance asynchronously.
    const frozen = oldCommand
      ? parse(oldCommand.envelope).payload
      : commandPayload;
    if (
      oldCommand &&
      canonical({ ...frozen, references: {} }) !==
        canonical({ ...commandPayload, references: {} })
    )
      fail("IDEMPOTENCY_CONFLICT", 409);
    const stockAction =
      ["reserve", "cancel"].includes(action) && usesInventory(this, orderId);
    if (stockAction && action === "reserve" && !oldCommand) {
      const checkOpen = () => {
        const reason = stopReason(this, orderId);
        if (reason === "reservation-expired") fail("RESERVATION_EXPIRED", 409);
        if (reason) fail("ORDER_CANCELLATION_PENDING", 409);
        if (stockState(this, orderId).status !== "not_started")
          fail("PAYMENT_RECONCILIATION_REQUIRED", 409);
      };
      checkOpen();
      await reserveInventory(this, orderId);
      checkOpen();
    }
    // The first pick keeps its original identity, so concurrent single and
    // split attempts cannot independently commit a different warehouse mode.
    let intent;
    try {
      intent = this.journal.enqueue(this.worker, {
        company: portion.company,
        source: "borvat-test",
        operation: action,
        externalKey: commandKey,
        payload: frozen,
      });
    } catch (e) {
      if (e?.message === "Idempotency payload conflict")
        fail("IDEMPOTENCY_CONFLICT", 409);
      throw e;
    }
    // The verified seller action is now durable. Do not let a buyer start
    // payment while a seller's cancellation is waiting for its receipt.
    if (stockAction && action === "cancel" && verifyId === undefined)
      this.#requestCancellation(orderId, "seller-cancellation", p.user);
    const result = await this.journal.run(
      this.worker,
      portion.company,
      intent.id,
      verifyId === undefined ? receiver : lookupOnly(receiver),
    );
    // Reauthorize after I/O, not a stale role snapshot. Native completion remains durable even if actor revoked.
    const currentPrincipal = this.require(token);
    this.order(token, orderId);
    if (
      currentPrincipal.role !== "admin" &&
      (currentPrincipal.role !== "seller" ||
        currentPrincipal.seller !== sellerId ||
        this.db
          .prepare("SELECT state FROM sellers WHERE id=?")
          .get(currentPrincipal.seller)?.state !== "approved")
    )
      fail("FORBIDDEN", 403);
    this.tx(() => {
      const current = this.db
        .prepare("SELECT * FROM portions WHERE order_id=? AND seller=?")
        .get(orderId, sellerId);
      const currentRefs = parse(current.refs);
      // Re-read inside the application transaction. A completed native
      // command is recoverable independently of the local state change.
      if (
        documentAction &&
        (current.company !== portion.company ||
          canonical(issuer(current, currentRefs)) !== canonical(acceptedIssuer))
      )
        fail("INVOICE_ROUTE_REQUIRED", 409);
      if (result.state === "completed") {
        const native = result.result.native;
        if (!native || typeof native !== "object")
          fail("NATIVE_EVIDENCE_MISSING", 502);
        if (frozen.invoiceSource) {
          if (!this.testInvoicing) fail("INVOICE_ROUTE_REQUIRED", 409);
          this.testInvoicing.confirm(action, intent.id, frozen, result.result);
        }
        if (batch && !result.result.references.includes(native.reference))
          fail("DISPATCH_EVIDENCE_INVALID", 502);
        if (
          frozen.deliveryCharge &&
          (native.currency !== frozen.deliveryCharge.currency ||
            native.totalCents !== frozen.deliveryCharge.totalCents ||
            native.shippingCents !== frozen.deliveryCharge.shippingCents ||
            canonical(native.shippingBasis ?? null) !==
              canonical(frozen.deliveryCharge.shippingBasis ?? null))
        )
          fail("SHIPPING_CONFIRMATION_MISMATCH", 409);
        if (
          receiver.returnInspection === "test-quarantine-v1" &&
          (inspection || action === "return")
        ) {
          const item = inspection ? frozen.references.return : frozen;
          if (
            !native.reference ||
            native.lineId !== item.lineId ||
            native.quantity !== item.quantity ||
            native.disposition !==
              (inspection ? frozen.disposition : "quarantine")
          )
            fail("INSPECTION_MISMATCH", 409);
        }
        if (
          action === "credit" &&
          receiver.creditContract === CREDIT_RULE &&
          !matchesCredit(
            native,
            frozen.lines,
            frozen.references.invoice,
            frozen.references.return,
            scope.prior,
          )
        )
          fail("CREDIT_NOT_CONFIRMED", 409);
        if (receiver.returnSeries === RETURN_SERIES) {
          if (
            action === "return" &&
            (!native.reference ||
              native.lineId !== frozen.lineId ||
              native.quantity !== frozen.quantity ||
              native.disposition !== "quarantine")
          )
            fail("INSPECTION_MISMATCH", 409);
          if (
            (action === "receipt" &&
              !cashMatches(native, frozen.references.invoice)) ||
            (action === "refund" &&
              !cashMatches(native, frozen.references.credit))
          )
            fail("REFUND_CHECK_REQUIRED", 409);
        }
        // The current notice may change while a prior quarantine inspection is in flight.
        // Never attach that proof to a later return or revert the portion state.
        const currentRound = (currentRefs.priorReturns?.length ?? 0) + 1;
        const archive =
          inspection && round < currentRound
            ? currentRefs.priorReturns[round - 1]
            : null;
        if (isSeriesAction(action) && round !== currentRound && !archive)
          changed();
        const target = archive ?? currentRefs;
        if (
          inspection &&
          target.return?.reference !== frozen.references.return?.reference
        )
          fail("INSPECTION_MISMATCH", 409);
        if (
          batch
            ? applyParcel(current, currentRefs, frozen, action, native)
            : inspection
              ? !target.inspect
              : current.state === transition[0]
        ) {
          if (!batch) target[action] = native;
          this.db
            .prepare(
              "UPDATE portions SET state=?,refs=? WHERE order_id=? AND seller=?",
            )
            .run(
              inspection ? current.state : transition[1],
              canonical(currentRefs),
              orderId,
              sellerId,
            );
          if (
            action === "ship" &&
            receiver.shipmentContract === SHIPMENT_CONTRACT
          )
            announceParcel(this, frozen, native);
          this.audit(p.user, action, orderId, {
            seller: sellerId,
            ...(round > 1 && { round }),
            ...(batch && { parcel: batch.parcel, parcels: batch.parcels }),
            command: intent.id,
            references: result.result.references,
          });
        }
      }
    });
    if (stockAction && action === "reserve" && result.state === "rejected") {
      this.db
        .prepare(
          "UPDATE portions SET state='reservation_rejected' WHERE order_id=? AND seller=? AND state='pending_reservation'",
        )
        .run(orderId, sellerId);
    }
    if (stockAction && action === "reserve" && result.state === "completed") {
      const states = this.db
        .prepare("SELECT state FROM portions WHERE order_id=?")
        .all(orderId);
      if (states.length && states.every((p) => p.state === "reserved"))
        await this.#confirmInventory(orderId);
    }
    if (stockAction) {
      // Only a recorded terminal state can trigger all-shop compensation.
      // A caller cannot supply an arbitrary company or cancellation scope.
      const reason = stopReason(this, orderId);
      if (reason)
        await this.#cancelReservations(orderId, reason, "reservation-worker");
    }
    return { command: result, order: this.order(token, orderId) };
  }
  /**
   * Shared payment state machine. MUST run inside this.tx(). Every failure happens before
   * the first write, so a caught failure leaves the transaction clean.
   */
  applyPaymentEvent(
    orderId,
    {
      eventId,
      status,
      reference,
      amountCents,
      currency,
      actor,
      action,
      provider = null,
      strictReference = false,
    },
  ) {
    const digest = hash(canonical({ orderId, status, reference }));
    const old = this.db
      .prepare("SELECT * FROM payment_events WHERE event_id=?")
      .get(eventId);
    if (old) {
      if (old.body_hash !== digest) fail("IDEMPOTENCY_CONFLICT", 409);
      return { duplicate: true };
    }
    const current = this.db
      .prepare("SELECT * FROM payments WHERE order_id=?")
      .get(orderId);
    if (!current) fail("NOT_FOUND", 404);
    if (amountCents !== undefined) {
      const total = parse(
        this.db.prepare("SELECT body FROM orders WHERE id=?").get(orderId).body,
      ).totalCents;
      if (amountCents !== total || currency !== "EUR")
        fail("PAYMENT_AMOUNT_MISMATCH", 409);
    }
    if (status === "succeeded" || status === "pending") {
      const life = this.db
        .prepare(
          "SELECT cancel_requested,expires FROM order_lifecycle WHERE order_id=?",
        )
        .get(orderId);
      // Starting is time-bounded. An intent already pending keeps its WMS hold until reconciliation.
      if (current.status === "not_started" && life.expires <= this.now())
        fail("RESERVATION_EXPIRED", 409);
      if (status === "pending" && life.cancel_requested)
        fail("ORDER_CANCELLATION_PENDING", 409);
    }
    if (
      strictReference &&
      (!current.reference ||
        current.reference !== reference ||
        current.provider !== provider)
    )
      fail("PAYMENT_REFERENCE_MISMATCH", 409);
    const allowed = {
      not_started: ["pending", "failed", "cancelled", "succeeded"],
      pending: ["failed", "cancelled", "succeeded"],
      succeeded: ["refund_pending"],
      refund_pending: ["refunded"],
      failed: [],
      cancelled: [],
      refunded: [],
    };
    if (!allowed[current.status].includes(status))
      fail("INVALID_PAYMENT_TRANSITION", 409);
    const parts = this.db
      .prepare("SELECT state FROM portions WHERE order_id=?")
      .all(orderId);
    if (status === "succeeded" && parts.some((x) => x.state !== "reserved"))
      fail("RESERVATION_NOT_CONFIRMED", 409);
    if (
      ["pending", "succeeded"].includes(status) &&
      usesInventory(this, orderId)
    ) {
      if (!parts.length || parts.some((x) => x.state !== "reserved"))
        fail("RESERVATION_NOT_CONFIRMED", 409);
      requireCommitted(this, orderId);
    }
    if (
      status === "succeeded" &&
      this.db
        .prepare(
          "SELECT cancel_requested FROM order_lifecycle WHERE order_id=?",
        )
        .get(orderId).cancel_requested
    )
      fail("ORDER_CANCELLATION_PENDING", 409);
    if (
      ["refund_pending", "refunded"].includes(status) &&
      (!current.provider || !fullyRefunded(this.db, orderId))
    )
      fail("CREDIT_NOT_CONFIRMED", 409);
    this.db
      .prepare("INSERT INTO payment_events VALUES (?,?,?,?)")
      .run(eventId, orderId, digest, status);
    this.db
      .prepare(
        "UPDATE payments SET status=?,reference=?,provider=COALESCE(?,provider) WHERE order_id=?",
      )
      .run(status, reference, provider, orderId);
    if (status === "pending" && provider)
      this.db
        .prepare(
          "INSERT INTO payment_intent_times(order_id,started_at) VALUES (?,?)",
        )
        .run(orderId, this.now());
    this.audit(actor, action, orderId, {
      status,
      eventId,
      reference,
      provider: provider ?? false,
    });
    return { duplicate: false };
  }
  /** Named simulation only. No browser webhook can mark native/provider money received. */
  simulatePayment(token, orderId, { eventId, status, reference }) {
    const p = this.require(token, "admin");
    const current = this.order(token, orderId);
    if (
      current.payment.status === "not_started" &&
      ["succeeded", "pending"].includes(status)
    )
      checkOrderProducts(this.db, orderId);
    if (current.payment.mode !== "simulator-no-provider")
      fail("PAYMENT_RECONCILIATION_REQUIRED", 409);
    id(eventId);
    id(reference);
    if (
      ![
        "pending",
        "failed",
        "cancelled",
        "succeeded",
        "refund_pending",
        "refunded",
      ].includes(status)
    )
      fail("INVALID_PAYMENT_STATE");
    return this.tx(() => {
      this.applyPaymentEvent(orderId, {
        eventId,
        status,
        reference,
        actor: p.user,
        action: "simulator-payment",
      });
      return this.order(token, orderId);
    });
  }
  /**
   * Starts a payment with a provider. The provider call happens outside the DB transaction
   * (it is remote I/O); the intent is idempotent on the order, so a retry after a crash
   * between the provider call and the local write converges on the same reference.
   */
  async startPayment(token, orderId, provider) {
    const p = this.require(token);
    if (p.role === "seller") fail("FORBIDDEN", 403);
    this.order(token, orderId);
    const read = () => {
      const row = this.db
        .prepare("SELECT body FROM orders WHERE id=?")
        .get(orderId);
      return {
        total: parse(row.body).totalCents,
        payment: this.db
          .prepare("SELECT * FROM payments WHERE order_id=?")
          .get(orderId),
        life: this.db
          .prepare("SELECT * FROM order_lifecycle WHERE order_id=?")
          .get(orderId),
        parts: this.db
          .prepare("SELECT state FROM portions WHERE order_id=?")
          .all(orderId),
      };
    };
    const guard = (x) => {
      checkOrderProducts(this.db, orderId);
      if (x.life.cancel_requested) fail("ORDER_CANCELLATION_PENDING", 409);
      if (x.life.expires <= this.now()) fail("RESERVATION_EXPIRED", 409);
      if (x.parts.some((part) => part.state !== "reserved"))
        fail("RESERVATION_NOT_CONFIRMED", 409);
      requireCommitted(this, orderId);
    };
    const before = read();
    if (before.payment.status === "pending" && before.payment.reference) {
      if (before.payment.provider !== provider.name)
        fail("PAYMENT_REFERENCE_MISMATCH", 409);
      return this.order(token, orderId);
    }
    if (before.payment.status !== "not_started")
      fail("INVALID_PAYMENT_TRANSITION", 409);
    guard(before);
    let intent;
    try {
      intent = await provider.createIntent({
        orderId,
        amountCents: before.total,
        currency: "EUR",
        idempotencyKey: "order:" + orderId,
      });
    } catch (e) {
      if (e instanceof PaymentProviderError)
        fail("PAYMENT_PROVIDER_UNAVAILABLE", 503);
      throw e;
    }
    try {
      return this.tx(() => {
        const now = read();
        if (now.payment.status === "pending") {
          if (
            now.payment.provider !== provider.name ||
            now.payment.reference !== intent.reference
          )
            fail("PAYMENT_REFERENCE_MISMATCH", 409);
          return this.order(token, orderId);
        }
        guard(now);
        this.applyPaymentEvent(orderId, {
          eventId: "intent:" + orderId,
          status: "pending",
          reference: intent.reference,
          actor: p.user ?? "guest:" + p.owner,
          action: "payment-intent",
          provider: provider.name,
        });
        return this.order(token, orderId);
      });
    } catch (error) {
      if (
        error instanceof CommerceError &&
        [
          "ORDER_CANCELLATION_PENDING",
          "PRODUCT_RECALLED",
          "RESERVATION_EXPIRED",
          "RESERVATION_NOT_CONFIRMED",
          "PAYMENT_REFERENCE_MISMATCH",
        ].includes(error.message)
      ) {
        const event = {
          orderId,
          reference: intent.reference,
          status: intent.status,
          amountCents: before.total,
          currency: "EUR",
        };
        this.tx(() =>
          recordPaymentIssue(
            this,
            { ...event, eventId: "unbound-" + factHash(event, provider.name) },
            provider.name,
            error.message,
          ),
        );
      }
      throw error;
    }
  }
  /**
   * Applies one authenticated provider event. Failures that cannot be applied cleanly
   * (late success after cancellation, wrong amount, unknown order...) are NEVER dropped:
   * they are stored as payment exceptions for an operator, and the provider gets a 2xx so
   * it stops retrying. Same event id with a different body is a hard conflict, not an exception.
   */
  ingestProviderEvent(event, providerName) {
    return ingestProviderEvent(this, event, providerName);
  }
  /** Public webhook entry: authenticate, normalize, ingest. Never trusts the browser session. */
  applyProviderWebhook(provider, rawBody, headers) {
    let event;
    try {
      provider.verifyWebhook({ rawBody, headers });
      event = provider.parseWebhook(rawBody);
    } catch (e) {
      if (!(e instanceof PaymentProviderError)) throw e;
      if (e.code === "WEBHOOK_SECRET_NOT_CONFIGURED") fail(e.code, 503);
      if (
        e.code.startsWith("WEBHOOK_SIGNATURE") ||
        e.code.includes("TIMESTAMP")
      )
        fail(e.code, 401);
      fail(e.code, 400);
    }
    return this.ingestProviderEvent(event, provider.name);
  }
  /**
   * Compares stuck pending payments with the provider's own view and converges them.
   * It never throws because of one bad order or a provider outage; it reports instead.
   * `release` lists orders whose payment ended failed/cancelled, so the caller can free the
   * WMS reservations through the normal cancelUnpaid path.
   */
  async reconcilePayments(
    token,
    provider,
    { olderThanMs = 15 * 60 * 1000, limit = 50 } = {},
  ) {
    this.require(token, "admin");
    integer(olderThanMs, 0, 7 * 24 * 3600 * 1000);
    integer(limit, 1, 200);
    const report = {
      checked: 0,
      applied: [],
      unchanged: [],
      exceptions: [],
      mismatches: [],
      errors: [],
      release: [],
    };
    // Persist each distinct discrepancy once while it is outstanding. A recurrence
    // after a verified review gets a new identity and remains visible.
    const discrepancy = (row, view, kind) => {
      report.mismatches.push({ orderId: row.order_id, kind });
      this.tx(() => {
        const prior = this.db
          .prepare(
            `SELECT 1 FROM payment_exceptions WHERE resolved=0 AND order_id=? AND kind=? AND provider=? AND reference=? AND amount=? AND status=?`,
          )
          .get(
            row.order_id,
            kind,
            provider.name,
            view.reference,
            view.amountCents,
            view.status,
          );
        if (!prior)
          recordPaymentIssue(
            this,
            {
              ...view,
              eventId: "drift-" + randomUUID(),
              orderId: row.order_id,
            },
            provider.name,
            kind,
          );
      });
    };
    const checkView = (row, view) => {
      if (
        !view ||
        typeof view.reference !== "string" ||
        !view.reference ||
        !Number.isSafeInteger(view.amountCents) ||
        view.amountCents <= 0 ||
        !PROVIDER_STATUSES.includes(view.status)
      ) {
        report.errors.push({
          orderId: row.order_id,
          code: "INVALID_PROVIDER_STATUS",
        });
        return false;
      }
      if (view.reference !== row.reference) {
        discrepancy(row, view, "REFERENCE");
        return false;
      }
      if (
        view.amountCents !== parse(row.body).totalCents ||
        view.currency !== "EUR"
      ) {
        discrepancy(row, view, "PAYMENT_AMOUNT_MISMATCH");
        return false;
      }
      return true;
    };
    const pending = this.db
      .prepare(
        `SELECT p.order_id,p.reference,o.body FROM payments p JOIN orders o ON o.id=p.order_id
        LEFT JOIN payment_intent_times i ON i.order_id=p.order_id
        WHERE p.status='pending' AND p.provider=? AND p.reference IS NOT NULL AND COALESCE(i.started_at,o.created)<=?
        ORDER BY COALESCE(i.started_at,o.created),o.rowid LIMIT ?`,
      )
      .all(provider.name, this.now() - olderThanMs, limit);
    for (const row of pending) {
      report.checked++;
      let view;
      try {
        view = await provider.fetchStatus(row.reference);
      } catch (e) {
        if (!(e instanceof PaymentProviderError)) throw e;
        report.errors.push({ orderId: row.order_id, code: e.code });
        continue;
      }
      if (!checkView(row, view)) continue;
      if (
        this.db
          .prepare("SELECT status FROM payments WHERE order_id=?")
          .get(row.order_id)?.status !== "pending"
      ) {
        report.unchanged.push(row.order_id);
        continue;
      }
      if (view.status === "pending") {
        report.unchanged.push(row.order_id);
        continue;
      }
      const out = this.ingestProviderEvent(
        {
          eventId: `recon:${row.order_id}:${view.status}`,
          orderId: row.order_id,
          reference: view.reference,
          status: view.status,
          amountCents: view.amountCents,
          currency: view.currency,
        },
        provider.name,
      );
      if (out.outcome === "applied")
        report.applied.push({ orderId: row.order_id, status: view.status });
      else {
        const previous = this.db
          .prepare("SELECT kind FROM payment_exceptions WHERE event_id=?")
          .get(`recon:${row.order_id}:${view.status}`);
        if (previous)
          report.exceptions.push({
            orderId: row.order_id,
            kind: previous.kind,
          });
        else report.unchanged.push(row.order_id);
      }
      if (
        out.outcome === "applied" &&
        ["failed", "cancelled"].includes(view.status)
      )
        report.release.push(row.order_id);
    }
    // Paid orders the provider no longer reports as paid are surfaced, never auto-changed.
    const paid = this.db
      .prepare(
        "SELECT p.order_id,p.reference,o.body FROM payments p JOIN orders o ON p.order_id=o.id WHERE p.status='succeeded' AND p.reference IS NOT NULL AND p.provider=? ORDER BY o.created DESC LIMIT ?",
      )
      .all(provider.name, limit);
    for (const row of paid) {
      try {
        const view = await provider.fetchStatus(row.reference);
        if (!checkView(row, view)) continue;
        if (
          this.db
            .prepare("SELECT status FROM payments WHERE order_id=?")
            .get(row.order_id)?.status !== "succeeded"
        )
          continue;
        if (view.status !== "succeeded")
          discrepancy(row, view, "PAID_LOCALLY_NOT_AT_PROVIDER");
      } catch (e) {
        if (!(e instanceof PaymentProviderError)) throw e;
        report.errors.push({ orderId: row.order_id, code: e.code });
      }
    }
    return report;
  }
  admin(token, reviewPage = 1, feedbackPage = 1, orderQuery) {
    const operator = this.require(token, "admin");
    return {
      sellers: this.db.prepare("SELECT * FROM sellers ORDER BY id").all(),
      moderation: reviewQueue(this.db, feedbackPage),
      products: recallSummaries(this.db),
      ...paymentQueue(this, operator.user, reviewPage),
      audit: this.db
        .prepare("SELECT * FROM audit ORDER BY seq DESC LIMIT 100")
        .all()
        .map((x) => ({ ...x, change: parse(x.change) })),
      source:
        "marketplace-order-projections; financial balances unavailable; native documents referenced only",
      ...orderWindow(this, token, orderQuery),
    };
  }
}
