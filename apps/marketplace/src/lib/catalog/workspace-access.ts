import { z } from "zod";
import { assertSellerAccount, type CatalogueClient } from "./seller-fields";
import { whole } from "./evidence";

export type Scope = { actor: string; company: string; store: string | null };
export type Grant = "inventory.read" | "catalog.read" | "channels.read" | "listings.read";
export function invalidReport(): never {
  throw Error("workspace_unavailable");
}
export const guid = z.uuid();
const label = z.string().trim().min(1).max(500);
const storeState = z.enum(["draft", "active", "suspended", "closed"]);
const directoryItem = z.object({
  company_id: guid,
  company_name: label,
  store_id: guid.nullable(),
  store_slug: label.nullable(),
  store_name: label.nullable(),
  store_status: storeState.nullable(),
});
export type DirectoryItem = z.infer<typeof directoryItem>;
export const workspaceKey = (w: DirectoryItem) => w.company_id + ":" + (w.store_id ?? "");
export const storeShape = z.object({
  id: guid,
  company_id: guid,
  slug: label,
  display_name: label,
  status: storeState,
  is_primary: z.boolean(),
  country_code: z.string().regex(/^[A-Z]{2}$/),
  default_locale: z.string().regex(/^[a-z]{2}(?:-[A-Z]{2})?$/),
  default_currency: z.string().regex(/^[A-Z]{3}$/),
  created_at: z.iso.datetime({ offset: true }),
  updated_at: z.iso.datetime({ offset: true }),
});
export type StoreRecord = z.infer<typeof storeShape>;

type Slice = { data: unknown; error: unknown; count: number | null };
export async function collect<T>(
  read: (from: number, to: number) => PromiseLike<Slice>,
  shape: z.ZodType<T>,
  identify: (value: T) => string,
) {
  const ids = new Set<string>(),
    all: T[] = [];
  let expected: number | undefined;
  do {
    const at = all.length;
    const { data, error, count } = await read(at, at + 249);
    if (
      error ||
      !Array.isArray(data) ||
      !whole(count) ||
      count > 100000 ||
      at + data.length > count ||
      (expected !== undefined && count !== expected) ||
      (!data.length && at < count) ||
      data.length > 250
    )
      invalidReport();
    expected = count;
    for (const raw of data) {
      const row = shape.safeParse(raw);
      if (!row.success) invalidReport();
      const id = identify(row.data);
      if (!id || ids.has(id)) invalidReport();
      ids.add(id);
      all.push(row.data);
    }
  } while (all.length < expected);
  return all;
}

export async function workspaces(db: CatalogueClient, actor: string) {
  await assertSellerAccount(db, actor);
  const visible = await collect(
    (a, b) =>
      db
        .rpc("seller_list_workspaces", undefined, { count: "exact", get: true })
        .order("company_id")
        .order("store_id")
        .range(a, b),
    directoryItem,
    workspaceKey,
  );
  const seen = new Set<string>(),
    companies = new Map<string, { name: string; empty: boolean }>();
  for (const row of visible) {
    const empty = row.store_id === null;
    const company = companies.get(row.company_id);
    if (
      (row.store_slug === null) !== empty ||
      (row.store_name === null) !== empty ||
      (row.store_status === null) !== empty ||
      (company && (company.name !== row.company_name || company.empty !== empty))
    )
      invalidReport();
    if (row.store_id) {
      if (seen.has(row.store_id)) invalidReport();
      seen.add(row.store_id);
    }
    companies.set(row.company_id, { name: row.company_name, empty });
  }
  await assertSellerAccount(db, actor);
  return visible;
}

export async function permission(db: CatalogueClient, scope: Scope, need: Grant) {
  const { data, error } = await db.rpc("company_member_has_permission", {
    _company_id: scope.company,
    _user_id: scope.actor,
    _permission: need,
  });
  if (error || typeof data !== "boolean") invalidReport();
  return data;
}

export async function membership(db: CatalogueClient, scope: Scope) {
  if (
    !guid.safeParse(scope.actor).success ||
    !guid.safeParse(scope.company).success ||
    (scope.store !== null && !guid.safeParse(scope.store).success)
  )
    invalidReport();
  await assertSellerAccount(db, scope.actor);
  const { data, error } = await db.rpc("is_company_member", {
    _company_id: scope.company,
    _user_id: scope.actor,
  });
  if (error || data !== true) invalidReport();
}

export async function readStore(db: CatalogueClient, scope: Scope) {
  await membership(db, scope);
  if (!scope.store) return null;
  const { data, error, count } = await db
    .from("merchant_stores")
    .select(
      "id,company_id,slug,display_name,status,is_primary,country_code,default_locale,default_currency,created_at,updated_at",
      { count: "exact" },
    )
    .eq("company_id", scope.company)
    .eq("id", scope.store)
    .limit(2);
  if (error || !data || data.length !== 1 || count !== 1) invalidReport();
  const store = storeShape.safeParse(data[0]);
  if (!store.success || store.data.id !== scope.store || store.data.company_id !== scope.company)
    invalidReport();
  await assertSellerAccount(db, scope.actor);
  return store.data;
}
export async function checkStore(db: CatalogueClient, scope: Scope, initial: StoreRecord | null) {
  const latest = await readStore(db, scope);
  if (JSON.stringify(latest) !== JSON.stringify(initial)) invalidReport();
  await assertSellerAccount(db, scope.actor);
}

export function sameStore(member: DirectoryItem, row: StoreRecord | null) {
  return (
    !!row &&
    row.id === member.store_id &&
    row.company_id === member.company_id &&
    row.slug === member.store_slug &&
    row.display_name === member.store_name &&
    row.status === member.store_status
  );
}
