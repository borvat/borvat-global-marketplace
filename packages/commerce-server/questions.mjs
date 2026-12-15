/** Guest questions before purchase. No order, customer contact, payment or
 * reservation is created. Only an explicit, fresh BORVAT brief can invite the
 * shop behind the selected offer. A general question stays with BORVAT. */
import { createHash } from "node:crypto";
import { isCountry, isLanguage } from "../markets/index.mjs";
import { advance, caseMessage, eventsForRole } from "../markets/support.mjs";
import { publicOffers } from "./catalog.mjs";
import { fail } from "./commerce-errors.mjs";

export const questionTables = `
 CREATE TABLE IF NOT EXISTS buyer_questions(
   id TEXT PRIMARY KEY, owner TEXT NOT NULL, country TEXT NOT NULL,
   offer_id TEXT, product TEXT, sku TEXT, pack INTEGER,
   seller TEXT REFERENCES sellers(id), company TEXT,
   title TEXT, variant TEXT, shop_name TEXT,
   CHECK((offer_id IS NULL AND seller IS NULL AND company IS NULL)
     OR (offer_id IS NOT NULL AND seller IS NOT NULL AND company IS NOT NULL
       AND product IS NOT NULL AND sku IS NOT NULL AND pack>0))
 );
 CREATE INDEX IF NOT EXISTS questions_by_buyer ON buyer_questions(owner);
 CREATE INDEX IF NOT EXISTS questions_by_shop ON buyer_questions(seller,company);
 CREATE TABLE IF NOT EXISTS question_events(
   thread TEXT NOT NULL REFERENCES buyer_questions(id),
   version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 41),
   role TEXT NOT NULL CHECK(role IN ('buyer','seller','admin')),
   actor TEXT REFERENCES users(id),
   action TEXT NOT NULL CHECK(action IN ('open','reply','consult','close')),
   state TEXT NOT NULL CHECK(state IN ('waitingPlatform','waitingSeller','waitingBuyer','closed')),
   language TEXT NOT NULL, message TEXT NOT NULL, created TEXT NOT NULL, due_at TEXT,
   PRIMARY KEY(thread,version)
 );
 CREATE INDEX IF NOT EXISTS question_referrals ON question_events(thread)
   WHERE role='admin' AND action='consult';
`;
const invalid = () => fail("INVALID_CASE", 422);
const missing = () => fail("NOT_FOUND", 404);
const stale = () => fail("STALE_CASE", 409);
const isThread = (v) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);

const active = `EXISTS(SELECT 1 ${publicOffers} AND o.id=t.offer_id
 AND o.product=t.product AND o.sku=t.sku AND o.pack=t.pack
 AND o.seller=t.seller AND s.company=t.company
 AND (json_type(o.info,'$.countries') IS NULL OR EXISTS(
   SELECT 1 FROM json_each(o.info,'$.countries') c WHERE c.value=t.country)))`;
const consulted = `EXISTS(SELECT 1 FROM question_events h
 WHERE h.thread=t.id AND h.role='admin' AND h.action='consult')`;

function audience(store, token) {
  const p = store.require(token);
  const role = p.role === "guest" ? "buyer" : p.role;
  const asOf = new Date(store.now()).toISOString();
  let condition, pending, params;
  if (role === "buyer") {
    condition = "t.owner=?";
    params = [p.owner];
    pending = "state='waitingBuyer'";
  } else if (role === "seller" && p.seller) {
    // Drop even summary counts if approval, company, exact listing or market
    // changed. A new shop on the same product inherits no conversation.
    condition = `t.seller=? AND ${consulted} AND ${active}`;
    params = [p.seller];
    pending = "state='waitingSeller'";
  } else if (role === "admin" && p.user) {
    condition = "(t.seller IS NULL OR t.seller IS NOT ?)";
    params = [p.seller ?? null, asOf];
    pending = `(state='waitingPlatform' OR
      (state='waitingSeller' AND (due_at<=? OR available=0)))`;
  } else fail("FORBIDDEN", 403);
  const sql = `WITH visible AS (
    SELECT t.id AS thread,t.country,t.offer_id,t.product,t.sku,t.pack,t.seller,
      t.title,t.variant,t.shop_name,m.version,m.state,m.due_at,m.created,
      ${role === "admin" ? active : "0"} AS available
    FROM buyer_questions t JOIN question_events m ON m.thread=t.id AND m.version=(
      SELECT max(e.version) FROM question_events e WHERE e.thread=t.id)
    WHERE ${condition}
  ), queue AS (SELECT *, ${pending} AS pending FROM visible) `;
  return { p, role, sql, asOf, params };
}

function summary(row, role) {
  const offer =
    row.offer_id === null
      ? null
      : {
          id: row.offer_id,
          productId: row.product,
          skuId: row.sku,
          packQuantity: row.pack,
          sellerId: row.seller,
          sellerName: row.shop_name,
          title: row.title,
          variant: row.variant,
        };
  return {
    thread: row.thread,
    kind: "question",
    country: row.country,
    offer,
    version: row.version,
    state: row.state,
    updatedAt: row.created,
    dueAt: row.due_at,
    pending: !!row.pending,
    ...(role === "admin" && !row.available && { sellerUnavailable: true }),
  };
}

function load(db, scope, id) {
  const row = db
    .prepare(scope.sql + "SELECT * FROM queue WHERE thread=?")
    .get(...scope.params, id);
  if (!row) missing();
  const events = db
    .prepare(
      "SELECT role,action,message,language,created AS at FROM question_events WHERE thread=? ORDER BY version",
    )
    .all(id);
  return {
    ...summary(row, scope.role),
    overdue: !!row.due_at && row.due_at <= scope.asOf,
    topic: "other",
    events,
  };
}
function detail(db, scope, id) {
  const raw = load(db, scope, id);
  const events = eventsForRole(raw.events, scope.role);
  if (!events) missing();
  return { ...raw, events };
}

export function readQuestions(store, token, url) {
  const scope = audience(store, token);
  const { sql, params, role, asOf } = scope;
  const query = new URL(url).searchParams;
  if (query.size > 1) invalid();
  if (query.has("thread")) {
    const id = query.get("thread");
    if (!isThread(id)) invalid();
    return detail(store.db, scope, id);
  }
  const onlyCounts = query.get("summary") === "1";
  if (query.size && !onlyCounts && !query.has("page")) invalid();
  const wanted = query.get("page") ?? "1";
  if (!/^[1-9]\d{0,6}$/.test(wanted)) invalid();
  const counts = store.db
    .prepare(
      sql +
        "SELECT count(*) AS total,count(*) FILTER(WHERE pending) AS pending FROM queue",
    )
    .get(...params);
  if (onlyCounts) return counts;
  const pages = Math.max(1, Math.ceil(counts.total / 10));
  const page = Math.min(Number(wanted), pages);
  const rows = store.db
    .prepare(
      sql +
        `SELECT * FROM queue ORDER BY pending DESC,
    CASE WHEN pending THEN created END ASC, created DESC,thread ASC LIMIT 10 OFFSET ?`,
    )
    .all(...params, (page - 1) * 10)
    .map((row) => summary(row, role));
  return { ...counts, page, pages, asOf, rows };
}

const identity = ["id", "productId", "skuId", "sellerId"];
function parse(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) invalid();
  const { action, version, ref, offer, language } = input;
  const open = action === "open";
  const allowed = [
    "version",
    "action",
    "language",
    "message",
    ...(open ? ["ref", "country", "offer"] : ["thread"]),
  ];
  const message = caseMessage(input.message);
  if (
    !message ||
    !isLanguage(language) ||
    !["open", "reply", "close", "consult"].includes(action) ||
    !Number.isSafeInteger(version) ||
    version < 0 ||
    version > 40 ||
    Object.keys(input).some((k) => !allowed.includes(k))
  )
    invalid();
  if (open) {
    if (
      version !== 0 ||
      !isCountry(input.country) ||
      typeof ref !== "string" ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(ref)
    )
      invalid();
    if (
      Object.hasOwn(input, "offer") &&
      (!offer ||
        typeof offer !== "object" ||
        Array.isArray(offer) ||
        Object.keys(offer).length !== 5 ||
        !Number.isSafeInteger(offer.packQuantity) ||
        offer.packQuantity < 1 ||
        identity.some(
          (k) =>
            typeof offer[k] !== "string" ||
            !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(offer[k]),
        ))
    )
      invalid();
  } else if (version === 0 || !isThread(input.thread)) invalid();
  return { action, version, language, message, topic: "other" };
}

function sameOffer(a, b) {
  if (!a || !b) return !a && !b;
  return (
    identity.every((k) => a[k] === b[k]) && a.packQuantity === b.packQuantity
  );
}
function create(store, p, thread, { offer, country }) {
  const o = offer ? store.catalog([offer.id])[0] : null;
  if (
    offer &&
    (!o ||
      (o.info.countries && !o.info.countries.includes(country)) ||
      !sameOffer(offer, {
        id: o.id,
        productId: o.product,
        skuId: o.sku,
        sellerId: o.seller,
        packQuantity: o.pack,
      }))
  )
    fail("QUESTION_OFFER_CHANGED", 409);
  store.db
    .prepare(
      `INSERT INTO buyer_questions
    (id,owner,country,offer_id,product,sku,pack,seller,company,title,variant,shop_name)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      thread,
      p.owner,
      country,
      o?.id ?? null,
      o?.product ?? null,
      o?.sku ?? null,
      o?.pack ?? null,
      o?.seller ?? null,
      o?.company ?? null,
      o?.info.title ?? null,
      o?.info.variant ?? null,
      o?.seller_name ?? null,
    );
}

export function postQuestion(store, token, input) {
  return store.tx(() => {
    const scope = audience(store, token);
    const { role, p, asOf } = scope,
      db = store.db;
    const event = parse(input);
    const open = event.action === "open";
    if (open && role !== "buyer") fail("FORBIDDEN", 403);
    const id = open
      ? createHash("sha256")
          .update(
            JSON.stringify([
              "buyer-question-v1",
              p.owner,
              input.ref.toLowerCase(),
            ]),
          )
          .digest("hex")
      : input.thread;
    const current =
      open && !db.prepare("SELECT 1 FROM buyer_questions WHERE id=?").get(id)
        ? null
        : load(db, scope, id);
    if (current && event.version < current.version) {
      // Retrying a lost acknowledgement must be safe even if a different
      // participant has since replied. Return the caller's current projection.
      const sent = db
        .prepare(
          "SELECT actor,role,action,language,message FROM question_events WHERE thread=? AND version=?",
        )
        .get(id, event.version + 1);
      if (
        sent?.actor !== p.user ||
        sent.role !== role ||
        sent.action !== event.action ||
        sent.language !== event.language ||
        sent.message !== event.message ||
        (open &&
          (input.country !== current.country ||
            !sameOffer(input.offer, current.offer)))
      )
        stale();
      return detail(db, scope, id);
    }
    const result = advance(current, role, event, asOf);
    if (result.error)
      fail(
        result.error,
        ["INVALID_CASE", "WRITE_NEW_MESSAGE"].includes(result.error)
          ? 422
          : 409,
      );
    if (!current) create(store, p, id, input);
    const { version, state, dueAt } = result.thread;
    db.prepare(
      `INSERT INTO question_events(thread,version,role,actor,action,state,language,message,created,due_at)
      VALUES(?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      id,
      version,
      role,
      p.user,
      event.action,
      state,
      event.language,
      event.message,
      asOf,
      dueAt,
    );
    store.audit(p.user ?? "buyer", "question-event", id, {
      action: event.action,
      state,
      version,
    });
    return detail(db, scope, id);
  });
}
