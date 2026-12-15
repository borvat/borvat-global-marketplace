import type { StudioStory } from "../../../lib/commercial/studio";
import type { SiteState } from "./use-site-tools";
import type { PublicFeedback } from "../../../../../../packages/markets/reviews.mjs";
import type { useShoppingLists } from "./use-shopping-lists";
import type { useBuyerAnswers } from "./use-buyer-answers";
import type { useShopPreferences } from "./preferences";
import { createContext, useContext } from "react";
import {
  browserBuyerNavigation,
  type BuyerNavigation,
} from "../../../lib/commercial/buyer-navigation";
import type { buyerLocation, Catalog } from "../../../lib/commercial/buyer-discovery";
import type { CommercialDemoAdapter, DemoSnapshot } from "../../../lib/commercial/demo-adapter";

export const NavigationContext = createContext<BuyerNavigation>(browserBuyerNavigation);

export type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; catalog: Catalog };
export type ShopValue = {
  siteTools: SiteState;
  answers: ReturnType<typeof useBuyerAnswers>;
  shoppingLists: ReturnType<typeof useShoppingLists>;
  preferences: ReturnType<typeof useShopPreferences>;
  adapter: CommercialDemoAdapter;
  snapshot: DemoSnapshot;
  reviews: PublicFeedback;
  showCampaign: boolean;
  stories: StudioStory[];
  catalog: Catalog;
  load: LoadState;
  retry: () => void;
  route: ReturnType<typeof buyerLocation>;
  link: (path: string, changes?: Record<string, string | null>) => string;
  navigate: (href: string, replace?: boolean) => void;
};
export const ShopContext = createContext<ShopValue | null>(null);
export function useShop() {
  const value = useContext(ShopContext);
  if (!value) throw new Error("Shop context is missing.");
  return value;
}

export const cleanSearch = {
  q: null,
  pick: null,
  scene: null,
  view: null,
  interest: null,
  budget: null,
  until: null,
  category: null,
  price: null,
  min: null,
  max: null,
  sort: null,
  stock: null,
  merchant: null,
  page: null,
  testfout: null,
  layout: null,
};
export function productLink(
  link: ShopValue["link"],
  offer: { id: string; skuId: string; productId: string },
) {
  return link("/product/" + encodeURIComponent(offer.productId), {
    sku: offer.skuId,
    offer: offer.id,
  });
}
