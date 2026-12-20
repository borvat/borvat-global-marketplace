import { readMarket } from "@/lib/catalog/store-market";
import { useStoreMarket } from "@/hooks/use-store-market";
import { videoLabels } from "@/lib/catalog/store-videos";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ReelCard } from "@/components/reels/reel-card";
import { useReelOffers } from "@/components/reels/use-reel-offers";
import type { ProductReel } from "@/lib/reels/domain";
import { listPublishedReels } from "@/lib/reels/repository";

export const Route = createFileRoute("/reels")({
  head: ({ match }) => {
    const ui = videoLabels[readMarket(match.search).language];
    return {
      meta: [
        { title: "BORVAT Reels" },
        {
          name: "description",
          content: ui.description,
        },
      ],
    };
  },
  component: ReelsPage,
});

function ReelsPage() {
  const market = useStoreMarket(),
    ui = videoLabels[market.language];

  const [reels, setReels] = useState<ProductReel[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const { visible, resolution } = useReelOffers(reels);

  useEffect(() => {
    let active = true;
    listPublishedReels()
      .then((r) => {
        if (active) setReels(r);
      })
      .catch(() => {
        if (active) setUnavailable(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-3 py-6">
      <header>
        <h1 className="text-3xl font-bold">BORVAT Reels</h1>
        <p className="text-muted-foreground">{ui.check}</p>
      </header>
      {loading || (reels.length > 0 && resolution.status === "loading") ? (
        <p role="status">{ui.loading}</p>
      ) : visible.length === 0 ? (
        <p className="rounded-xl border border-border p-8 text-center text-muted-foreground">
          {unavailable || resolution.status === "unavailable" ? ui.unavailable : ui.empty}
        </p>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {visible.map((reel) => (
            <ReelCard key={reel.id} reel={reel} inventory={resolution} />
          ))}
        </div>
      )}
    </div>
  );
}
