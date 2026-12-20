import { evidenceTime, filled, whole } from "../catalog/evidence";
import type { InventoryResolution } from "../inventory/domain";
import { stockForSelection, type InventorySelection } from "../inventory/public-stock";
import type { ApprovedOfferSnapshot, ProductReel, ReelVariant } from "./domain";
import { REELS_PRIVATE_BUCKET, buildProcessedObjectPath } from "./media";
import {
  approvedOfferFromTrustedRecord,
  type TrustedApprovedOfferRecord,
  VIP_VARIANTS,
} from "./vip";
import { hasContact } from "../../../../../packages/markets/private-contact.mjs";

export type SelectedOffer = InventorySelection & { sellerId: string };

export function selection(offer: ApprovedOfferSnapshot): SelectedOffer {
  return {
    sellerId: offer.sellerId,
    commerceSellerId: offer.commerceSellerId,
    offerId: offer.offerId,
    productId: offer.id,
    skuId: offer.skuId,
    variantName: offer.variantName,
    packQuantity: offer.packQuantity,
    priceCentsSnapshot: offer.priceCents,
  };
}
export function matchSelection(key: SelectedOffer, approved: ApprovedOfferSnapshot) {
  const actual = selection(approved);
  return (Object.keys(actual) as (keyof SelectedOffer)[]).every((k) => key[k] === actual[k]);
}
/** Authoritative availability is bounded by both the approved product and
 * the public stock after active reservations. Missing stock is inconclusive. */
export function eligibleOffer(approved: ApprovedOfferSnapshot, answer: InventoryResolution) {
  if (
    approved.offerState !== "published" ||
    approved.isActive !== true ||
    !whole(approved.stock, 1)
  )
    return null;
  const row = stockForSelection(selection(approved), answer);
  return row ? { ...approved, stock: Math.min(approved.stock, row.availableQuantity) } : null;
}
export function selectableOffers(
  rows: TrustedApprovedOfferRecord[],
  sellerId: string,
  identities: string[],
  resolution: InventoryResolution,
  now = new Date(),
): ApprovedOfferSnapshot[] {
  const ids = new Map<string, number>();
  const result: ApprovedOfferSnapshot[] = [];
  for (const raw of rows) {
    if (raw.seller_id !== sellerId || !identities.includes(raw.commerce_seller_id)) continue;
    ids.set(raw.offer_id, (ids.get(raw.offer_id) ?? 0) + 1);
    try {
      const offer = eligibleOffer(approvedOfferFromTrustedRecord(raw, sellerId, now), resolution);
      if (offer) result.push(offer);
    } catch {
      /* A missing or malformed approval excludes this offer. */
    }
  }
  return result.filter((offer) => ids.get(offer.offerId) === 1);
}
export function eligibleReel(reel: ProductReel, answer: InventoryResolution) {
  return (
    filled(reel.id) &&
    filled(reel.sellerId) &&
    reel.status === "published" &&
    reel.rightsConsent === true &&
    Array.isArray(reel.moderationReasons) &&
    reel.moderationReasons.length === 0 &&
    filled(reel.title) &&
    filled(reel.caption) &&
    !hasContact(reel.title) &&
    !hasContact(reel.caption) &&
    !!stockForSelection(reel, answer)
  );
}
export function selectionFromRecord(row: Record<string, unknown>): SelectedOffer | null {
  const {
    seller_id: sellerId,
    commerce_seller_id: commerceSellerId,
    product_id: productId,
    offer_id: offerId,
    sku_id: skuId,
    variant_name: variantName,
    pack_quantity: packQuantity,
    price_cents_snapshot: priceCentsSnapshot,
  } = row;
  if (
    !filled(sellerId) ||
    !filled(commerceSellerId) ||
    !filled(productId) ||
    !filled(offerId) ||
    !filled(skuId) ||
    !filled(variantName) ||
    !whole(packQuantity, 1) ||
    !whole(priceCentsSnapshot)
  )
    return null;
  return {
    sellerId,
    commerceSellerId,
    productId,
    offerId,
    skuId,
    variantName,
    packQuantity,
    priceCentsSnapshot,
  };
}

/** Only a reviewed output from this seller/reel/variant may be signed.
 * A poster failing its own check is omitted; no uploaded URL is reused. */
export function permittedFiles(
  row: Record<string, unknown>,
  answer: InventoryResolution,
  now = new Date(),
) {
  const key = selectionFromRecord(row);
  if (
    !key ||
    !filled(row.id) ||
    ![key.sellerId, row.id].every((x) => /^[A-Za-z0-9_-]+$/.test(x)) ||
    row.status !== "published" ||
    row.media_state !== "ready_for_review" ||
    row.media_bucket !== REELS_PRIVATE_BUCKET ||
    row.rights_consent !== true ||
    !Array.isArray(row.moderation_reasons) ||
    row.moderation_reasons.length !== 0 ||
    row.offer_state !== "published" ||
    row.current_price_cents !== key.priceCentsSnapshot ||
    !whole(row.stock_quantity, 1) ||
    !(evidenceTime(row.offer_state_checked_at) <= now.getTime()) ||
    !stockForSelection(key, answer)
  )
    return null;
  if (
    row.source === "seller_upload"
      ? row.variant !== null
      : row.source !== "vip_generated" || !VIP_VARIANTS.includes(row.variant as ReelVariant)
  )
    return null;
  const ref = {
    sellerId: key.sellerId,
    reelId: row.id,
    variant: row.variant as ReelVariant | null,
  };
  const video = buildProcessedObjectPath({ ...ref, kind: "video" });
  const poster = buildProcessedObjectPath({ ...ref, kind: "poster" });
  if (video !== row.media_object_path) return null;
  return { video, poster: row.poster_object_path === poster ? poster : null };
}
