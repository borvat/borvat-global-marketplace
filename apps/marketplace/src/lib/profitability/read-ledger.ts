import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { hasContact } from "../../../../../packages/markets/private-contact.mjs";
import { filled, evidenceTime, whole } from "../catalog/evidence";
import { assertEntry, type ProfitabilityLedgerEntry } from "./domain";

export type LedgerPeriod = { fromIso: string; toIso: string };
type Reader = Pick<SupabaseClient<Database>, "from">;
type LedgerRow = Omit<
  Database["public"]["Tables"]["seller_profitability_ledger"]["Row"],
  "created_at" | "recorded_by"
>;
const projection =
  "id,seller_id,commerce_seller_id,product_id,offer_id,reel_id,order_id,entry_type,amount_cents,currency,vat_treatment,confirmed_zero,source,external_ref,occurred_at";
function entry(row: LedgerRow): ProfitabilityLedgerEntry {
  const e = {
    id: row.id,
    sellerId: row.seller_id,
    commerceSellerId: row.commerce_seller_id,
    productId: row.product_id,
    offerId: row.offer_id,
    reelId: row.reel_id,
    orderId: row.order_id,
    entryType: row.entry_type as ProfitabilityLedgerEntry["entryType"],
    amountCents: row.amount_cents,
    currency: row.currency,
    vatTreatment: row.vat_treatment as ProfitabilityLedgerEntry["vatTreatment"],
    confirmedZero: row.confirmed_zero,
    source: row.source,
    externalRef: row.external_ref,
    occurredAt: row.occurred_at,
  };
  assertEntry(e);
  return e;
}

async function activeLinks(db: Reader, owner: string) {
  const links = await db
    .from("seller_commerce_identities")
    .select("seller_id,commerce_seller_id,active", { count: "exact" })
    .eq("seller_id", owner)
    .eq("active", true);
  if (
    links.error ||
    !links.data ||
    !links.data.length ||
    links.count !== links.data.length ||
    links.data.some(
      (r) =>
        r.seller_id !== owner ||
        !filled(r.commerce_seller_id) ||
        r.commerce_seller_id.length > 128 ||
        hasContact(r.commerce_seller_id) ||
        /[\p{Cc}\p{Cf}]/u.test(r.commerce_seller_id) ||
        r.active !== true,
    )
  )
    throw Error("ledger_identity_unavailable");
  const shops = new Set(links.data.map((r) => r.commerce_seller_id));

  if (shops.size !== links.data.length) throw Error("ledger_identity_ambiguous");
  return shops;
}

/** All reads use the caller's RLS client. Pin an upper recording time and
 * require a stable exact count across pages. A changing or partial feed has
 * no defensible total. Advance by the returned length, even below 500. */
export async function readLedger(db: Reader, owner: string, range: LedgerPeriod) {
  const from = evidenceTime(range.fromIso),
    to = evidenceTime(range.toIso);
  if (!filled(owner) || !(from < to)) throw Error("ledger_invalid_request");
  const cutoff = new Date().toISOString();
  const shops = await activeLinks(db, owner);
  const entries: ProfitabilityLedgerEntry[] = [];
  const ids = new Set<string>(),
    events = new Set<string>();
  let expected: number | null = null;
  while (expected === null || entries.length < expected) {
    const offset = entries.length;
    const { data, error, count } = await db
      .from("seller_profitability_ledger")
      .select(projection, { count: "exact" })
      .eq("seller_id", owner)
      .in("commerce_seller_id", [...shops])
      .gte("occurred_at", range.fromIso)
      .lt("occurred_at", range.toIso)
      .lte("created_at", cutoff)
      .order("occurred_at", { ascending: false })
      .order("id")
      .range(offset, offset + 499);
    if (
      error ||
      !data ||
      !whole(count) ||
      (expected !== null && expected !== count) ||
      offset + data.length > count ||
      (count > offset && !data.length)
    )
      throw Error("ledger_incomplete");
    expected = count;
    for (const row of data) {
      const e = entry(row);
      const stamp = evidenceTime(e.occurredAt);
      const key = JSON.stringify([e.sellerId, e.source, e.externalRef, e.entryType]);
      if (
        e.sellerId !== owner ||
        !shops.has(e.commerceSellerId) ||
        !filled(e.orderId) ||
        stamp < from ||
        stamp >= to ||
        ids.has(e.id) ||
        events.has(key)
      )
        throw Error("ledger_inconsistent");
      ids.add(e.id);
      events.add(key);
      entries.push(e);
    }
  }
  // A membership can change between pages without changing the count.
  const final = await activeLinks(db, owner);
  if (final.size !== shops.size || [...final].some((id) => !shops.has(id)))
    throw Error("ledger_identity_changed");
  return entries;
}

/** Only recorded revenues. Ledger lines do not establish units, sale dates,
 * cancellations, net profit or payment dates. Never group different shops,
 * currencies or VAT bases or forward order IDs to the assistant. */
export function salesReport(entries: ProfitabilityLedgerEntry[]) {
  const byGroup = new Map<
    string,
    {
      shop: string;
      currency: string;
      vat_treatment: string;
      orders: Set<string>;
      revenue_cents: number;
    }
  >();
  let owner: string | undefined;
  for (const e of entries) {
    assertEntry(e);
    owner ??= e.sellerId;
    if (e.sellerId !== owner) throw Error("ledger_owner_mismatch");
    if (e.entryType !== "revenue") continue;
    if (!filled(e.orderId) || (!e.amountCents && !e.confirmedZero))
      throw Error("ledger_incomplete");
    const key = JSON.stringify([e.commerceSellerId, e.currency, e.vatTreatment]);
    const group = byGroup.get(key) ?? {
      shop: e.commerceSellerId,
      currency: e.currency,
      vat_treatment: e.vatTreatment,
      orders: new Set<string>(),
      revenue_cents: 0,
    };
    group.orders.add(e.orderId);
    group.revenue_cents += e.amountCents;
    if (!whole(group.revenue_cents)) throw Error("ledger_total_out_of_range");
    byGroup.set(key, group);
  }
  return [...byGroup.keys()].sort().map((key) => {
    const { orders, ...detail } = byGroup.get(key)!;
    return { ...detail, revenue_orders: orders.size };
  });
}
