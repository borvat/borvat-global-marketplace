import { hasContact } from "../../../../../packages/markets/private-contact.mjs";

export type PublicSellerProfile = {
  id: string;
  seller_shop_name: string | null;
};

export type ProductWithSeller = {
  seller_id?: string | null;
  seller_name?: string | null;
};

/**
 * A marketplace offer belongs to its seller/store, never to BORVAT itself.
 * Only the public shop name may be shown; a missing or platform name stays
 * unattributed instead of falling back to BORVAT or a person's full name.
 */
export function publicSellerName(value: string | null | undefined): string | null {
  if (typeof value !== "string" || value.length > 160 || /[\p{Cc}\p{Cf}]/u.test(value)) return null;
  const name = value.normalize("NFKC").trim().replace(/\s+/g, " ");
  if (
    name.length < 3 ||
    name.length > 80 ||
    !/^[\p{L}0-9 &.'’+-]+$/u.test(name) ||
    !/\p{L}/u.test(name) ||
    /borvat|www[.]|[.][a-z]{2,}/iu.test(name) ||
    hasContact(name)
  )
    return null;
  return name;
}

export function attachPublicSellerNames<T extends ProductWithSeller>(
  products: T[],
  profiles: PublicSellerProfile[],
): Array<T & { seller_name: string | null }> {
  const names = new Map<string, string | null>();
  for (const p of profiles)
    names.set(p.id, names.has(p.id) ? null : publicSellerName(p.seller_shop_name));
  return products.map((product) => ({
    ...product,
    seller_name: product.seller_id ? (names.get(product.seller_id) ?? null) : null,
  }));
}

export type VerifiedProductRating = {
  average: number;
  reviewCount: number;
};

/**
 * Legacy products.rating defaults to 4.5 and review_count is seed data, so
 * neither proves a review exists. A rating is public only when a verified
 * review aggregate supplies both the average and its verified count.
 */
export function verifiedProductRating(input: {
  average?: number | null;
  verifiedReviewCount?: number | null;
}): VerifiedProductRating | null {
  const { average, verifiedReviewCount } = input;
  if (
    typeof average !== "number" ||
    !Number.isFinite(average) ||
    average < 1 ||
    average > 5 ||
    typeof verifiedReviewCount !== "number" ||
    !Number.isInteger(verifiedReviewCount) ||
    verifiedReviewCount < 1
  ) {
    return null;
  }
  return { average, reviewCount: verifiedReviewCount };
}
