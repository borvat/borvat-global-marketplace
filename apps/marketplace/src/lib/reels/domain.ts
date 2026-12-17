export type ReelStatus = "draft" | "queued_generation" | "pending_review" | "published" | "paused" | "rejected";
export type ReelSource = "seller_upload" | "vip_generated";
export type ReelVariant = "introduction" | "real_use" | "pre_purchase_question";
export type ReelChannel = "facebook" | "instagram" | "youtube" | "tiktok";
export type ReelEventType = "view" | "complete" | "product_click" | "add_to_cart" | "purchase" | "return";

export interface ApprovedProductSnapshot {
  id: string;
  sellerId: string;
  title: string;
  description?: string | null;
  priceCents: number;
  stock: number;
  isActive: boolean;
  imageUrl?: string | null;
  highlights?: string[];
  approvedClaims?: string[];
  prePurchaseAnswer?: string | null;
}

export interface ProductReel {
  id: string;
  sellerId: string;
  productId: string;
  source: ReelSource;
  variant: ReelVariant | null;
  status: ReelStatus;
  title: string;
  caption: string;
  mediaUrl: string | null;
  posterUrl: string | null;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  priceCentsSnapshot: number;
  rightsConsent: boolean;
  moderationReasons: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ReelMetrics {
  views: number;
  completes: number;
  productClicks: number;
  addToCarts: number;
  purchases: number;
  returns: number;
}

export function canManageReel(actorSellerId: string, reel: Pick<ProductReel, "sellerId">): boolean {
  return actorSellerId.length > 0 && actorSellerId === reel.sellerId;
}

export function assertCanLinkProduct(actorSellerId: string, product: Pick<ApprovedProductSnapshot, "sellerId">): void {
  if (!canManageReel(actorSellerId, { sellerId: product.sellerId })) {
    throw new Error("seller_cannot_link_another_sellers_product");
  }
}

const externalContactPattern = /(whatsapp|telegram|signal|instagram\.com|facebook\.com|tiktok\.com|https?:\/\/|www\.|\+?\d[\d\s()-]{7,}\d|[\w.+-]+@[\w-]+\.[\w.-]+)/i;

export interface ModerationInput {
  title: string;
  caption: string;
  mediaUrl: string | null;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  rightsConsent: boolean;
  claimedBenefits?: string[];
}

export function moderateReel(input: ModerationInput, product: ApprovedProductSnapshot): string[] {
  const reasons: string[] = [];
  if (!product.isActive) reasons.push("product_inactive");
  if (product.stock <= 0) reasons.push("out_of_stock");
  if (!input.rightsConsent) reasons.push("rights_consent_missing");
  if (!input.mediaUrl) reasons.push("media_missing");
  if (!input.title.trim() || !input.caption.trim()) reasons.push("copy_missing");
  if (externalContactPattern.test(`${input.title} ${input.caption}`)) reasons.push("external_contact_forbidden");
  if (input.durationSeconds !== null && (input.durationSeconds < 5 || input.durationSeconds > 60)) {
    reasons.push("duration_out_of_range");
  }
  if (input.width !== null && input.height !== null && input.height <= input.width) {
    reasons.push("media_not_vertical");
  }
  const approved = new Set((product.approvedClaims ?? []).map((claim) => claim.trim().toLowerCase()));
  for (const claim of input.claimedBenefits ?? []) {
    if (!approved.has(claim.trim().toLowerCase())) reasons.push(`unapproved_claim:${claim}`);
  }
  return [...new Set(reasons)];
}

export function visibilityDecision(
  reel: Pick<ProductReel, "status" | "priceCentsSnapshot">,
  product: Pick<ApprovedProductSnapshot, "priceCents" | "stock" | "isActive">,
): { visible: boolean; reason: string | null } {
  if (reel.status !== "published") return { visible: false, reason: "not_published" };
  if (!product.isActive) return { visible: false, reason: "product_inactive" };
  if (product.stock <= 0) return { visible: false, reason: "out_of_stock" };
  if (reel.priceCentsSnapshot !== product.priceCents) return { visible: false, reason: "price_changed" };
  return { visible: true, reason: null };
}

export function rankScore(metrics: ReelMetrics): number {
  const completionRate = metrics.views > 0 ? metrics.completes / metrics.views : 0;
  const clickRate = metrics.views > 0 ? metrics.productClicks / metrics.views : 0;
  return (
    metrics.purchases * 100 +
    metrics.addToCarts * 25 +
    metrics.productClicks * 5 +
    completionRate * 20 +
    clickRate * 30 -
    metrics.returns * 80
  );
}

export interface VipEntitlement {
  sellerId: string;
  tier: "standard" | "vip";
  monthlyGenerationLimit: number;
  generationsUsedThisMonth: number;
  active: boolean;
}

export function assertVipGenerationAllowed(entitlement: VipEntitlement | null, requestedVariants = 3): void {
  if (!entitlement?.active || entitlement.tier !== "vip") throw new Error("vip_entitlement_required");
  if (entitlement.generationsUsedThisMonth + requestedVariants > entitlement.monthlyGenerationLimit) {
    throw new Error("vip_monthly_limit_reached");
  }
}

export function buildTrackingEvent(input: {
  reelId: string;
  productId: string;
  sellerId: string;
  type: ReelEventType;
  channel?: ReelChannel | "borvat";
  sessionId: string;
  occurredAt?: string;
}) {
  const occurredAt = input.occurredAt ?? new Date().toISOString();
  return {
    ...input,
    channel: input.channel ?? "borvat",
    occurredAt,
    idempotencyKey: `${input.reelId}:${input.type}:${input.sessionId}:${occurredAt}`,
  };
}
