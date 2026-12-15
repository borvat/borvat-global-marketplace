/** Order-date report for one test shop. Read-only projection, no balances,
 * accruals, bank settlement or payment instructions. Only matched test flows
 * contribute amounts. A later credit changes the current view of that sale.
 */
import { createHash } from "node:crypto";
import { readReferences } from "./return-series.mjs";
import { sellerStatement } from "./seller-statement.mjs";
import { fail } from "./commerce-errors.mjs";
import { isCountry } from "../markets/index.mjs";

const day = 86_400_000;
const zone = "Europe/Amsterdam";
const local = new Intl.DateTimeFormat("en-CA", {
  timeZone: zone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const numbers = (ms) =>
  Object.fromEntries(
    local
      .formatToParts(ms)
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, +p.value]),
  );
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
function localDay(ms) {
  const p = numbers(ms);
  return iso(Date.UTC(p.year, p.month - 1, p.day));
}
const invalid = () => fail("INVALID_SALES_PERIOD", 422);
function checkDate(key) {
  if (
    typeof key !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(key) ||
    key < "1970-01-01" ||
    key > "9998-12-31"
  )
    invalid();
  const date = Date.parse(key + "T00:00:00.000Z");
  if (!Number.isSafeInteger(date) || iso(date) !== key) invalid();
  return date;
}
// Each boundary separately, so a period crossing a clock change may contain
// a 23-hour or a 25-hour day. Use an inclusive local date, exclusive SQL bound.
function midnight(date) {
  const p = numbers(date);
  return (
    date -
    (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - date)
  );
}
export function salesPeriod(from, through) {
  const first = checkDate(from),
    last = checkDate(through);
  if (last < first || last - first >= 31 * day) invalid();
  return { start: midnight(first), end: midnight(last + day) };
}
const keys = [
  "itemsCents",
  "shippingCents",
  "invoiceCents",
  "creditCents",
  "creditShippingCents",
  "grossFeeCents",
  "reversedFeeCents",
  "netFeeCents",
  "residualCents",
];
const identifier = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;
const uuid = /^BVT-TEST-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const zero = () => Object.fromEntries(keys.map((k) => [k, 0]));

function view(row, sellerId) {
  if (!uuid.test(row.id) || !isCountry(row.country))
    fail("SALES_REPORT_UNAVAILABLE", 409);
  const identity = {
    order: row.id,
    date: localDay(row.created),
    country: row.country,
  };
  const hold = { ...identity, state: "review" };
  try {
    const body = JSON.parse(row.body);
    if (
      !body.lines.some(
        (l) => l.sellerId === sellerId && l.company === row.company,
      )
    )
      return hold;
    const part = {
      sellerId,
      company: row.company,
      state: row.state,
      ...readReferences(JSON.parse(row.refs)),
      ...(row.notice && { returnNotice: true }),
    };
    const { illustration: v } = sellerStatement(
      body,
      part,
      { status: row.payment, pendingReview: !!row.pendingReview },
      row.provider,
    );
    if (!v) return { ...identity, state: "unconfigured" };
    if (v.state !== "matched") return { ...identity, state: v.state };
    // Explicit allow-list. A report never contains buyer information, addresses,
    // raw payment/warehouse references, operator identities or order messages.
    const amounts = Object.fromEntries(keys.map((k) => [k, v[k]]));
    if (
      !keys.every((k) => Number.isSafeInteger(amounts[k]) && amounts[k] >= 0) ||
      v.itemsCents + v.shippingCents !== v.invoiceCents ||
      v.grossFeeCents - v.reversedFeeCents !== v.netFeeCents ||
      v.creditShippingCents > v.shippingCents ||
      v.creditShippingCents > v.creditCents ||
      v.invoiceCents - v.creditCents - v.netFeeCents !== v.residualCents
    )
      return hold;
    return {
      ...identity,
      state: "matched",
      version: v.version,
      itemsBps: v.itemsBps,
      ...amounts,
    };
  } catch {
    // Quarantine an unreadable calculation instead of counting its order as zero.
    return hold;
  }
}

export function sellerReport(store, token, requestUrl) {
  const actor = store.require(token);
  if (!["seller", "admin"].includes(actor.role)) fail("FORBIDDEN", 403);
  const q = new URL(requestUrl).searchParams;
  for (const k of q.keys()) {
    if (
      !["seller", "from", "through", "country"].includes(k) ||
      q.getAll(k).length !== 1
    )
      invalid();
  }
  const sellerId =
    q.get("seller") ?? (actor.role === "seller" ? actor.seller : null);
  if (
    typeof sellerId !== "string" ||
    !identifier.test(sellerId) ||
    (actor.role === "seller" && actor.seller !== sellerId)
  )
    fail("FORBIDDEN", 403);
  const country = q.get("country");
  if (country !== null && !isCountry(country)) invalid();
  const { start, end } = salesPeriod(q.get("from"), q.get("through"));
  const shop = store.db
    .prepare("SELECT id,company FROM sellers WHERE id=?")
    .get(sellerId);
  if (!shop) fail("FORBIDDEN", 403);
  const args = [shop.id, shop.company, start, end];
  if (country) args.push(country);
  const result = [];
  const counts = {
    matched: 0,
    pending: 0,
    review: 0,
    cancelled: 0,
    unconfigured: 0,
  };
  const totals = zero();
  const asOf = new Date(store.now()).toISOString();
  // One consistent read. Scope at the database, before applying range,
  // limit or totals. Never silently export the first page of a large period.
  const statement = store.db.prepare(`
   SELECT o.id,o.created,o.body,json_extract(o.body,'$.country') AS country,
     p.state,p.company,p.refs,m.provider,m.status AS payment,
     EXISTS(SELECT 1 FROM payment_exceptions e WHERE e.order_id=o.id AND e.resolved=0) AS pendingReview,
     EXISTS(SELECT 1 FROM return_notices r WHERE r.order_id=o.id AND r.seller=p.seller) AS notice
   FROM portions p JOIN orders o ON o.id=p.order_id
   LEFT JOIN payments m ON m.order_id=o.id
   WHERE p.seller=? AND p.company=? AND o.created>=? AND o.created<?
   ${country ? "AND json_extract(o.body,'$.country')=?" : ""}
   ORDER BY o.created DESC,o.id DESC LIMIT 5001`);
  for (const row of statement.iterate(...args)) {
    if (result.length >= 5000) fail("NARROW_SALES_PERIOD", 422);
    const item = view(row, sellerId);
    result.push(item);
    if (Object.hasOwn(counts, item.state)) counts[item.state]++;
    else counts.pending++;
    if (item.state === "matched")
      for (const k of keys) {
        totals[k] += item[k];
        if (!Number.isSafeInteger(totals[k]))
          fail("SALES_REPORT_UNAVAILABLE", 409);
      }
  }
  const data = {
    schema: "borvat.test-sales.v1",
    simulation: true,
    currency: "EUR",
    basis: "order-created",
    timeZone: zone,
    seller: sellerId,
    country,
    from: q.get("from"),
    through: q.get("through"),
    counts,
    totals,
    rows: result,
  };
  // A content identifier for comparing two exports, not a document signature.
  const revision = createHash("sha256")
    .update(JSON.stringify(data))
    .digest("hex");
  return { ...data, asOf, revision };
}
