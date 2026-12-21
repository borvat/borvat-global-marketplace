import { supabase } from "@/integrations/supabase/client";
import {
  scopedBadge,
  validBadgeScope,
  type BadgeScope,
  type PublicTrustBadge,
  type TrustCriterion,
} from "./domain";

// Types are derived from the 12 Reels migrations (not drifted staging).
const db = supabase;

function mapBadge(row: Record<string, unknown>): PublicTrustBadge {
  return {
    sellerId: typeof row.seller_id === "string" ? row.seller_id : "",
    commerceSellerId: typeof row.commerce_seller_id === "string" ? row.commerce_seller_id : "",
    active: row.active === true,
    criteria: ((row.criteria as string[] | null) ?? []) as TrustCriterion[],
    expiresAt: (row.expires_at as string | null) ?? null,
  };
}

/** Public, fail-closed read: returns null unless the badge is displayable. */
export async function fetchTrustBadge(input: BadgeScope): Promise<PublicTrustBadge | null> {
  if (!validBadgeScope(input)) return null;
  try {
    let query = db
      .from("seller_trust_badge_public")
      .select("seller_id,commerce_seller_id,active,criteria,expires_at")
      .eq("active", true);
    if (input.commerceSellerId) query = query.eq("commerce_seller_id", input.commerceSellerId);
    if (input.sellerId) query = query.eq("seller_id", input.sellerId);
    const { data, error } = await query.maybeSingle();
    if (error || !data) return null;
    const badge = mapBadge(data as Record<string, unknown>);
    return scopedBadge(badge, input) ? badge : null;
  } catch {
    return null;
  }
}
