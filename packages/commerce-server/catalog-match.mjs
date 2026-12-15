/** Local catalogue exercise. A valid barcode is a lookup key, never proof
 * that a seller owns an article or that two packs are interchangeable. */
import { createHash, randomUUID } from "node:crypto";
import { productBlock } from "./product-safety.mjs";
import { fail } from "./commerce-errors.mjs";
import { gtinKey } from "../markets/gtin.mjs";
import { isCountry } from "../markets/index.mjs";

const schema = `
 CREATE TABLE IF NOT EXISTS test_trade_items(
   sku TEXT PRIMARY KEY,gtin TEXT UNIQUE NOT NULL,product TEXT NOT NULL REFERENCES product_sheets(product),
   model TEXT NOT NULL,pack INTEGER NOT NULL CHECK(pack BETWEEN 1 AND 100),source TEXT NOT NULL,
   info TEXT NOT NULL CHECK(json_valid(info))
 );
 CREATE TABLE IF NOT EXISTS test_stock_receipts(
   id TEXT PRIMARY KEY,seller TEXT NOT NULL REFERENCES sellers(id),company TEXT NOT NULL,
   sku TEXT NOT NULL REFERENCES test_trade_items(sku),reference TEXT NOT NULL UNIQUE,
   UNIQUE(seller,sku)
 );
 CREATE TABLE IF NOT EXISTS test_item_reviews(
   receipt TEXT NOT NULL REFERENCES test_stock_receipts(id),version INTEGER NOT NULL CHECK(version>0),
   action TEXT NOT NULL CHECK(action IN ('submit','return','withdraw','match')),
   actor TEXT NOT NULL REFERENCES users(id),at INTEGER NOT NULL,
   claim TEXT NOT NULL CHECK(json_valid(claim)),fingerprint TEXT NOT NULL,
   reason TEXT,offer TEXT UNIQUE REFERENCES offers(id),PRIMARY KEY(receipt,version)
 );
 CREATE INDEX IF NOT EXISTS review_own_skus ON offers(seller,sku);
`;
const textId = (value) =>
  typeof value === "string" &&
  /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value);
const pack = (n) => Number.isSafeInteger(n) && n >= 1 && n <= 100;

const invalid = () => fail("INVALID_TEST_MASTER", 422);
const duplicate = (db, seller, sku) =>
  !!db
    .prepare("SELECT 1 FROM offers WHERE seller=? AND sku=?")
    .get(seller, sku);

function support(store, company, sku, n, price) {
  const receiver = store.receivers[company];
  return (
    typeof receiver?.supportsOffer === "function" &&
    receiver.supportsOffer({ company, sku, pack: n, price }) === true
  );
}

// No HTTP import. The local fixture supplies a reviewed product reference
// and a separate company receipt. Never infer a number from a title.
export function installMatchBook(store, { items, receipts }) {
  return store.tx(() => {
    const db = store.db;
    db.exec(schema);
    if (
      !Array.isArray(items) ||
      !items.length ||
      !Array.isArray(receipts) ||
      !receipts.length ||
      db.prepare("SELECT 1 FROM test_trade_items LIMIT 1").get()
    )
      invalid();
    const gtins = new Set(),
      skus = new Set();
    for (const record of items) {
      const { sku, product, source, gtin, model, variant, countries } = record;
      const key = gtinKey(gtin);
      const sheet = db
        .prepare("SELECT model FROM product_sheets WHERE product=?")
        .get(product);
      if (
        ![sku, product, source, model].every(textId) ||
        !key ||
        gtins.has(key) ||
        skus.has(sku) ||
        !sheet ||
        sheet.model !== model ||
        productBlock(db, product) ||
        !pack(record.pack) ||
        !Array.isArray(countries) ||
        !countries.length ||
        countries.some((c) => !isCountry(c)) ||
        new Set(countries).size !== countries.length
      )
        invalid();
      gtins.add(key);
      skus.add(sku);
      const related = db
        .prepare("SELECT product,info,pack FROM offers WHERE sku=? ORDER BY id")
        .all(sku);
      if (!related.length) invalid();
      const { title, category } = JSON.parse(related[0].info);
      for (const existing of related) {
        const info = JSON.parse(existing.info);
        if (
          existing.product !== product ||
          existing.pack !== record.pack ||
          info.title !== title ||
          !info.category ||
          info.category !== category ||
          info.variant !== variant
        )
          invalid();
      }
      // No seller offers, prices, stock figures or seller-specific shipping terms are copied.
      const info = JSON.stringify({ title, category, variant, countries });
      db.prepare("INSERT INTO test_trade_items VALUES(?,?,?,?,?,?,?)").run(
        sku,
        key,
        product,
        model,
        record.pack,
        source,
        info,
      );
    }
    const seen = new Set();
    for (const row of receipts) {
      const { id, reference, company, sku, seller } = row;
      const stock = db
        .prepare("SELECT company FROM sellers WHERE id=?")
        .get(seller);
      const master = db
        .prepare("SELECT * FROM test_trade_items WHERE sku=?")
        .get(sku);
      const identities = [id, "ref/" + reference, "pair/" + seller + "/" + sku];
      if (
        ![id, reference, company, sku, seller].every(textId) ||
        !master ||
        stock?.company !== company ||
        duplicate(db, seller, sku) ||
        identities.some((k) => seen.has(k)) ||
        !support(store, company, sku, master.pack)
      )
        invalid();
      for (const k of identities) seen.add(k);
      db.prepare("INSERT INTO test_stock_receipts VALUES (?,?,?,?,?)").run(
        id,
        seller,
        company,
        sku,
        reference,
      );
    }
    store.audit("local-bootstrap", "catalog-book", "test-items", {
      items: items.length,
      receipts: receipts.length,
    });
  });
}

const masterSql = `SELECT r.id,r.seller,r.company,r.sku,r.reference,m.product,m.model,m.gtin,m.pack,m.source,m.info,
 s.name AS shop,s.state AS state,s.company AS owner,p.model AS current_model,p.public_info,
 (SELECT MAX(a.seq) FROM audit a WHERE a.resource=r.seller AND a.action IN ('seller-review','application-accepted')) AS sale_revision
 FROM test_stock_receipts r JOIN test_trade_items m ON r.sku=m.sku
 JOIN sellers s ON s.id=r.seller JOIN product_sheets p ON p.product=m.product`;
function fingerprint(row) {
  return createHash("sha256").update(JSON.stringify(row)).digest("hex");
}
function latest(db, id) {
  return db
    .prepare(
      "SELECT * FROM test_item_reviews WHERE receipt=? ORDER BY version DESC LIMIT 1",
    )
    .get(id);
}
function issue(store, row, claim, previous) {
  if (row.state !== "approved") return "suspension";
  if (productBlock(store.db, row.product)) return "safety";
  if (
    row.company !== row.owner ||
    !support(store, row.owner, row.sku, row.pack, claim?.price)
  )
    return "warehouse";
  if (duplicate(store.db, row.seller, row.sku)) return "listed";
  if (
    row.model !== row.current_model ||
    (previous && previous !== fingerprint(row))
  )
    return "changed";
  return null;
}
function compare(db, row, claim) {
  const differences = [];
  const source = db
    .prepare("SELECT sku FROM test_trade_items WHERE gtin=?")
    .get(gtinKey(claim.gtin));
  if (!source) differences.push("unknown");
  else if (source.sku !== row.sku) differences.push("barcode");
  if (claim.model !== row.model) differences.push("model");
  if (claim.sku !== row.sku) differences.push("variant");
  if (claim.pack !== row.pack) differences.push("pack");
  return differences;
}

function inspect(store, actor, row, prior) {
  const db = store.db,
    pending = prior?.action === "submit",
    done = prior?.action === "match";
  const {
    id,
    seller,
    shop,
    product,
    sku,
    gtin,
    model,
    pack,
    source,
    reference,
  } = row;
  const { title, variant, countries } = JSON.parse(row.info);
  const claim = prior ? JSON.parse(prior.claim) : null;
  const related = db
    .prepare(
      "SELECT sku,pack,info FROM test_trade_items WHERE product=? ORDER BY sku",
    )
    .all(product)
    .map((r) => ({
      sku: r.sku,
      pack: r.pack,
      variant: JSON.parse(r.info).variant,
    }));
  const diffs = claim ? compare(db, row, claim) : [];
  const blocked = done
    ? null
    : issue(
        store,
        row,
        pending ? claim : null,
        pending ? prior.fingerprint : null,
      );
  const independent =
    actor.role === "admin" &&
    actor.seller !== seller &&
    actor.user !== prior?.actor;
  return {
    id,
    seller,
    shop,
    title,
    reference,
    master: { product, sku, gtin, model, variant, pack, source, countries },
    related,
    version: prior?.version ?? 0,
    action: prior?.action ?? "open",
    ...(prior && { at: prior.at, claim }),
    ...(pending && { canReview: independent }),
    differences: diffs,
    ...(blocked && { blocked }),
    ...(done && { offerId: prior.offer }),
    ...(prior?.reason && { reason: prior.reason }),
  };
}
function list(store, token) {
  const actor = store.require(token);
  if (!["seller", "admin"].includes(actor.role)) fail("FORBIDDEN", 403);
  const admin = actor.role === "admin";
  const rows = store.db
    .prepare(
      masterSql +
        (admin ? "" : " WHERE r.seller=?") +
        " ORDER BY r.seller,r.id",
    )
    .all(...(admin ? [] : [actor.seller]));
  const cards = [];
  for (const row of rows) {
    const prior = latest(store.db, row.id);
    if (admin && prior?.action !== "submit") continue;
    cards.push(inspect(store, actor, row, prior));
  }
  return cards;
}
function normalizeClaim(raw, db, row) {
  const { gtin, model, sku, price } = raw ?? {};
  if (!gtinKey(gtin)) fail("INVALID_TEST_GTIN", 422);
  if (
    !raw ||
    Object.keys(raw).length !== 5 ||
    !textId(model) ||
    !textId(sku) ||
    !pack(raw.pack) ||
    !Number.isSafeInteger(price) ||
    price < 1 ||
    price > 100000000 ||
    !db
      .prepare("SELECT 1 FROM test_trade_items WHERE product=? AND sku=?")
      .get(row.product, sku)
  )
    fail("INVALID_ITEM_CLAIM", 422);
  return { gtin, model, sku, pack: raw.pack, price };
}

function change(store, token, body) {
  return store.tx(() => {
    const actor = store.require(token);
    const { id, action, version } = body ?? {};
    const reviewing = action === "match" || action === "return";
    if (
      !textId(id) ||
      !Number.isSafeInteger(version) ||
      version < 0 ||
      (!reviewing && !["submit", "withdraw"].includes(action)) ||
      Object.keys(body).length !== (action === "submit" ? 4 : 3)
    )
      fail("INVALID_ITEM_CLAIM", 422);
    if (actor.role !== (reviewing ? "admin" : "seller")) fail("FORBIDDEN", 403);
    const db = store.db;
    const row = db.prepare(masterSql + " WHERE r.id=?").get(id);
    if (!row || (!reviewing && row.seller !== actor.seller))
      fail("NOT_FOUND", 404);
    const prior = latest(db, id);
    const claim =
      action === "submit" ? normalizeClaim(body.claim, db, row) : null;
    const acknowledged = (r) => ({
      id,
      version: r.version,
      action: r.action,
      ...(r.offer && { offerId: r.offer }),
    });
    if (
      prior &&
      prior.version === version + 1 &&
      prior.actor === actor.user &&
      action === prior.action &&
      (!claim || JSON.stringify(claim) === prior.claim)
    )
      return acknowledged(prior);
    if (
      version !== (prior?.version ?? 0) ||
      prior?.action === "match" ||
      (action === "submit"
        ? prior?.action === "submit"
        : prior?.action !== "submit")
    )
      fail("STALE_ITEM_CLAIM", 409);
    if (
      reviewing &&
      (row.seller === actor.seller || prior.actor === actor.user)
    )
      fail("INDEPENDENT_REVIEW_REQUIRED", 403);
    const fields = claim ?? JSON.parse(prior.claim);
    const differences = compare(db, row, fields);
    const blocked = issue(store, row, fields, claim ? null : prior.fingerprint);
    if (blocked && ["submit", "match"].includes(action))
      fail("ITEM_CLAIM_UNAVAILABLE", 409);
    let offer = null;
    let reason = null;
    if (action === "return") reason = blocked ?? differences[0] ?? "verify";
    if (action === "match") {
      if (differences.length) fail("ITEM_CLAIM_CONFLICT", 409);
      // Creation is a draft at version 1. Only the normal seller submission and
      // separate administrative publication may make it visible to shoppers.
      offer = "BVT-MATCH-" + randomUUID();
      db.prepare(
        `INSERT INTO offers(id,product,sku,seller,price,pack,version,state,info)
       VALUES(?,?,?,?,?,?,1,'draft',?)`,
      ).run(
        offer,
        row.product,
        row.sku,
        row.seller,
        fields.price,
        row.pack,
        row.info,
      );
    }
    const proof = claim ? fingerprint(row) : prior.fingerprint;
    db.prepare(
      `INSERT INTO test_item_reviews(receipt,version,action,actor,at,claim,fingerprint,reason,offer)
      VALUES(?,?,?,?,?,?,?,?,?)`,
    ).run(
      id,
      version + 1,
      action,
      actor.user,
      store.now(),
      JSON.stringify(fields),
      proof,
      reason,
      offer,
    );
    store.audit(actor.user, "catalog-" + action, id, {
      seller: row.seller,
      sku: row.sku,
      source: row.source,
      reference: row.reference,
      version: version + 1,
      differences,
      reason,
      offer,
    });
    return acknowledged({ version: version + 1, action, offer });
  });
}
export function labCatalogReview(store) {
  return {
    scope: "test-receipts-v1",
    list: (token) => list(store, token),
    change: (token, body) => change(store, token, body),
  };
}
