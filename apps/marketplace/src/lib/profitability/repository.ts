import { supabase } from "@/integrations/supabase/client";
import type { ProfitabilityLedgerEntry } from "./domain";

// Profitability tables are added by a Draft migration that is not applied
// yet; generated types will include them after staging + regeneration.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type ProfitabilityLoadResult =
  | { state: "ready"; entries: ProfitabilityLedgerEntry[] }
  | { state: "unavailable"; entries: [] };

function mapEntry(row: Record<string, unknown>): ProfitabilityLedgerEntry {
  return {
    id: String(row.id),
    sellerId: String(row.seller_id),
    commerceSellerId: String(row.commerce_seller_id),
    productId: String(row.product_id),
    offerId: row.offer_id ? String(row.offer_id) : null,
    reelId: row.reel_id ? String(row.reel_id) : null,
    orderId: row.order_id ? String(row.order_id) : null,
    entryType: row.entry_type as ProfitabilityLedgerEntry["entryType"],
    amountCents: Number(row.amount_cents),
    currency: String(row.currency),
    vatTreatment: row.vat_treatment as ProfitabilityLedgerEntry["vatTreatment"],
    confirmedZero: Boolean(row.confirmed_zero),
    source: String(row.source),
    externalRef: String(row.external_ref),
    occurredAt: String(row.occurred_at),
  };
}

/**
 * Own-ledger read only: RLS restricts rows to seller_id = auth.uid(), and
 * the explicit verified-user filter mirrors the buyer-account pattern.
 * Returns "unavailable" before the migration is applied so the dashboard
 * shows غير مثبت instead of inventing figures.
 */
export async function fetchOwnProfitabilityEntries(input: {
  fromIso: string;
  toIso: string;
}): Promise<ProfitabilityLoadResult> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  const userId = userData?.user?.id;
  if (userError || !userId) return { state: "unavailable", entries: [] };
  try {
    const { data, error } = await db
      .from("seller_profitability_ledger")
      .select("*")
      .eq("seller_id", userId)
      .gte("occurred_at", input.fromIso)
      .lt("occurred_at", input.toIso)
      .order("occurred_at", { ascending: false })
      .limit(5000);
    if (error || !data) return { state: "unavailable", entries: [] };
    return {
      state: "ready",
      entries: (data as Record<string, unknown>[]).map(mapEntry),
    };
  } catch {
    return { state: "unavailable", entries: [] };
  }
}
