import type { SupabaseClient } from "@supabase/supabase-js";
import type { CatalogueClient } from "./seller-fields";
import {
  attachPublicSellerNames,
  publicSellerName,
  type ProductWithSeller,
  type PublicSellerProfile,
} from "./public-product-claims";

type Reader = Pick<CatalogueClient, "rpc">;

/** Optional public projection. The owner-only account row is never a
 * fallback. Only explicit choices for sellers with published listings can
 * appear, including when the viewer also happens to be the seller. */
export async function publicNames(db: Reader, requested: string[]): Promise<PublicSellerProfile[]> {
  const ids = [...new Set(requested)];
  if (
    !ids.length ||
    ids.length > 50 ||
    !ids.every((id) => typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id))
  )
    return [];
  try {
    const { data, error } = await (db as Pick<SupabaseClient, "rpc">).rpc(
      "public_seller_names_v1",
      { p_ids: ids },
      { get: true },
    );
    if (error || !Array.isArray(data) || data.length > ids.length) return [];
    const result: PublicSellerProfile[] = [];
    for (const entry of data) {
      if (!entry || !ids.includes(entry.id) || result.some((r) => r.id === entry.id)) return [];
      result.push({ id: entry.id, seller_shop_name: publicSellerName(entry.seller_shop_name) });
    }
    return result;
  } catch {
    return [];
  }
}

export async function withPublicSellerNames<T extends ProductWithSeller>(
  db: Reader,
  products: T[],
) {
  const ids = products.flatMap((p) => (p.seller_id ? [p.seller_id] : []));
  return attachPublicSellerNames(products, await publicNames(db, ids));
}
