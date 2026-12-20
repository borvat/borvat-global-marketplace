import type { PublicInventorySnapshot } from "../commercial/inventory-projection";
export {
  type PublicInventorySnapshot,
  type InventoryResolution,
  type InventoryOfferLike,
  applyInventorySnapshots,
} from "../commercial/inventory-projection";

export interface InventorySnapshot {
  sellerId: string;
  commerceSellerId: string;
  productId: string;
  offerId: string;
  skuId: string;
  variantName: string;
  packQuantity: number;
  priceCents: number;
  onHandQuantity: number;
  reservedQuantity: number;
  availableQuantity: number;
  lowStockThreshold: number;
  offerState: "published" | "draft" | "review";
  version: number;
  updatedAt: string;
}

export type PromotionPauseReason = "out_of_stock" | "price_changed" | "offer_unpublished";

export interface PromotionDecision {
  promoting: boolean;
  reason: PromotionPauseReason | null;
}

function assertNonNegativeInteger(value: number, field: string): void {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`inventory_invalid_${field}`);
}

export function availableQuantity(
  snapshot: Pick<InventorySnapshot, "onHandQuantity" | "reservedQuantity">,
): number {
  assertNonNegativeInteger(snapshot.onHandQuantity, "on_hand");
  assertNonNegativeInteger(snapshot.reservedQuantity, "reserved");
  return Math.max(0, snapshot.onHandQuantity - snapshot.reservedQuantity);
}

export function isLowStock(
  snapshot: Pick<
    InventorySnapshot,
    "onHandQuantity" | "reservedQuantity" | "lowStockThreshold" | "offerState"
  >,
): boolean {
  return (
    snapshot.offerState === "published" &&
    availableQuantity(snapshot) > 0 &&
    availableQuantity(snapshot) <= snapshot.lowStockThreshold
  );
}

/**
 * Reel promotion follows the server inventory snapshot, not reel copy.
 * A price change pauses promotion until the reel snapshot is refreshed;
 * restocking at the reel's price resumes it automatically.
 */
export function reelPromotionDecision(input: {
  reelPriceCentsSnapshot: number;
  snapshot: PublicInventorySnapshot | null | undefined;
}): PromotionDecision {
  const snapshot = input.snapshot;
  if (!snapshot || snapshot.offerState !== "published") {
    return { promoting: false, reason: "offer_unpublished" };
  }
  if (!Number.isSafeInteger(snapshot.availableQuantity) || snapshot.availableQuantity < 1)
    return { promoting: false, reason: "out_of_stock" };
  if (
    !Number.isSafeInteger(snapshot.priceCents) ||
    snapshot.priceCents < 0 ||
    snapshot.priceCents !== input.reelPriceCentsSnapshot
  ) {
    return { promoting: false, reason: "price_changed" };
  }
  return { promoting: true, reason: null };
}

/** Pure oversell guard mirrored by the atomic SQL reservation function. */
export function assertReservationAllowed(input: {
  snapshot: InventorySnapshot;
  quantity: number;
  expectedPriceCents?: number;
}): InventorySnapshot {
  if (!Number.isSafeInteger(input.quantity) || input.quantity < 1) {
    throw new Error("inventory_reservation_quantity_invalid");
  }
  if (input.snapshot.offerState !== "published") throw new Error("offer_unpublished");
  if (
    input.expectedPriceCents !== undefined &&
    input.expectedPriceCents !== input.snapshot.priceCents
  ) {
    throw new Error("price_changed");
  }
  if (input.quantity > availableQuantity(input.snapshot)) throw new Error("out_of_stock");
  return {
    ...input.snapshot,
    reservedQuantity: input.snapshot.reservedQuantity + input.quantity,
    availableQuantity: availableQuantity(input.snapshot) - input.quantity,
    version: input.snapshot.version + 1,
  };
}

export function releaseReservation(
  snapshot: InventorySnapshot,
  quantity: number,
): InventorySnapshot {
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > snapshot.reservedQuantity) {
    throw new Error("inventory_reservation_release_invalid");
  }
  const next = {
    ...snapshot,
    reservedQuantity: snapshot.reservedQuantity - quantity,
    version: snapshot.version + 1,
  };
  return { ...next, availableQuantity: availableQuantity(next) };
}

export function canSellerManageInventory(
  actorSellerId: string,
  snapshot: Pick<InventorySnapshot, "sellerId">,
): boolean {
  return actorSellerId.length > 0 && actorSellerId === snapshot.sellerId;
}

export interface InventoryReservationState {
  status: "active" | "committed" | "released" | "expired";
  quantity: number;
  expiresAt: string;
}

/**
 * Pure mirror of the SQL commit rule: an active-but-expired hold can never
 * commit. The order server must re-reserve instead of selling the unit.
 */
export function assertCommitAllowed(
  reservation: InventoryReservationState,
  now: Date = new Date(),
): void {
  if (reservation.status === "committed") return;
  if (reservation.status !== "active") throw new Error("inventory_reservation_not_active");
  if (Date.parse(reservation.expiresAt) <= now.getTime()) {
    throw new Error("inventory_reservation_expired");
  }
}
