/** The same GTIN syntax used by the marketplace. None of these test identifiers
 * prove ownership or assignment. Stock is in sellable packs, never loose units. */
import { gtinKey } from "../../../packages/markets/gtin.mjs";
import { hasContact } from "../../../packages/markets/private-contact.mjs";
export const serial = gtinKey;
export const ensure = (ok, key) => {
  if (!ok) throw new Error(key);
};
export function fields(value, keys) {
  ensure(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).length === keys.length &&
      keys.every((k) => Object.hasOwn(value, k)),
    "fields",
  );
}
export function whole(value, min = 0, max = 999999) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}
export function readMoney(input) {
  if (
    typeof input !== "string" ||
    !/^(?:0|[1-9]\d{0,5})(?:[,.]\d{1,2})?$/.test(input)
  )
    return null;
  const [whole, fraction = ""] = input.split(/[,.]/);
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
export const readCount = (value) =>
  typeof value === "string" && /^(?:0|[1-9]\d{0,5})$/.test(value)
    ? Number(value)
    : null;
export const pending = (o) =>
  ["new", "picked", "packed", "labelled"].includes(o.stage);
export function reserved(s, p) {
  return s.orders.reduce(
    (n, o) => n + (o.sku === p.sku && pending(o) ? o.qty : 0),
    0,
  );
}
export const available = (s, p) => p.stock - reserved(s, p);
export function findMatch(s, id) {
  const key = serial(id);
  return s.products.find(
    (p) =>
      p.sku === String(id).toUpperCase() || (key && serial(p.gtin) === key),
  );
}
export function initialProducts(tag, offset) {
  // Synthetic restricted-circulation examples. Prices for new orders only.
  return [
    [25, "0206400000255", 2495, 42, 1],
    [24, "0206400000248", 3290, 28, 1],
    [15, "0206400000156", 6995, 18, 1],
    [21, "0206400000217", 1595, 12, 1],
    [26, "0206400000262", 4750, 45, 1],
    [19, "0206400000194", 3950, 0, 1],
    [17, "0206400000170", 4495, 2, 1],
    [23, "0206400000231", 7500, 21, 1],
    [28, "0206400000286", 9495, 8, 1],
    [18, "0206400000187", 8790, 9, 1],
    [22, "0206400000224", 2500, 26, 2],
    [27, "0206400000279", 11900, 7, 1],
    [20, "0206400000200", 5600, 0, 1],
    [29, "0206400000293", 7995, 4, 1],
    [16, "0206400000163", 39900, 8, 1],
  ].map(([image, gtin, priceCents, stock, pack], i) => ({
    sku: tag + "-" + (5012 - i),
    gtin,
    image,
    priceCents: priceCents + offset * 100,
    stock,
    pack,
    service: i % 3 === 0 ? "standard" : "economy",
    state:
      i === 6 ? "paused" : i === 12 ? "draft" : i === 14 ? "review" : "live",
    markets:
      i === 6
        ? ["NL", "BE"]
        : i === 7
          ? ["DE", "FR"]
          : ["NL", "BE", "DE", "FR"],
    approved: ![12, 14].includes(i),
    complete: i !== 12,
    title: null,
  }));
}
function checkTerms(s, product, { priceCents, stock, service }) {
  ensure(whole(priceCents, 1, 99999999), "price");
  ensure(whole(stock), "stock");
  ensure(!product || stock >= reserved(s, product), "heldStock");
  ensure(["standard", "economy"].includes(service), "service");
}
export function validateCreation(s, data) {
  fields(data, [
    "sku",
    "gtin",
    "pack",
    "title",
    "priceCents",
    "stock",
    "service",
    "safety",
  ]);
  ensure(!!serial(data.gtin), "gtin");
  ensure(
    typeof data.sku === "string" && /^[A-Z][A-Z0-9-]{2,23}$/.test(data.sku),
    "sku",
  );
  ensure(!findMatch(s, data.gtin) && !findMatch(s, data.sku), "match");
  ensure(whole(data.pack, 1, 1000), "pack");
  ensure(
    typeof data.title === "string" &&
      data.title.trim() === data.title &&
      /^[\p{L}\d][\p{L}\p{M} \d’,&().+-]{2,79}$/u.test(data.title) &&
      !hasContact(data.title),
    "title",
  );
  ensure(data.safety === true, "safety");
  checkTerms(s, null, data);
  return data;
}
export function updateOffer(s, payload) {
  fields(payload, ["sku", "priceCents", "stock", "state", "service"]);
  const item = s.products.find((p) => p.sku === payload.sku);
  ensure(item, "sku");
  checkTerms(s, item, payload);
  ensure(
    item.approved
      ? ["live", "paused"].includes(payload.state)
      : payload.state === item.state,
    "needsReview",
  );
  Object.assign(item, payload);
}
export function createOffer(s, payload) {
  const { sku, gtin, pack, title, priceCents, stock, service } =
    validateCreation(s, payload);
  s.products.unshift({
    sku,
    gtin,
    pack,
    title,
    priceCents,
    stock,
    service,
    state: "review",
    approved: false,
    complete: true,
    markets: ["NL", "BE", "DE", "FR"],
    image: null,
  });
}

export const csvHeader = "sku;gtin;pack;price;stock";
export function csvHeaderFor(mode = "import") {
  if (mode === "bulkPrice") return "sku;gtin;pack;price";
  if (mode === "bulkStock") return "sku;gtin;pack;stock";
  ensure(mode === "import", "fields");
  return csvHeader;
}
const amount = (n) =>
  Math.floor(n / 100) + "," + String(n % 100).padStart(2, "0");
const csvRow = (p, mode, sample = false) => {
  const cells = [p.sku, p.gtin, p.pack];
  if (mode !== "bulkStock")
    cells.push(amount(p.priceCents + (sample ? 100 : 0)));
  if (mode !== "bulkPrice")
    cells.push(p.stock + (sample && mode === "bulkStock" ? 1 : 0));
  return cells.join(";");
};
export function csvExample(s, mode = "import") {
  const rows = s.products
    .filter(
      (p) =>
        p.approved &&
        (mode === "bulkStock" ? p.stock < 999999 : p.priceCents <= 99999899),
    )
    .slice(0, 2);
  return [csvHeaderFor(mode), ...rows.map((p) => csvRow(p, mode, true))].join(
    "\n",
  );
}
export const stockReport = (s, mode = "import") =>
  [csvHeaderFor(mode), ...s.products.map((p) => csvRow(p, mode))].join("\r\n");
export const MAX_CSV = 64 * 1024;
export const MAX_ROWS = 500;

/** Only the requested columns may be present. A stock-only upload cannot
 * roll back a new price, even if based on an old export. Reject a bad batch
 * in full, without evaluating formulas or opening links. */
export function csvPreview(s, csv, mode = "import") {
  const header = csvHeaderFor(mode);
  const rows = [],
    errors = [];
  const fail = (line, reason) => {
    errors.push({ line, reason });
  };
  if (
    typeof csv !== "string" ||
    new TextEncoder().encode(csv).length > MAX_CSV
  ) {
    fail(1, "size");
    return { rows, errors };
  }
  const lines = csv
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\n$/, "")
    .split("\n");
  if (lines.shift() !== header) fail(1, "header");
  if (!lines.length || lines.length > MAX_ROWS) {
    fail(2, "size");
    return { rows, errors };
  }
  const seen = new Set();
  for (const [index, line] of lines.entries()) {
    try {
      const cols = line.split(";");
      ensure(cols.length === (mode === "import" ? 5 : 4), "fields");
      const [sku, gtin, pack] = cols;
      const item = s.products.find((p) => p.sku === sku);
      ensure(item, "sku");
      ensure(serial(gtin) && serial(gtin) === serial(item.gtin), "gtin");
      ensure(item.pack === readCount(pack), "pack");
      ensure(!seen.has(sku), "duplicate");
      seen.add(sku);
      const next = {
        priceCents: mode === "bulkStock" ? item.priceCents : readMoney(cols[3]),
        stock: mode === "bulkPrice" ? item.stock : readCount(cols.at(-1)),
      };
      checkTerms(s, item, { ...next, service: item.service });
      rows.push({
        line: index + 2,
        sku,
        gtin: item.gtin,
        pack: item.pack,
        before: { priceCents: item.priceCents, stock: item.stock },
        next,
      });
    } catch (e) {
      fail(index + 2, e.message);
    }
  }
  return { rows, errors };
}
export function applyBatch(s, csv, mode) {
  const { rows, errors } = csvPreview(s, csv, mode);
  ensure(!errors.length && rows.length, "invalidBatch");
  s.undo = rows.filter(
    ({ next, before }) =>
      next.stock !== before.stock || next.priceCents !== before.priceCents,
  );
  ensure(s.undo.length, "unchanged");
  for (const { sku, next } of s.undo)
    Object.assign(
      s.products.find((p) => p.sku === sku),
      next,
    );
}
export function undoBatch(s) {
  ensure(s.undo?.length, "stale");
  for (const { sku, before, next } of s.undo) {
    const p = s.products.find((p) => p.sku === sku);
    ensure(
      p?.stock === next.stock &&
        p.priceCents === next.priceCents &&
        before.stock >= reserved(s, p),
      "stale",
    );
    Object.assign(p, before);
  }
  s.undo = null;
}
