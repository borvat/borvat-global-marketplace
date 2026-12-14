/** Central test product records. Sellers cannot supply these fields by editing an offer. */
import { LANGUAGES } from "../markets/index.mjs";
import { fail } from "./commerce-errors.mjs";

export const safetyTables = `
  CREATE TABLE IF NOT EXISTS product_sheets(
    product TEXT PRIMARY KEY,model TEXT,issue TEXT,public_info TEXT
  );
  CREATE TABLE IF NOT EXISTS product_recalls(
    product TEXT PRIMARY KEY,reason TEXT NOT NULL,actor TEXT NOT NULL REFERENCES users(id),created INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS recall_queue(
    order_id TEXT NOT NULL REFERENCES orders(id),product TEXT NOT NULL REFERENCES product_recalls(product),
    seen_at INTEGER,PRIMARY KEY(order_id,product)
  );
  CREATE INDEX IF NOT EXISTS recall_by_product ON recall_queue(product,seen_at);
  CREATE INDEX IF NOT EXISTS offers_by_product ON offers(product);
`;
const text = (value, max = 200) =>
  typeof value === "string" &&
  value.trim().length > 0 &&
  value.trim().length <= max;
const contact = (person) =>
  text(person?.name) &&
  text(person?.address) &&
  text(person?.email, 254) &&
  /^[^\s@]+@[^\s@]+\.test$/i.test(person.email);
const publicContact = ({ name, address, email }) => ({ name, address, email });
const validId = (value) =>
  typeof value === "string" &&
  /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value);
export function sheetIssue(sheet) {
  if (!sheet || !validId(sheet.model) || typeof sheet.restricted !== "boolean")
    return "incomplete";
  if (sheet.restricted) return "restricted";
  if (!contact(sheet.manufacturer) || !contact(sheet.responsible))
    return "contacts";
  // The common four-country range needs all three launch languages.
  // Optional English or Arabic translations may be omitted.
  if (
    ["nl", "de", "fr"].some(
      (language) => !text(sheet.instruction?.[language], 750),
    )
  )
    return "instructions";
  return null;
}
export function installSheets(db, sheets, offers) {
  const insert = db.prepare("INSERT INTO product_sheets VALUES(?,?,?,?)");
  const listed = new Set(offers.map((o) => o.product));
  const ids = new Set(),
    models = new Set();
  for (const sheet of sheets) {
    const key = sheet?.productId;
    if (!validId(key) || ids.has(key) || !listed.has(key))
      fail("INVALID_PRODUCT_SHEET");
    ids.add(key);
    const issue = sheetIssue(sheet);
    const model = validId(sheet.model) ? sheet.model : null;
    if (model && models.has(model)) fail("AMBIGUOUS_PRODUCT");
    if (model) models.add(model);
    const info = issue
      ? null
      : JSON.stringify({
          productId: key,
          model,
          restricted: false,
          manufacturer: publicContact(sheet.manufacturer),
          responsible: publicContact(sheet.responsible),
          instruction: Object.fromEntries(
            LANGUAGES.filter((lang) => text(sheet.instruction[lang], 750)).map(
              (language) => [language, sheet.instruction[language]],
            ),
          ),
        });
    insert.run(key, model, issue, info);
  }
  const products = new Map(),
    skus = new Map();
  for (const o of offers) {
    // A global SKU needs one matching product, variant and pack across stores.
    if (!text(o.info?.title, 500) || !text(o.info?.variant, 500))
      fail("INVALID_PRODUCT");
    const product = JSON.stringify([o.info.title, o.info.category ?? null]);
    const variant = JSON.stringify([o.product, o.pack, o.info.variant]);
    if (
      (products.has(o.product) && products.get(o.product) !== product) ||
      (skus.has(o.sku) && skus.get(o.sku) !== variant)
    )
      fail("AMBIGUOUS_PRODUCT");
    products.set(o.product, product);
    skus.set(o.sku, variant);
  }
}
export function productBlock(db, product) {
  const row = db
    .prepare(
      "SELECT p.issue,r.created FROM product_sheets p LEFT JOIN product_recalls r ON r.product=p.product WHERE p.product=?",
    )
    .get(product);
  return !row ? "incomplete" : row.created != null ? "recall" : row.issue;
}

export function recallSummaries(db) {
  return db
    .prepare(
      `SELECT o.product AS productId,MIN(json_extract(o.info,'$.title')) AS title,
 COUNT(*) AS offers, p.model,COALESCE(p.issue,CASE WHEN p.product IS NULL THEN 'incomplete' END) AS issue,r.reason,r.created,
 (SELECT count(*) FROM recall_queue q WHERE q.product=o.product) AS affected,
 (SELECT count(*) FROM recall_queue q WHERE q.product=o.product AND q.seen_at IS NOT NULL) AS seen
 FROM offers o LEFT JOIN product_sheets p ON p.product=o.product LEFT JOIN product_recalls r ON r.product=o.product
 GROUP BY o.product ORDER BY r.created DESC,o.product`,
    )
    .all();
}
export function recallProduct(store, token, { productId, reason }) {
  const operator = store.require(token, "admin");
  if (
    !validId(productId) ||
    !["labelling", "manufacturer", "safety"].includes(reason)
  )
    fail("INVALID_RECALL");
  return store.tx(() => {
    const { db } = store;
    const prior = db
      .prepare("SELECT reason FROM product_recalls WHERE product=?")
      .get(productId);
    if (prior && prior.reason !== reason) fail("RECALL_ALREADY_RECORDED", 409);
    if (!prior) {
      if (!db.prepare("SELECT 1 FROM offers WHERE product=?").get(productId))
        fail("NOT_FOUND", 404);
      db.prepare("INSERT INTO product_recalls VALUES(?,?,?,?)").run(
        productId,
        reason,
        operator.user,
        store.now(),
      );
      db.prepare(
        "DELETE FROM offer_submissions WHERE offer_id IN (SELECT id FROM offers WHERE product=?)",
      ).run(productId);
      const offers = db
        .prepare(
          "UPDATE offers SET state='draft',version=version+1 WHERE product=?",
        )
        .run(productId).changes;
      // Keep one buyer notice per order even if two stores supplied the same item.
      const affected = db
        .prepare(
          `INSERT INTO recall_queue(order_id,product)
       SELECT DISTINCT o.id, ? FROM orders o, json_each(o.body,'$.lines') line
       JOIN portions part ON part.order_id=o.id AND part.seller=json_extract(line.value,'$.sellerId')
       WHERE json_extract(line.value,'$.productId')=? AND part.state NOT IN ('cancelled','reservation_rejected')`,
        )
        .run(productId, productId).changes;
      store.audit(operator.user, "product-recall", productId, {
        reason,
        affected,
        offers,
      });
    }
    return { productId, reason, duplicate: !!prior };
  });
}
export function orderNotices(db, orderId, lines, sellerView) {
  const rows = db
    .prepare(
      `SELECT q.product AS productId,r.created,r.reason,q.seen_at FROM recall_queue q
 JOIN product_recalls r ON r.product=q.product WHERE q.order_id=? ORDER BY r.created,q.product`,
    )
    .all(orderId);
  return rows
    .filter((r) => lines.some((l) => l.productId === r.productId))
    .map((row) => ({
      productId: row.productId,
      reason: row.reason,
      createdAt: new Date(row.created).toISOString(),
      ...(!sellerView && row.seen_at !== null
        ? { seenAt: new Date(row.seen_at).toISOString() }
        : {}),
    }));
}
// Count every unread order/product pair, including those outside the current
// page. Reading the summary never acknowledges a notice. Already read products
// stay in this buyer's suppression list until the end of this test catalogue.
export function buyerRecallSummary(store, token) {
  const { owner } = store.require(token, "guest");
  const summary = store.db
    .prepare(
      `
   WITH affected AS (
     SELECT q.order_id,q.product,q.seen_at,r.created AS recalled,o.created AS placed
     FROM orders o
     JOIN recall_queue q ON q.order_id=o.id
     JOIN product_recalls r ON r.product=q.product
     WHERE o.owner=?
   )
   SELECT
    (SELECT count(*) FROM affected WHERE seen_at IS NULL) AS unread,
    (SELECT order_id FROM affected WHERE seen_at IS NULL
       ORDER BY recalled,placed,order_id,product LIMIT 1) AS nextOrderId,
    (SELECT json_group_array(product) FROM
       (SELECT DISTINCT product FROM affected ORDER BY product)) AS products
 `,
    )
    .get(owner);
  return {
    unread: summary.unread,
    nextOrderId: summary.nextOrderId,
    products: JSON.parse(summary.products),
  };
}

export function acknowledgeRecall(store, token, orderId, productId) {
  const actor = store.require(token, "guest");
  if (!validId(productId)) fail("INVALID_RECALL");
  return store.tx(() => {
    const order = store.order(token, orderId);
    const item = order.productNotices.find((n) => n.productId === productId);
    if (!item) fail("NOT_FOUND", 404);
    if (!item.seenAt) {
      store.db
        .prepare(
          "UPDATE recall_queue SET seen_at=? WHERE order_id=? AND product=? AND seen_at IS NULL",
        )
        .run(store.now(), order.id, productId);
      store.audit(actor.owner, "recall-seen", order.id, { productId });
    }
    return { productId, seen: true };
  });
}
export function checkOrderProducts(db, orderId, sellerId = null) {
  const row = db
    .prepare(
      `SELECT 1 FROM orders o, json_each(o.body,'$.lines') line
 JOIN product_recalls r ON r.product=json_extract(line.value,'$.productId')
 WHERE o.id=? AND (? IS NULL OR json_extract(line.value,'$.sellerId')=?) LIMIT 1`,
    )
    .get(orderId, sellerId, sellerId);
  if (row) fail("PRODUCT_RECALLED", 409);
}
