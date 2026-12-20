import { vipUsage } from "../vip/plans";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { evidenceTime, filled, whole } from "../catalog/evidence";
import { fetchInventorySnapshots } from "../inventory/repository";
import {
  eligibleOffer,
  matchSelection,
  selectableOffers,
  type SelectedOffer,
} from "./availability";
import { approvedOfferFromTrustedRecord, type TrustedApprovedOfferRecord } from "./vip";
import { assertVipGenerationAllowed, type VipEntitlement } from "./domain";

type Db = SupabaseClient<Database>;
const REGISTRY =
  "seller_id,commerce_seller_id,product_id,offer_id,sku_id,variant_name,pack_quantity,title,description,image_url,price_cents,stock_quantity,offer_state,highlights,approved_claims,pre_purchase_answer,approved_at,approved_until";
const PAGE = 30;

export async function activeIdentities(db: Db, userId: string) {
  if (!filled(userId)) throw Error("seller_required");
  const { data, error } = await db
    .from("seller_commerce_identities")
    .select("seller_id,commerce_seller_id,active")
    .eq("seller_id", userId)
    .eq("active", true);
  if (error || !data) throw Error("seller_access_unavailable");
  return data
    .filter((r) => r.seller_id === userId && r.active === true && filled(r.commerce_seller_id))
    .map((r) => r.commerce_seller_id);
}

/** Use the same user-scoped client for the exact approval and its public stock.
 * The UI supplies the selection it displayed, never the trusted offer itself. */
export async function verifiedOffer(db: Db, userId: string, key: SelectedOffer) {
  if (
    !filled(userId) ||
    key?.sellerId !== userId ||
    !filled(key.commerceSellerId) ||
    !filled(key.offerId)
  )
    throw Error("seller_required");
  const [{ data, error }, identities, stock] = await Promise.all([
    db
      .from("reel_approved_offers")
      .select(REGISTRY)
      .eq("seller_id", userId)
      .eq("commerce_seller_id", key.commerceSellerId)
      .eq("offer_id", key.offerId)
      .maybeSingle(),
    activeIdentities(db, userId),
    fetchInventorySnapshots([key.offerId], db),
  ]);
  if (error || !data || !identities.includes(key.commerceSellerId))
    throw Error("approved_offer_record_missing");
  const offer = eligibleOffer(
    approvedOfferFromTrustedRecord(data as TrustedApprovedOfferRecord, userId),
    stock,
  );
  if (!offer || !matchSelection(key, offer)) throw Error("reel_offer_mismatch");
  return offer;
}

export async function readEntitlement(db: Db, userId: string): Promise<VipEntitlement | null> {
  if (!filled(userId)) return null;
  const { data, error } = await db
    .from("seller_reel_entitlements")
    .select(
      "seller_id,active,plan_code,tier,generations_used_this_month,monthly_generation_limit,current_period_start,current_period_end",
    )
    .eq("seller_id", userId)
    .maybeSingle();
  if (error || !data || data.seller_id !== userId || data.tier !== "vip" || data.active !== true)
    return null;
  const now = Date.now();
  if (
    !(evidenceTime(data.current_period_start) <= now) ||
    !(evidenceTime(data.current_period_end) > now) ||
    // A named plan must match its own cap. The pre-plan custom quota is
    // separate and also needs an explicit start, end and remaining units.
    (data.plan_code != null && !vipUsage(data, new Date(now)).active)
  )
    return null;
  const value: VipEntitlement = {
    sellerId: userId,
    tier: "vip",
    active: true,
    monthlyGenerationLimit: data.monthly_generation_limit,
    generationsUsedThisMonth: data.generations_used_this_month,
  };
  try {
    assertVipGenerationAllowed(value, 3);
    return value;
  } catch {
    return null;
  }
}
export async function clipPage(db: Db, userId: string, page: number) {
  if (!filled(userId) || !whole(page) || !Number.isSafeInteger((page + 1) * PAGE))
    throw Error("invalid_seller_page");
  const identities = await activeIdentities(db, userId);
  if (!identities.length) return { offers: [], vip: false, more: false, connected: false };
  const [{ data, error }, vip] = await Promise.all([
    db
      .from("reel_approved_offers")
      .select(REGISTRY)
      .eq("seller_id", userId)
      .eq("offer_state", "published")
      .in("commerce_seller_id", identities)
      .order("offer_id")
      .range(page * PAGE, (page + 1) * PAGE),
    readEntitlement(db, userId).catch(() => null),
  ]);
  if (error || !data) throw Error("approved_offers_unavailable");
  const rows = data.slice(0, PAGE) as TrustedApprovedOfferRecord[];
  const inventory = await fetchInventorySnapshots(
    rows.map((row) => row.offer_id),
    db,
  );
  if (inventory.status !== "loaded") throw Error("inventory_unavailable");
  return {
    offers: selectableOffers(rows, userId, identities, inventory),
    vip: !!vip,
    more: data.length > PAGE,
    connected: true,
  };
}
