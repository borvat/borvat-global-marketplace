import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ReelCard } from "@/components/reels/reel-card";
import type { ProductReel } from "@/lib/reels/domain";
import { listPublishedReels } from "@/lib/reels/repository";

export const Route = createFileRoute("/reels")({
  head: () => ({
    meta: [
      { title: "BORVAT Reels" },
      { name: "description", content: "اكتشف منتجات BORVAT بالفيديو واشتري من صفحة المنتج." },
    ],
  }),
  component: ReelsPage,
});

function ReelsPage() {
  const [reels, setReels] = useState<ProductReel[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listPublishedReels()
      .then(setReels)
      .catch(() => setReels([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-3 py-6">
      <header>
        <h1 className="text-3xl font-bold">BORVAT Reels</h1>
        <p className="text-muted-foreground">شوف المنتج، واضغط لتفتح صفحته وتشتري من BORVAT.</p>
      </header>
      {loading ? (
        <p>…</p>
      ) : reels.length === 0 ? (
        <p className="rounded-xl border border-border p-8 text-center text-muted-foreground">
          لا توجد ريلز منشورة بعد.
        </p>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {reels.map((reel) => (
            <ReelCard key={reel.id} reel={reel} />
          ))}
        </div>
      )}
    </main>
  );
}
