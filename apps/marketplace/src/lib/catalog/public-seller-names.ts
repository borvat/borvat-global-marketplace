import { supabase } from "@/integrations/supabase/client";
import {
  attachPublicSellerNames,
  type ProductWithSeller,
  type PublicSellerProfile,
} from "./public-product-claims";

/** Adds only the public shop name; never a seller's full name or BORVAT. */
export async function withPublicSellerNames<T extends ProductWithSeller>(products: T[]) {
  const sellerIds = [...new Set(products.map((product) => product.seller_id).filter(Boolean))];
  if (!sellerIds.length) return attachPublicSellerNames(products, []);

  const { data } = await supabase
    .from("profiles")
    .select("id,seller_shop_name")
    .in("id", sellerIds as string[]);
  return attachPublicSellerNames(products, (data ?? []) as PublicSellerProfile[]);
}
