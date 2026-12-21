import { previewInvoiceTiers } from "./invoice-tiers.mjs";

// A local, single-week illustration based on whole original invoice counts.
// Integers identify hypothetical shops and companies. No customer fields,
// ledger IDs, authorisation, billing or settlement side effects belong here.
const whole = (value) => Number.isSafeInteger(value) && value >= 1;
function invalid() {
  throw new RangeError("INVALID_WEEKLY_EXAMPLE");
}
export function compareIssuance(shops) {
  if (!Array.isArray(shops) || !shops.length || shops.length > 24) invalid();
  const used = new Set();
  const sums = new Map();
  for (const shop of shops) {
    if (
      !shop ||
      typeof shop !== "object" ||
      Object.keys(shop).sort().join(",") !== "authority,company,originals,store"
    )
      invalid();
    const { store, company, authority, originals } = shop;
    if (
      !whole(store) ||
      !whole(company) ||
      used.has(store) ||
      !["delegated", "own"].includes(authority) ||
      !Number.isSafeInteger(originals) ||
      originals < 0 ||
      originals > 1_000_000
    )
      invalid();
    used.add(store);
    const item = sums.get(company) ?? {
      company,
      stores: 0,
      quantity: 0,
      excluded: 0,
    };
    item.stores++;
    if (authority === "delegated") item.quantity += originals;
    else item.excluded += originals;
    sums.set(company, item);
  }
  return [...sums.values()]
    .sort((a, b) => a.company - b.company)
    .map(({ company, quantity, stores, excluded }) => ({
      company,
      stores,
      excluded,
      ...previewInvoiceTiers(quantity),
    }));
}
