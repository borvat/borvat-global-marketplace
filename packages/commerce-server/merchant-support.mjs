/** Standalone, synthetic shop-to-BORVAT inbox. There is deliberately no
 * order, buyer, contact field, attachment, forwarding or mail transport.
 * A thread belongs to one shop and its original legal company.
 */
import { createHash } from "node:crypto";
import { isLanguage } from "../markets/index.mjs";
import { gtinKey } from "../markets/gtin.mjs";
import { caseMessage } from "../markets/support.mjs";
import { fail } from "./commerce-errors.mjs";

export const merchantSupportTables = `
 CREATE TABLE IF NOT EXISTS merchant_threads(
   id TEXT PRIMARY KEY, seller TEXT NOT NULL REFERENCES sellers(id), company TEXT NOT NULL,
   topic TEXT NOT NULL
 );
 CREATE INDEX IF NOT EXISTS merchant_threads_by_shop ON merchant_threads(seller,company);
 CREATE TABLE IF NOT EXISTS merchant_topic_codes(
   thread TEXT PRIMARY KEY REFERENCES merchant_threads(id),
   entered TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS merchant_messages(
   thread TEXT NOT NULL REFERENCES merchant_threads(id),
   version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 41),
   actor TEXT NOT NULL REFERENCES users(id), role TEXT NOT NULL CHECK(role IN ('seller','admin')),
   action TEXT NOT NULL CHECK(action IN ('open','reply','close')),
   language TEXT, message TEXT, at INTEGER NOT NULL,
   PRIMARY KEY(thread,version)
 );
`;
const topics = [
  "account",
  "catalog",
  "stock",
  "shipping",
  "returns",
  "settlement",
  "other",
];
const invalid = () => fail("INVALID_MERCHANT_MESSAGE", 422);
const forbidden = () => fail("FORBIDDEN", 403);
const missing = () => fail("NOT_FOUND", 404);
const stale = () => fail("MERCHANT_THREAD_CHANGED", 409);
const isThread = (id) => typeof id === "string" && /^[a-f0-9]{64}$/.test(id);
function audience(store, token) {
  const p = store.require(token);
  if (!p.user || !["admin", "seller"].includes(p.role)) forbidden();
  const merchant = p.role === "seller";
  const shop = merchant
    ? store.db
        .prepare("SELECT id,company,state FROM sellers WHERE id=?")
        .get(p.seller)
    : null;
  if (merchant && !shop) forbidden();
  const accountOnly = merchant && shop.state !== "approved";
  // Apply the same scope before counting, paging, reading content and writing.
  // Exclude the operator's own shop even if their role was changed later.
  const scope = merchant
    ? "t.seller=? AND t.company=?"
    : `t.seller IS NOT ? AND NOT EXISTS
    (SELECT 1 FROM merchant_messages prior WHERE prior.thread=t.id AND prior.role='seller' AND prior.actor=?)`;
  const values = merchant
    ? [shop.id, shop.company]
    : [p.seller ?? null, p.user];
  const pending = merchant
    ? `(m.action<>'close' AND m.role='admin'${accountOnly ? " AND t.topic='account'" : ""})`
    : "(m.action<>'close' AND m.role='seller')";
  const from = ` FROM merchant_threads t JOIN sellers s ON t.seller=s.id AND t.company=s.company
   JOIN merchant_messages m ON m.thread=t.id AND m.version=(
    SELECT max(v.version) FROM merchant_messages v WHERE v.thread=t.id)
   WHERE ${scope}`;
  return { p, merchant, shop, accountOnly, from, values, pending };
}
const columns = `t.id AS thread,s.name AS shopName,t.seller,t.topic,
   m.version,m.at AS updatedAt,CASE WHEN m.action='close' THEN 'closed'
     WHEN m.role='admin' THEN 'waitingSeller' ELSE 'waitingPlatform' END AS state`;
function detail(db, scope, id) {
  const row = db
    .prepare("SELECT " + columns + scope.from + " AND t.id=?")
    .get(...scope.values, id);
  if (!row) missing();
  const events = db
    .prepare(
      "SELECT role,action,message,language,at FROM merchant_messages WHERE thread=? ORDER BY version",
    )
    .all(id);
  // Keep the merchant's exact scan, including any leading zero. This is
  // syntax-checked context, never a catalogue lookup or proof of ownership.
  const gtin = db
    .prepare("SELECT entered FROM merchant_topic_codes WHERE thread=?")
    .get(id)?.entered;
  return {
    ...row,
    accountOnly: scope.accountOnly,
    events,
    ...(gtin && { gtin }),
  };
}
export function readMerchantSupport(store, token, url) {
  const scope = audience(store, token);
  const params = new URL(url).searchParams;
  if (params.size > 1) invalid();
  if (params.has("thread")) {
    const id = params.get("thread");
    if (!isThread(id)) invalid();
    return detail(store.db, scope, id);
  }
  const summary = params.get("summary") === "1";
  if (params.size && !summary && !params.has("page")) invalid();
  const requested = params.get("page") ?? "1";
  if (!/^[1-9]\d{0,6}$/.test(requested)) invalid();
  const { from, values, pending, accountOnly } = scope;
  const counts = store.db
    .prepare(
      `SELECT count(*) AS total,count(*) FILTER(WHERE ${pending}) AS pending` +
        from,
    )
    .get(...values);
  if (summary) return counts;
  const pages = Math.max(1, Math.ceil(counts.total / 10));
  const page = Math.min(Number(requested), pages);
  const rows = store.db
    .prepare(
      `SELECT ${columns}${from}
  ORDER BY ${pending} DESC,CASE WHEN ${pending} THEN m.at END ASC, m.at DESC, t.id ASC LIMIT 10 OFFSET ?`,
    )
    .all(...values, (page - 1) * 10);
  return { ...counts, accountOnly, page, pages, rows };
}
function parse(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) invalid();
  const { version, action, topic, language, ref } = input;
  const open = action === "open",
    close = action === "close";
  const fields = [
    "action",
    "version",
    ...(open ? ["ref", "topic"] : ["thread"]),
    ...(open && ["catalog", "stock"].includes(topic) ? ["gtin"] : []),
    ...(close ? [] : ["message", "language"]),
  ];
  if (
    Object.keys(input).some((k) => !fields.includes(k)) ||
    !Number.isSafeInteger(version) ||
    version < 0 ||
    version > 40 ||
    !["open", "reply", "close"].includes(action)
  )
    invalid();
  if (open) {
    if (
      version !== 0 ||
      (Object.hasOwn(input, "gtin") && !gtinKey(input.gtin)) ||
      !topics.includes(topic) ||
      typeof ref !== "string" ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(ref)
    )
      invalid();
  } else if (!isThread(input.thread) || version === 0) invalid();
  const message = close ? null : caseMessage(input.message);
  if (!close && (!message || !isLanguage(language))) invalid();
  return { version, action, open, close, language: language ?? null, message };
}
export function postMerchantSupport(store, token, input) {
  return store.tx(() => {
    const scope = audience(store, token);
    const { p, shop, merchant, accountOnly } = scope;
    const { version, action, open, close, language, message } = parse(input);
    if ((open || close) && !merchant) forbidden();
    // A lost first response can retry the same browser nonce. No shop-provided
    // token can select a target shop. No raw nonce is stored or returned.
    const id = open
      ? createHash("sha256")
          .update(
            JSON.stringify([
              "shop-help-v1",
              p.user,
              shop.id,
              shop.company,
              input.ref.toLowerCase(),
            ]),
          )
          .digest("hex")
      : input.thread;
    const db = store.db;
    const exists = open
      ? db.prepare("SELECT 1 FROM merchant_threads WHERE id=?").get(id)
      : true;
    const current = exists ? detail(db, scope, id) : null;
    const topic = current?.topic ?? input.topic;
    // A shop restriction must never be reversible by writing a message.
    if (accountOnly && topic !== "account") forbidden();
    if (current && version < current.version) {
      const original = db
        .prepare(
          "SELECT actor,role,action,language,message FROM merchant_messages WHERE thread=? AND version=?",
        )
        .get(id, version + 1);
      if (
        original?.actor === p.user &&
        original.role === p.role &&
        original.action === action &&
        original.language === language &&
        original.message === message &&
        (!open ||
          (topic === input.topic &&
            gtinKey(input.gtin) === gtinKey(current.gtin)))
      )
        return current;
      stale();
    }
    if (open) {
      db.prepare(
        "INSERT INTO merchant_threads(id,seller,company,topic) VALUES(?,?,?,?)",
      ).run(id, shop.id, shop.company, topic);
      if (input.gtin)
        db.prepare(
          "INSERT INTO merchant_topic_codes(thread,entered) VALUES(?,?)",
        ).run(id, input.gtin);
    } else if (
      !current ||
      version !== current.version ||
      current.state === "closed" ||
      (!close &&
        (version >= 40 ||
          current.state !== (merchant ? "waitingSeller" : "waitingPlatform")))
    )
      stale();
    db.prepare(
      "INSERT INTO merchant_messages(thread,version,actor,role,action,language,message,at) VALUES(?,?,?,?,?,?,?,?)",
    ).run(
      id,
      version + 1,
      p.user,
      p.role,
      action,
      language,
      message,
      store.now(),
    );
    const result = detail(db, scope, id);
    store.audit(p.user, "merchant-support-event", id, {
      seller: result.seller,
      action,
      version: version + 1,
    });
    return result;
  });
}
