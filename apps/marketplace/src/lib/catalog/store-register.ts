import { z } from "zod";
import { gtinKey } from "../../../../../packages/markets/gtin.mjs";
import { assertSellerAccount, type CatalogueClient } from "./seller-fields";
import {
  checkStore,
  collect,
  guid,
  invalidReport,
  membership,
  permission,
  readStore,
  type Scope,
} from "./workspace-access";
import { state, warehouse, type RegisterItem } from "./warehouse-register";

const control = z.enum(["read_only_import", "shadow", "active", "paused"]);
const date = z.iso.datetime({ offset: true });
const count = z.int().nonnegative();
const account = z.object({
  id: guid,
  company_id: guid,
  provider: z.string().min(1),
  display_name: z.string().min(1),
  merchant_store_id: guid.nullable(),
  status: state,
  control_state: control,
  updated_at: date,
  created_at: date,
});
const entry = z
  .object({
    id: guid,
    company_id: guid,
    channel_account_id: guid,
    sku_id: guid.nullable(),
    offer_id: guid.nullable(),
    external_listing_id: z.string().nullable(),
    units_per_offer: z.int().positive(),
    status: state,
    control_state: control,
    channel_cap: count.nullable(),
    published_quantity: count,
    published_version: count,
    last_published_at: date.nullable(),
    updated_at: date,
    created_at: date,
  })
  .refine((l) => !!l.sku_id !== !!l.offer_id);
const offerShape = z
  .object({
    id: guid,
    company_id: guid,
    base_sku_id: guid.nullable(),
    product_id: guid.nullable(),
    quantity_per_offer: z.int().positive(),
    offer_type: z.enum(["simple", "pack", "bundle"]),
    status: state,
    updated_at: date,
  })
  .refine((o) =>
    o.offer_type === "bundle"
      ? o.base_sku_id === null && o.quantity_per_offer === 1
      : !!o.base_sku_id && (o.offer_type === "pack" || o.quantity_per_offer === 1),
  );
const publication = z.object({
  channel_listing_id: guid,
  publication_status: z.enum(["not_ready", "ready", "published", "paused", "withdrawn"]),
  status_changed_at: date,
  version: z.int().positive(),
});
export type ChannelRow = {
  row: z.infer<typeof entry>;
  offer: z.infer<typeof offerShape> | null;
  publication: z.infer<typeof publication> | null;
  p: RegisterItem | null;
};
const fields =
  "id,company_id,merchant_store_id,provider,display_name,status,control_state,created_at,updated_at";

async function loadAccount(db: CatalogueClient, scope: Scope, id?: string) {
  const accounts = await collect(
    (a, b) => {
      const q = db
        .from("channel_accounts")
        .select(fields, { count: "exact" })
        .eq("company_id", scope.company);
      if (id) q.eq("id", id);
      if (scope.store) q.eq("merchant_store_id", scope.store).eq("provider", "borvat_direct");
      return q.order("id").range(a, b);
    },
    account,
    (r) => r.id,
  );
  if (accounts.length > 1) invalidReport();
  const current = accounts[0] ?? null;
  if (
    current &&
    ((id && current.id !== id) ||
      current.company_id !== scope.company ||
      current.merchant_store_id !== scope.store ||
      (current.provider === "borvat_direct") !== !!scope.store)
  )
    invalidReport();
  return current;
}

// A short IN list keeps UUIDs out of very long request URLs. Counted pages
// also cover a gateway whose response limit is smaller than the batch.
async function batch<T>(
  ids: string[],
  read: (ids: string[]) => Promise<T[]>,
  id: (t: T) => string,
) {
  const index = new Map<string, T>();
  for (let i = 0; i < ids.length; i += 40) {
    const slice = ids.slice(i, i + 40);
    for (const row of await read(slice)) {
      const key = id(row);
      if (!slice.includes(key) || index.has(key)) invalidReport();
      index.set(key, row);
    }
  }
  return index;
}
async function resolveEntries(
  db: CatalogueClient,
  scope: Scope,
  accountId: string,
  pub: boolean,
  items: RegisterItem[],
  only?: string,
) {
  const rows = await collect(
    (a, b) => {
      const q = db
        .from("channel_listings")
        .select(
          "id,company_id,channel_account_id,sku_id,offer_id,external_listing_id,units_per_offer,status,control_state,channel_cap,published_quantity,published_version,last_published_at,created_at,updated_at",
          { count: "exact" },
        )
        .eq("company_id", scope.company)
        .eq("channel_account_id", accountId);
      if (only) q.eq("id", only);
      return q.order("created_at", { ascending: false }).order("id").range(a, b);
    },
    entry,
    (r) => r.id,
  );
  if (
    rows.some(
      (r) =>
        r.company_id !== scope.company ||
        r.channel_account_id !== accountId ||
        (only && only !== r.id),
    )
  )
    invalidReport();
  const offerIds = [...new Set(rows.flatMap((r) => (r.offer_id ? [r.offer_id] : [])))];
  const [offers, publications] = await Promise.all([
    batch(
      offerIds,
      (ids) =>
        collect(
          (a, b) =>
            db
              .from("catalog_offers")
              .select(
                "id,company_id,base_sku_id,product_id,quantity_per_offer,offer_type,status,updated_at",
                { count: "exact" },
              )
              .eq("company_id", scope.company)
              .in("id", ids)
              .order("id")
              .range(a, b),
          offerShape,
          (o) => o.id,
        ),
      (o) => o.id,
    ),
    batch(
      pub ? rows.map((r) => r.id) : [],
      (ids) =>
        collect(
          (a, b) =>
            db
              .from("borvat_direct_listing_publications")
              .select("channel_listing_id,publication_status,status_changed_at,version", {
                count: "exact",
              })
              .in("channel_listing_id", ids)
              .order("channel_listing_id")
              .range(a, b),
          publication,
          (r) => r.channel_listing_id,
        ),
      (r) => r.channel_listing_id,
    ),
  ]);
  const skus = new Map(items.map((item) => [item.sku, item]));
  return rows.map((row): ChannelRow => {
    const offer = row.offer_id ? (offers.get(row.offer_id) ?? null) : null;
    if (row.offer_id && (!offer || offer.company_id !== scope.company)) invalidReport();
    const sku = row.sku_id ?? offer?.base_sku_id;
    const p = sku ? (skus.get(sku) ?? null) : null;
    if (sku && !p) invalidReport();
    if (offer?.product_id && p && offer.product_id !== p.product) invalidReport();
    return { row, offer, p, publication: publications.get(row.id) ?? null };
  });
}
async function report(db: CatalogueClient, scope: Scope, only?: { account: string; id: string }) {
  const shop = await readStore(db, scope);
  const empty = {
    shop,
    scope,
    account: null,
    canReadPublication: false,
    items: [] as ChannelRow[],
  };
  if (!shop && !only) return { ...empty, state: "choose" as const };
  if (
    !(await permission(db, scope, "channels.read")) ||
    !(await permission(db, scope, "catalog.read"))
  )
    return { ...empty, state: "denied" as const };
  const account = await loadAccount(db, scope, only?.account);
  if (!account) {
    await checkStore(db, scope, shop);
    return { ...empty, state: "none" as const };
  }
  const canReadPublication = !!shop && (await permission(db, scope, "listings.read"));
  const skuList = await warehouse(db, scope, false);
  const items = await resolveEntries(
    db,
    scope,
    account.id,
    canReadPublication,
    skuList.items,
    only?.id,
  );
  // Fail closed after a store reassignment, role change or stale page.
  const current = await loadAccount(db, scope, only?.account);
  if (
    JSON.stringify(account) !== JSON.stringify(current) ||
    !(await permission(db, scope, "channels.read")) ||
    !(await permission(db, scope, "catalog.read")) ||
    (canReadPublication && !(await permission(db, scope, "listings.read")))
  )
    invalidReport();
  await checkStore(db, scope, shop);
  return { scope, state: "ready" as const, shop, account, items, canReadPublication };
}
export function channel(db: CatalogueClient, scope: Scope) {
  return report(db, scope);
}
export type ChannelReport = Awaited<ReturnType<typeof channel>>;

export async function listing(db: CatalogueClient, actor: string, id: string) {
  if (!guid.safeParse(id).success) invalidReport();
  await assertSellerAccount(db, actor);
  // Look up only the membership boundary before fetching any details.
  const initial = await db
    .from("channel_listings")
    .select("id,company_id,channel_account_id")
    .eq("id", id)
    .maybeSingle();
  const key = initial.data;
  if (initial.error || key?.id !== id || !guid.safeParse(key.channel_account_id).success)
    invalidReport();
  const start = { actor, company: key.company_id, store: null };
  await membership(db, start);
  if (!(await permission(db, start, "channels.read"))) invalidReport();
  const link = await db
    .from("channel_accounts")
    .select("id,company_id,merchant_store_id")
    .eq("id", key.channel_account_id)
    .eq("company_id", key.company_id)
    .maybeSingle();
  if (
    link.error ||
    link.data?.id !== key.channel_account_id ||
    link.data.company_id !== key.company_id
  )
    invalidReport();
  const result = await report(
    db,
    { ...start, store: link.data.merchant_store_id },
    { id, account: key.channel_account_id },
  );
  if (result.state !== "ready" || result.items.length !== 1) invalidReport();
  return { ...result, item: result.items[0] };
}

// Do not infer publication from product activation, a different store,
// a multi-unit listing, a commercial offer or a listing's recorded quantity.
export function publicationFor(report: ChannelReport, sku: string) {
  const only = report.items.filter((i) => i.row.sku_id === sku && i.row.units_per_offer === 1);
  return only.length === 1 ? (only[0].publication?.publication_status ?? null) : null;
}
export function listingRows(report: ChannelReport, query: string, status: string) {
  const key = query.trim().toLowerCase(),
    serial = gtinKey(key);
  return report.items.filter(
    ({ row, p }) =>
      (status === "all" || row.status === status) &&
      (!key ||
        [row.external_listing_id, p?.title, p?.code].some((s) => s?.toLowerCase().includes(key)) ||
        (!!serial && p?.barcodes.some((code) => gtinKey(code) === serial))),
  );
}
