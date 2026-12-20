import { z } from "zod";
import { gtinKey } from "../../../../../packages/markets/gtin.mjs";
import { type CatalogueClient } from "./seller-fields";
import {
  checkStore,
  collect,
  guid,
  invalidReport,
  permission,
  readStore,
  type Scope,
} from "./workspace-access";

export const state = z.enum(["draft", "active", "inactive", "archived"]);
const count = z.int().nonnegative();
const text = z.string().trim().min(1).max(500);
const time = z.iso.datetime({ offset: true });
const skuShape = z.object({
  id: guid,
  company_id: guid,
  code: text,
  status: state,
  product_id: guid.nullable(),
  tracking_mode: z.enum(["none", "lot", "serial"]),
  updated_at: time,
});
const productShape = z.object({
  id: guid,
  company_id: guid,
  title: text,
  status: state,
  brand: z.string().nullable(),
  updated_at: time,
});
const identifier = z.object({ id: guid, company_id: guid, sku_id: guid, ean: z.string() });
const balance = z.object({
  id: guid,
  company_id: guid,
  sku_id: guid,
  warehouse_id: guid,
  location_id: guid.nullable(),
  disposition: text,
  quantity: count,
  updated_at: time,
  version: count,
  warehouses: z.object({ id: guid, company_id: guid, code: text, name: text }),
  warehouse_locations: z.object({ id: guid, warehouse_id: guid, code: text }).nullable(),
});
const activeHold = z.object({
  id: guid,
  sku_id: guid,
  required_base_quantity: z.int().positive(),
  consumed_quantity: count,
  released_quantity: count,
  updated_at: time,
  inventory_reservation_headers: z.object({ company_id: guid, status: z.literal("active") }),
});

function movements(db: CatalogueClient, company: string) {
  return Promise.all([
    collect(
      (a, b) =>
        db
          .from("inventory_balances")
          .select(
            "id,company_id,sku_id,warehouse_id,location_id,quantity,disposition,updated_at,version,warehouses(id,company_id,code,name),warehouse_locations(id,warehouse_id,code)",
            { count: "exact" },
          )
          .eq("company_id", company)
          .order("id")
          .range(a, b),
      balance,
      (r) => r.id,
    ),
    collect(
      (a, b) =>
        db
          .from("inventory_reservation_lines")
          .select(
            "id,sku_id,required_base_quantity,consumed_quantity,released_quantity,updated_at,inventory_reservation_headers!inner(company_id,status)",
            { count: "exact" },
          )
          .eq("inventory_reservation_headers.company_id", company)
          .eq("inventory_reservation_headers.status", "active")
          .order("id")
          .range(a, b),
      activeHold,
      (r) => r.id,
    ),
  ]);
}
function catalogue(db: CatalogueClient, company: string) {
  return Promise.all([
    collect(
      (a, b) =>
        db
          .from("catalog_skus")
          .select("id,company_id,code,status,product_id,tracking_mode,updated_at", {
            count: "exact",
          })
          .eq("company_id", company)
          .order("id")
          .range(a, b),
      skuShape,
      (r) => r.id,
    ),
    collect(
      (a, b) =>
        db
          .from("catalog_products")
          .select("id,company_id,title,status,brand,updated_at", { count: "exact" })
          .eq("company_id", company)
          .order("id")
          .range(a, b),
      productShape,
      (r) => r.id,
    ),
    collect(
      (a, b) =>
        db
          .from("channel_ean_map")
          .select("id,company_id,sku_id,ean", { count: "exact" })
          .eq("company_id", company)
          .order("id")
          .range(a, b),
      identifier,
      (r) => r.id,
    ),
  ]);
}

function sum(a: number, b: number) {
  if (!Number.isSafeInteger(a + b) || a < 0 || b < 0) invalidReport();
  return a + b;
}
type Bin = {
  warehouse: string;
  name: string;
  location: string | null;
  sellable: number;
  other: number;
  updated: string;
};
type Stock = {
  bins: Bin[];
  recorded: number;
  sellable: number;
  other: number;
  reserved: number;
  free: number;
  shortage: number;
};
type Totals = Omit<Stock, "bins"> & { unrecorded: number };
export type RegisterItem = {
  sku: string;
  product: string | null;
  code: string;
  title: string | null;
  brand: string | null;
  tracking: "none" | "lot" | "serial";
  skuStatus: string;
  productStatus: string | null;
  barcodes: string[];
  codeIssue: boolean;
  stock: Stock | null;
};
type StockData = Awaited<ReturnType<typeof movements>>;
function stocks(company: string, ids: Set<string>, [balances, holds]: StockData) {
  const locations = new Map<string, Map<string, Bin>>();
  const reservations = new Map<string, number>();
  for (const b of balances) {
    const w = b.warehouses,
      l = b.warehouse_locations;
    if (
      b.company_id !== company ||
      w.company_id !== company ||
      w.id !== b.warehouse_id ||
      !ids.has(b.sku_id) ||
      (l?.id ?? null) !== b.location_id ||
      (l && l.warehouse_id !== w.id)
    )
      invalidReport();
    const bins = locations.get(b.sku_id) ?? new Map<string, Bin>();
    const key = w.id + ":" + (l?.id ?? "");
    const bin = bins.get(key) ?? {
      warehouse: w.code,
      name: w.name,
      location: l?.code ?? null,
      sellable: 0,
      other: 0,
      updated: b.updated_at,
    };
    if (w.code !== bin.warehouse || w.name !== bin.name || (l?.code ?? null) !== bin.location)
      invalidReport();
    if (Date.parse(b.updated_at) > Date.parse(bin.updated)) bin.updated = b.updated_at;
    const field = b.disposition === "sellable" ? "sellable" : "other";
    bin[field] = sum(bin[field], b.quantity);
    bins.set(key, bin);
    locations.set(b.sku_id, bins);
  }
  // The active line is the company-wide claim. No second deduction from
  // each location, shipment, pick or published quantity.
  for (const h of holds) {
    if (h.inventory_reservation_headers.company_id !== company || !ids.has(h.sku_id))
      invalidReport();
    const n = h.required_base_quantity - sum(h.consumed_quantity, h.released_quantity);
    if (n < 0 || (n && !locations.has(h.sku_id))) invalidReport();
    reservations.set(h.sku_id, sum(reservations.get(h.sku_id) ?? 0, n));
  }
  const result = new Map<string, Stock>();
  for (const [sku, entries] of locations) {
    const bins = Array.from(entries.values());
    const sellable = bins.reduce((n, b) => sum(n, b.sellable), 0);
    const other = bins.reduce((n, b) => sum(n, b.other), 0);
    const reserved = reservations.get(sku) ?? 0;
    result.set(sku, {
      bins,
      recorded: sum(sellable, other),
      sellable,
      other,
      reserved,
      free: Math.max(0, sellable - reserved),
      shortage: Math.max(0, reserved - sellable),
    });
  }
  return result;
}
function totals(items: RegisterItem[]): Totals {
  const result = {
    recorded: 0,
    sellable: 0,
    other: 0,
    reserved: 0,
    free: 0,
    shortage: 0,
    unrecorded: 0,
  };
  for (const item of items) {
    if (item.stock)
      for (const k of ["recorded", "sellable", "other", "reserved", "free", "shortage"] as const) {
        result[k] = sum(result[k], item.stock[k]);
      }
    else result.unrecorded++;
  }
  return result;
}
function prepare(
  company: string,
  [skus, products, codes]: Awaited<ReturnType<typeof catalogue>>,
  data: StockData | null,
) {
  const byId = new Map(products.map((p) => [p.id, p]));
  const ids = new Set(skus.map((row) => row.id));
  if (
    products.some((p) => p.company_id !== company) ||
    skus.some((s) => s.company_id !== company || (s.product_id && !byId.has(s.product_id)))
  )
    invalidReport();
  const inventory = data ? stocks(company, ids, data) : null;
  const owner = new Map<string, { sku: string; raw: string }>();
  const issues = new Set<string>(),
    conflicts = new Set<string>();
  for (const c of codes) {
    if (c.company_id !== company || !ids.has(c.sku_id)) invalidReport();
    const canonical = gtinKey(c.ean);
    if (!canonical) {
      issues.add(c.sku_id);
      continue;
    }
    const previous = owner.get(canonical);
    if (previous && previous.sku !== c.sku_id) {
      issues.add(previous.sku);
      issues.add(c.sku_id);
      conflicts.add(canonical);
    } else if (!previous) owner.set(canonical, { sku: c.sku_id, raw: c.ean });
  }
  const bySku = new Map<string, string[]>();
  for (const [canonical, entry] of owner)
    if (!conflicts.has(canonical)) {
      const list = bySku.get(entry.sku) ?? [];
      list.push(entry.raw);
      bySku.set(entry.sku, list);
    }
  const items: RegisterItem[] = skus
    .map((s) => {
      const p = s.product_id ? byId.get(s.product_id) : null;
      return {
        sku: s.id,
        product: s.product_id,
        code: s.code,
        title: p?.title ?? null,
        brand: p?.brand ?? null,
        tracking: s.tracking_mode,
        skuStatus: s.status,
        productStatus: p?.status ?? null,
        barcodes: bySku.get(s.id) ?? [],
        codeIssue: issues.has(s.id),
        stock: inventory?.get(s.id) ?? null,
      };
    })
    .sort((a, b) => a.code.localeCompare(b.code, "nl") || a.sku.localeCompare(b.sku));
  return { items, totals: inventory ? totals(items) : null };
}

/** This report never authorizes checkout or reservation. Re-read changing
 * balances and active lines; two client reads are not a database lock.
 * Company stock is not a store allocation. Missing ledgers stay unknown. */
export async function warehouse(db: CatalogueClient, scope: Scope, withInventory = true) {
  const shop = await readStore(db, scope);
  const [catalog, inventory] = await Promise.all([
    permission(db, scope, "catalog.read"),
    withInventory ? permission(db, scope, "inventory.read") : false,
  ]);
  if (!catalog) invalidReport();
  const [core, initial] = await Promise.all([
    catalogue(db, scope.company),
    inventory ? movements(db, scope.company) : null,
  ]);
  const snapshot = prepare(scope.company, core, initial);
  if (initial) {
    const latest = await movements(db, scope.company);
    if (
      latest.some(
        (rows, i) =>
          rows.length !== initial[i].length ||
          rows.some((row, j) => JSON.stringify(row) !== JSON.stringify(initial[i][j])),
      )
    )
      invalidReport();
  }
  if (
    !(await permission(db, scope, "catalog.read")) ||
    (inventory && !(await permission(db, scope, "inventory.read")))
  )
    invalidReport();
  await checkStore(db, scope, shop);
  return { ...snapshot, shop };
}
export type Warehouse = Awaited<ReturnType<typeof warehouse>>;
export type StockFilter = "all" | "empty" | "low" | "unknown" | "attention";
export function matchRegister(items: RegisterItem[], raw: string) {
  const key = raw.trim().toLowerCase();
  if (!key) return null;
  const serial = gtinKey(key);
  const matches = items.filter(
    (item) =>
      item.code.toLowerCase() === key ||
      (!!serial && item.barcodes.some((code) => gtinKey(code) === serial)),
  );
  return matches.length === 1 ? matches[0] : null;
}
export type RegisterFilter = { q: string; stock: StockFilter; exact?: string };
export function registerRows(items: RegisterItem[], filter: RegisterFilter) {
  if (filter.exact !== undefined) {
    const row = matchRegister(items, filter.q);
    return row && filter.stock === "all" && row.sku === filter.exact ? [row] : [];
  }
  const key = filter.q.trim().toLowerCase(),
    serial = gtinKey(key);
  return items.filter((item) => {
    const { stock } = item;
    if (filter.stock === "empty" && stock?.free !== 0) return false;
    if (filter.stock === "low" && (!stock || !stock.free || stock.free > 5)) return false;
    if (filter.stock === "unknown" && stock) return false;
    if (filter.stock === "attention" && !(item.codeIssue || !item.product || stock?.shortage))
      return false;
    if (!key) return true;
    return (
      [item.title, item.brand, item.code].some((label) => label?.toLowerCase().includes(key)) ||
      (!!serial && item.barcodes.some((code) => gtinKey(code) === serial)) ||
      !!stock?.bins.some((b) =>
        [b.name, b.warehouse, b.location].some((label) => label?.toLowerCase().includes(key)),
      )
    );
  });
}
