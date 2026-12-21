import type { CatalogueClient } from "../catalog/seller-fields";
import { assertSellerAccount } from "../catalog/seller-fields";
import { destinations, readFacts } from "../catalog/store-facts";
import { warehouse, type RegisterItem } from "../catalog/warehouse-register";
import {
  sameStore,
  invalidReport,
  type Scope,
  type DirectoryItem,
} from "../catalog/workspace-access";
import { gtinKey } from "../../../../../packages/markets/gtin.mjs";
import { hasContact } from "../../../../../packages/markets/private-contact.mjs";

type Report = Awaited<ReturnType<typeof warehouse>>;
export type Lookup = "barcode" | "sku";
// A numeric SKU might be another article's valid EAN. Never merge the two
// namespaces or convert an invalid scan to a seller SKU lookup.
export function shippingItem(report: Report, mode: Lookup, input: string) {
  const needle = input.trim();
  if (!needle || needle.length > 500) return null;
  let match: RegisterItem | null = null;
  if (mode === "barcode") {
    const canonical = gtinKey(needle);
    if (!canonical) return null;
    const rows = report.items.filter((r) => r.barcodes.some((c) => gtinKey(c) === canonical));
    if (rows.length === 1) match = rows[0];
  } else if (mode === "sku") {
    const rows = report.items.filter((r) => r.code.toLowerCase() === needle.toLowerCase());
    if (rows.length === 1) match = rows[0];
  }
  return match &&
    !match.codeIssue &&
    match.skuStatus === "active" &&
    match.productStatus === "active" &&
    match.product
    ? match
    : null;
}
export async function storeCheck(
  db: CatalogueClient,
  scope: Scope,
  member: DirectoryItem,
  item: RegisterItem,
  mode: Lookup,
  needle: string,
) {
  if (
    !scope.store ||
    scope.store !== member.store_id ||
    member.company_id !== scope.company ||
    member.store_status !== "active"
  )
    invalidReport();
  const confirm = async () => {
    const report = await warehouse(db, scope, false);
    const current = shippingItem(report, mode, needle);
    if (
      !sameStore(member, report.shop) ||
      !current ||
      JSON.stringify(current) !== JSON.stringify(item)
    )
      invalidReport();
  };
  await confirm();
  // These are four independent observations. A configured origin is never
  // a price for shipping, coverage or a customer date.
  const markets = await Promise.all(
    destinations.map((market) =>
      readFacts(db, scope, market, [{ sku: item.sku, product: item.product }]),
    ),
  );
  await confirm();
  await assertSellerAccount(db, scope.actor);
  return markets.map((r) => {
    const row = r.items[0];
    const assignments = row.assignments.map((a) => ({
      mode: a.mode,
      origin: hasContact(a.origin) ? null : a.origin,
    }));
    return {
      country: r.market,
      observed: r.observed,
      price: row.price_minor,
      until: row.price_until,
      conflict: row.price_conflict,
      tax: row.tax_approved,
      assignments,
    };
  });
}
export type StoreChecks = Awaited<ReturnType<typeof storeCheck>>;
