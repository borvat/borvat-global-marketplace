import { buyerLocation } from "./buyer-discovery";
import { shoppingDesk, type ShoppingItem } from "./shopping-assistant";
import type { DemoSnapshot } from "./demo-adapter";

type PublicSource = Pick<DemoSnapshot, "offers" | "products" | "checkoutPolicy" | "productSheets">;
export type InitialOffer = Pick<
  ShoppingItem,
  | "offerId"
  | "skuId"
  | "productId"
  | "title"
  | "seller"
  | "variant"
  | "packQuantity"
  | "packCents"
  | "deliveryCents"
  | "deliveredCents"
> &
  Pick<ReturnType<typeof buyerLocation>, "country" | "language"> & { description: string };

// Only a complete, unambiguous product link may request a first-paint quote.
// Do not forward the browser's URL, cookies, query terms or account to the reader.
export async function firstOffer(
  href: string,
  reference: Pick<DemoSnapshot, "products" | "offers">,
  read: () => Promise<PublicSource>,
): Promise<InitialOffer | null> {
  try {
    if (!href.startsWith("/product/") || href.length > 512 || href.includes("#")) return null;
    const url = new URL(href, "http://127.0.0.1");
    const { country, language, productId, skuId, offerId, withDelivery } = buyerLocation(href);
    if (
      !productId ||
      !skuId ||
      !offerId ||
      !withDelivery ||
      url.searchParams.size !== 5 ||
      url.searchParams.get("country") !== country ||
      url.searchParams.get("lang") !== language ||
      !reference.offers.some(
        (o) =>
          o.id === offerId &&
          o.skuId === skuId &&
          o.productId === productId &&
          o.state === "published",
      )
    )
      return null;
    const source = await read();
    if (!source.productSheets) return null;
    const { selected } = shoppingDesk(reference, source, null).product({
      country,
      language,
      offerId,
    });
    if (!selected || selected.skuId !== skuId || selected.productId !== productId) return null;
    const {
      title,
      description,
      seller,
      variant,
      packQuantity,
      packCents,
      deliveryCents,
      deliveredCents,
    } = selected;
    return {
      country,
      language,
      productId,
      skuId,
      offerId,
      title,
      description,
      seller,
      variant,
      packQuantity,
      packCents,
      deliveryCents,
      deliveredCents,
    };
  } catch {
    // Do not substitute fixture inventory or a previous document on a failed read.
    return null;
  }
}
