import { useEffect, useState } from "react";
import type { ProductReel } from "@/lib/reels/domain";
import { listRankedPublishedReelsForProduct } from "@/lib/reels/repository";
import { ReelCard } from "./reel-card";

export function ProductReels({ productId }: { productId: string }) {
  const [reels, setReels] = useState<ProductReel[]>([]);

  useEffect(() => {
    let cancelled = false;
    listRankedPublishedReelsForProduct(productId)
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

  if (reels.length === 0) return null;
  return (
    <section className="mt-8 space-y-4" aria-label="Product reels">
      <h2 className="text-xl font-bold">Reels</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {reels.map((reel) => (
          <ReelCard key={reel.id} reel={reel} />
        ))}
      </div>
    </section>
  );
}
