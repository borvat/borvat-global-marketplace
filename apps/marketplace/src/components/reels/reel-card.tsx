import { Link } from "@tanstack/react-router";
import { buildTrackingEvent, type ProductReel } from "@/lib/reels/domain";
import { recordReelEvent } from "@/lib/reels/repository";

function sessionId(): string {
  const key = "borvat-reel-session";
  const existing = window.sessionStorage.getItem(key);
  if (existing) return existing;
  const created = crypto.randomUUID();
  window.sessionStorage.setItem(key, created);
  return created;
}

export function ReelCard({ reel }: { reel: ProductReel }) {
  const trackClick = () => {
    void recordReelEvent(
      buildTrackingEvent({
        reelId: reel.id,
        productId: reel.productId,
        sellerId: reel.sellerId,
        type: "product_click",
        sessionId: sessionId(),
      }),
    ).catch(() => undefined);
  };

  return (
    <article className="relative mx-auto aspect-[9/16] w-full max-w-md overflow-hidden rounded-2xl bg-black text-white">
      {reel.mediaUrl ? (
        <video
          className="h-full w-full object-cover"
          src={reel.mediaUrl}
          poster={reel.posterUrl ?? undefined}
          controls
          playsInline
          preload="metadata"
        />
      ) : (
        <div className="flex h-full items-center justify-center p-6 text-center">{reel.title}</div>
      )}
      <div className="absolute inset-x-0 bottom-0 space-y-3 bg-gradient-to-t from-black/85 to-transparent p-4 pt-16">
        <div>
          <h2 className="font-bold">{reel.title}</h2>
          <p className="text-sm text-white/85">{reel.caption}</p>
        </div>
        <Link
          to="/product/$id"
          params={{ id: reel.productId }}
          onClick={trackClick}
          className="block rounded-xl bg-white px-4 py-3 text-center font-bold text-black"
        >
          شوف المنتج على بورفات
        </Link>
      </div>
    </article>
  );
}
