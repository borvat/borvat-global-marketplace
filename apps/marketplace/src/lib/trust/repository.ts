import { supabase } from "@/integrations/supabase/client";
import { isBadgeDisplayable, type PublicTrustBadge, type TrustCriterion } from "./domain";

// Trust tables are added by a Draft migration that is not applied yet;
// generated types will include them after staging application + regeneration.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

function mapBadge(row: Record<string, unknown>): PublicTrustBadge {
  return {
    sellerId: String(row.seller_id),
    commerceSellerId: String(row.commerce_seller_id),
    active: Boolean(row.active),
    criteria: ((row.criteria as string[] | null) ?? []) as TrustCriterion[],
    expiresAt: (row.expires_at as string | null) ?? null,
  };
}

/** Public, fail-closed read: returns null unless the badge is displayable. */
export async function fetchTrustBadge(input: {
  commerceSellerId?: string;
  sellerId?: string;
}): Promise<PublicTrustBadge | null> {
  try {
    let query = db.from("seller_trust_badge_public").select("*").eq("active", true);
    if (input.commerceSellerId) query = query.eq("commerce_seller_id", input.commerceSellerId);
    if (input.sellerId) query = query.eq("seller_id", input.sellerId);
    const { data, error } = await query.maybeSingle();
    if (error || !data) return null;
    const badge = mapBadge(data as Record<string, unknown>);
    return isBadgeDisplayable(badge) ? badge : null;
  } catch {
    return null;
  }
}
