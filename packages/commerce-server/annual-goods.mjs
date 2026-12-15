/** Pure training calculation for the three synthetic goods examples in A35.
 * Inputs are stipulated consideration in EUR cents. Nothing here determines
 * the operator's status, makes a filing or decides a seller's tax position.
 */
import { createHash } from "node:crypto";
import { fail } from "./commerce-errors.mjs";
import { salesPeriod } from "./seller-report.mjs";

const bad = () => fail("YEAR_FIXTURE_INVALID", 422);
const key = (s) => typeof s === "string" && /^[a-z][a-z0-9-]{1,47}$/.test(s);
const cents = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1_000_000_000;
const exactly = (obj, fields) => {
  if (
    !obj ||
    typeof obj !== "object" ||
    Array.isArray(obj) ||
    Object.keys(obj).sort().join(",") !== fields
  )
    bad();
};
const digest = (o) =>
  createHash("sha256").update(JSON.stringify(o)).digest("hex");
function boundaries(year) {
  if (!Number.isSafeInteger(year) || year < 2000 || year > 2098) bad();
  return [0, 3, 6, 9, 12].map((month) => {
    const date = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
    return salesPeriod(date, date).start;
  });
}
const conditions = (sales, amountCents, other) => ({
  countBelow30: sales < 30,
  amountAtMost2000: amountCents <= 200000,
  goodsThresholdMet: sales > 0 ? sales < 30 && amountCents <= 200000 : null,
  otherExclusion: other,
});

function buildBook(sellers, activities) {
  if (
    !Array.isArray(sellers) ||
    sellers.length === 0 ||
    sellers.length > 100 ||
    !Array.isArray(activities) ||
    activities.length > 10000
  )
    bad();
  const people = new Map(),
    shops = new Map(),
    ledger = new Map();
  for (const seller of sellers) {
    exactly(seller, "otherExclusion,seller,shops");
    if (
      !key(seller.seller) ||
      people.has(seller.seller) ||
      !["unchecked", "none-assumed", "separate-example"].includes(
        seller.otherExclusion,
      ) ||
      !Array.isArray(seller.shops) ||
      seller.shops.length < 1 ||
      seller.shops.length > 25
    )
      bad();
    people.set(seller.seller, seller);
    for (const shop of seller.shops) {
      if (!key(shop) || shops.has(shop)) bad();
      shops.set(shop, seller.seller);
    }
  }
  for (const item of activities) {
    exactly(item, "activity,amountCents,at,shop");
    if (
      !key(item.activity) ||
      ledger.has(item.activity) ||
      !shops.has(item.shop) ||
      !cents(item.amountCents) ||
      typeof item.at !== "string" ||
      !Number.isFinite(Date.parse(item.at)) ||
      new Date(item.at).toISOString() !== item.at
    )
      bad();
    ledger.set(item.activity, {
      seller: shops.get(item.shop),
      shop: item.shop,
      at: Date.parse(item.at),
      amountCents: item.amountCents,
      version: 1,
    });
  }
  return { people, ledger };
}

// Replacement values always use the original seller, outlet and local
// quarter. A withdrawn activity is excluded, a corrected one counts once.
function apply(ledger, edits) {
  if (!Array.isArray(edits) || edits.length > 10000) bad();
  for (const c of edits) {
    exactly(c, "activity,amountCents,priorCents,priorVersion,shop");
    const prior = ledger.get(c.activity);
    if (
      !prior ||
      prior.shop !== c.shop ||
      prior.version !== c.priorVersion ||
      prior.amountCents === null ||
      prior.amountCents !== c.priorCents ||
      prior.amountCents === c.amountCents ||
      !(c.amountCents === null || cents(c.amountCents))
    )
      bad();
    prior.amountCents = c.amountCents;
    prior.version++;
  }
}

function snapshot(bounds, ledger, seller) {
  const quarters = bounds
    .slice(0, -1)
    .map((_, i) => ({ quarter: i + 1, sales: 0, amountCents: 0 }));
  for (const row of ledger.values()) {
    if (
      row.seller !== seller.seller ||
      row.amountCents === null ||
      row.at < bounds[0] ||
      row.at >= bounds[4]
    )
      continue;
    const quarter = quarters[bounds.findIndex((end) => end > row.at) - 1];
    quarter.sales++;
    quarter.amountCents += row.amountCents;
  }
  const sales = quarters.reduce((s, q) => s + q.sales, 0);
  const amountCents = quarters.reduce((s, q) => s + q.amountCents, 0);
  if (!Number.isSafeInteger(amountCents)) bad();
  return {
    sales,
    amountCents,
    quarters,
    ...conditions(sales, amountCents, seller.otherExclusion),
  };
}

/** Build a deterministic single-seller original and (if totals change)
 * a linked replacement. Other sellers and out-of-year entries never
 * contribute to either digest. No activity, customer or shop identifiers
 * leave the calculation except the pseudonymous synthetic seller key. */
export function annualFiles(
  { year, sellers, activities, edits = [] },
  sellerId,
) {
  const bounds = boundaries(year);
  const { people, ledger } = buildBook(sellers, activities);
  const seller = people.get(sellerId);
  if (!seller) bad();
  const header = {
    schema: "borvat.example.goods-year.v1",
    purpose: "synthetic-threshold-training",
    submission: false,
    seller: sellerId,
    year,
    timeZone: "Europe/Amsterdam",
    currency: "EUR",
    outlets: seller.shops.length,
  };
  const before = snapshot(bounds, ledger, seller);
  apply(ledger, edits);
  const after = snapshot(bounds, ledger, seller);
  const changed = after.quarters.flatMap((q, i) => {
    const old = before.quarters[i];
    return q.sales === old.sales && q.amountCents === old.amountCents
      ? []
      : [{ before: old, after: q }];
  });
  const file = (body) => ({ ...body, digest: digest(body) });
  const original = file({ ...header, edition: 1, summary: before });
  const correction = changed.length
    ? file({
        ...header,
        edition: 2,
        replaces: original.digest,
        changed,
        summary: after,
      })
    : null;
  return { original, correction };
}
