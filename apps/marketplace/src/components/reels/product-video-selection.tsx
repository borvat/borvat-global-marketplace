import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { linkedOffer, type ProductSearch, type ProductQuote } from "@/lib/catalog/buyer-cart";
import type { ProductReel } from "@/lib/reels/domain";
import { listPublishedReelsForProduct } from "@/lib/reels/repository";
import { useReelOffers } from "./use-reel-offers";

/** The generic product basket cannot represent offer, SKU or pack.
 * The buyer must explicitly leave this view to look at the base product. */
export function ProductVideoSelection({
  product,
  selection,
}: {
  product: ProductQuote;
  selection: ProductSearch;
}) {
  const { offer, reel, blocked } = selection;
  const [clips, setClips] = useState<ProductReel[] | null>(null);
  useEffect(() => {
    let active = true;
    if (!offer || blocked) return;
    void listPublishedReelsForProduct(product.id, { offer, reel })
      .then((list) => {
        if (active) setClips(list);
      })
      .catch(() => {
        if (active) setClips([]);
      });
    return () => {
      active = false;
    };
  }, [product.id, offer, reel, blocked]);
  const { visible, resolution } = useReelOffers(clips ?? []);
  const selected = linkedOffer(selection, product, visible);
  const loading =
    !blocked && offer && (!clips || (clips.length > 0 && resolution.status === "loading"));
  return (
    <section className="my-4 space-y-3 rounded-xl border p-4" data-testid="linked-product">
      <h2 className="font-bold">Gekozen in de video</h2>
      <div role="status">
        {loading ? (
          "Dit aanbod wordt gecontroleerd…"
        ) : selected ? (
          <>
            <p className="font-bold">
              <bdi>{selected.variantName}</bdi> · {selected.packQuantity}×
            </p>
            <p>
              Deze uitvoering kun je hier bekijken. Dit winkelmandje ondersteunt het gekozen aanbod
              nog niet.
            </p>
          </>
        ) : (
          <p>
            Dit aanbod is gewijzigd of niet meer te bevestigen. Er is niets aan je winkelmandje
            toegevoegd.
          </p>
        )}
      </div>
      <Link
        to="/product/$id"
        params={{ id: product.id }}
        search={{}}
        className="inline-block font-bold text-brand underline"
      >
        Bekijk het artikel zonder de videoselectie
      </Link>
    </section>
  );
}
