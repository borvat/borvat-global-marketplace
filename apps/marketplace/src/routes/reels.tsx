import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ReelCard } from "@/components/reels/reel-card";
import { useReelOffers } from "@/components/reels/use-reel-offers";
import type { ProductReel } from "@/lib/reels/domain";
import { listPublishedReels } from "@/lib/reels/repository";

export const Route = createFileRoute("/reels")({
  head: () => ({
    meta: [
      { title: "BORVAT Reels" },
      {
        name: "description",
        content: "Ontdek producten op video en bekijk het bijbehorende aanbod op BORVAT.",
      },
    ],
  }),
  component: ReelsPage,
});

function ReelsPage() {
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
    <main className="mx-auto max-w-6xl space-y-6 px-3 py-6">
      <header>
        <h1 className="text-3xl font-bold">BORVAT Reels</h1>
        <p className="text-muted-foreground">
          Bekijk het product in beeld. Controleer de uitvoering, verpakking en verkoper voor je
          bestelt.
        </p>
      </header>
      {loading || (reels.length > 0 && resolution.status === "loading") ? (
        <p role="status">Aanbiedingen controleren…</p>
      ) : visible.length === 0 ? (
        <p className="rounded-xl border border-border p-8 text-center text-muted-foreground">
          {unavailable || resolution.status === "unavailable"
            ? "De video's zijn tijdelijk niet beschikbaar."
            : "Er zijn momenteel geen video's met een bevestigd aanbod."}
        </p>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {visible.map((reel) => (
            <ReelCard key={reel.id} reel={reel} inventory={resolution} />
          ))}
        </div>
      )}
    </main>
  );
}
