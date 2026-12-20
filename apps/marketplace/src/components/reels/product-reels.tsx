import { useStoreMarket } from "@/hooks/use-store-market";
import { videoLabels } from "@/lib/catalog/store-videos";
import { useEffect, useState } from "react";
import type { ProductReel } from "@/lib/reels/domain";
import { listPublishedReelsForProduct } from "@/lib/reels/repository";
import { ReelCard } from "./reel-card";
import { useReelOffers } from "./use-reel-offers";

export function ProductReels({ productId }: { productId: string }) {
  const market = useStoreMarket(),
    ui = videoLabels[market.language];

  const [reels, setReels] = useState<ProductReel[]>([]);

  useEffect(() => {
    let cancelled = false;
    listPublishedReelsForProduct(productId)
      .then((items) => {
        if (!cancelled) setReels(items);
      })
      .catch(() => {
        if (!cancelled) setReels([]);
      });
    return () => {
      cancelled = true;
    };
  }, [productId]);

  const { visible, resolution } = useReelOffers(reels.filter((r) => r.productId === productId));
  if (visible.length === 0) return null;
  return (
    <section className="mt-8 space-y-4" aria-label={ui.aria}>
      <h2 className="text-xl font-bold">Reels</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((reel) => (
          <ReelCard key={reel.id} reel={reel} inventory={resolution} />
        ))}
      </div>
    </section>
  );
}
