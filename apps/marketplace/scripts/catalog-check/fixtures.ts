/** Synthetic page assertions used solely by isolated tests. No real URL or approval. */
import {
  launchViews,
  listingTitle,
  type DiscoveryEvidence,
} from "../../src/lib/commercial/discovery-review";
import type { DemoSnapshot } from "../../src/lib/commercial/demo-adapter";
import { exactProductPath } from "../../src/lib/commercial/shopping-pairs";
import { productDetails } from "../../src/lib/commercial/demo-product-details";
import { catalogText } from "../../src/lib/commercial/catalog-locale";
import { onePack } from "../../src/lib/commercial/one-pack";
export const registry = {
  storeOrigin: "https://shop.example.test",
  imageOrigin: "https://assets.example.test",
};
const id = "demo-offer-25";

export function checked(
  data: DemoSnapshot,
  offerId = id,
  view: (typeof launchViews)[number] = launchViews[2],
): DiscoveryEvidence {
  const o = data.offers.find((o) => o.id === offerId)!;
  const product = data.products.find((p) => p.id === o.productId)!;
  const local = (copy: string) => catalogText(copy, view.language);
  const title = listingTitle(local(product.title), o, view.language);
  const img = registry.imageOrigin + "/test/" + o.skuId + ".jpg";
  return {
    offerId,
    publicSellerId: o.sellerId,
    publicSellerName: local(o.sellerName),
    storeCountry: "NL",
    productId: o.productId,
    skuId: o.skuId,
    packQuantity: o.packQuantity,
    packSource: o.packQuantity > 1 ? "manufacturer" : "single",
    ...(o.variant !== "Voorbeeldvariant" && {
      variant: { size: local(o.variant) },
      groupTitle: local(product.title),
    }),
    title,
    description: local(productDetails(o.productId).description),
    brand: "Lab",
    assignment: { status: "unassigned" },
    page: {
      market: view,
      url: registry.storeOrigin + exactProductPath(o, view.country, view.language),
      skuId: o.skuId,
      offerId,
      title,
      sellerName: local(o.sellerName),
      priceCents: o.priceCents,
      deliveryCents: onePack(o, view.country, null)!.shippingCents,
      available: true,
      noIndex: false,
      imageUrl: img,
    },
    image: { url: img, skuId: o.skuId, rights: "reviewed", variantAccurate: true },
    publicContentReviewed: true,
    sellerReviewed: true,
    safetyReviewed: true,
  };
}
