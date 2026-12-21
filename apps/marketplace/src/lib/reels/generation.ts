import {
  assertCanLinkProduct,
  assertVipGenerationAllowed,
  type ApprovedOfferSnapshot,
  type ReelVariant,
  type VipEntitlement,
} from "./domain";
import { vipIdempotencyKey } from "./vip";

export type VipChoice = { language: "ar"; count: 3; rightsConsent: true };
export function assertVipChoice(choice: VipChoice, key: string, sellerId: string, offerId: string) {
  if (
    choice?.language !== "ar" ||
    choice.count !== 3 ||
    choice.rightsConsent !== true ||
    key !== vipIdempotencyKey(sellerId, offerId)
  ) {
    throw Error("reel_generation_choice_required");
  }
}

export interface GeneratedReelDraft {
  sellerId: string;
  commerceSellerId: string;
  productId: string;
  offerId: string;
  skuId: string;
  variantName: string;
  packQuantity: number;
  source: "vip_generated";
  variant: ReelVariant;
  status: "queued_generation";
  title: string;
  caption: string;
  script: string;
  posterUrl: string | null;
  priceCentsSnapshot: number;
  rightsConsent: true;
  generationInput: {
    approvedTitle: string;
    approvedHighlights: string[];
    approvedClaims: string[];
    closing: "شوف المنتج على بورفات";
  };
}

export function buildVipGenerationPlan(input: {
  actorSellerId: string;
  product: ApprovedOfferSnapshot;
  entitlement: VipEntitlement | null;
}): GeneratedReelDraft[] {
  assertCanLinkProduct(input.actorSellerId, input.product);
  if (input.entitlement && input.entitlement.sellerId !== input.actorSellerId)
    throw new Error("vip_entitlement_required");
  assertVipGenerationAllowed(input.entitlement, 3);
  if (
    input.product.isActive !== true ||
    input.product.offerState !== "published" ||
    !Number.isSafeInteger(input.product.stock) ||
    input.product.stock <= 0
  )
    throw new Error("product_not_sellable");
  if (!input.product.imageUrl) throw new Error("approved_product_media_missing");
  const posterUrl = input.product.imageUrl;

  const highlights = (input.product.highlights ?? []).filter(Boolean).slice(0, 3);
  const claims = (input.product.approvedClaims ?? []).filter(Boolean);
  const firstHighlight = highlights[0] ?? input.product.description ?? input.product.title;
  const questionAnswer =
    input.product.prePurchaseAnswer ??
    "راجع المقاس والمواصفات والسعر والتوصيل بصفحة المنتج قبل الطلب.";
  const closing = "شوف المنتج على بورفات" as const;

  const variants: Array<{ variant: ReelVariant; title: string; script: string }> = [
    {
      variant: "introduction",
      title: input.product.title,
      script: `${input.product.title}. ${firstHighlight}. ${closing}.`,
    },
    {
      variant: "real_use",
      title: `${input.product.title} — الاستخدام`,
      script: `شوف ${input.product.title} بالاستخدام الحقيقي، من البداية للنتيجة. ${closing}.`,
    },
    {
      variant: "pre_purchase_question",
      title: `${input.product.title} — قبل ما تشتري`,
      script: `قبل ما تشتري: ${questionAnswer} ${closing}.`,
    },
  ];

  return variants.map((variant) => ({
    sellerId: input.actorSellerId,
    commerceSellerId: input.product.commerceSellerId,
    productId: input.product.id,
    offerId: input.product.offerId,
    skuId: input.product.skuId,
    variantName: input.product.variantName,
    packQuantity: input.product.packQuantity,
    source: "vip_generated",
    variant: variant.variant,
    status: "queued_generation",
    title: variant.title,
    caption: variant.script,
    script: variant.script,
    posterUrl,
    priceCentsSnapshot: input.product.priceCents,
    rightsConsent: true,
    generationInput: {
      approvedTitle: input.product.title,
      approvedHighlights: highlights,
      approvedClaims: claims,
      closing,
    },
  }));
}
