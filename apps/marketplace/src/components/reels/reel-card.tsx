import { Link } from "@tanstack/react-router";
import { useState, useSyncExternalStore } from "react";
import { useIsolatedCommerceAdapter } from "@/components/commercial/use-isolated-commerce";
import {
  assertOfferSellable,
  buildTrackingEvent,
  type ApprovedOfferSnapshot,
  type ProductReel,
} from "@/lib/reels/domain";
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
  const adapter = useIsolatedCommerceAdapter();
  const snapshot = useSyncExternalStore(
    adapter.subscribe,
    adapter.getSnapshot,
    adapter.getServerSnapshot,
  );
  const offers = snapshot.offers.filter(
    (offer) => offer.productId === reel.productId && offer.state === "published",
  );
  const [selectedOfferId, setSelectedOfferId] = useState(reel.offerId);
  const [message, setMessage] = useState("");
  const selected = offers.find((offer) => offer.id === selectedOfferId) ?? offers[0];
  const inCart = selected
    ? (snapshot.cart.find((line) => line.offerId === selected.id)?.quantity ?? 0)
    : 0;

  const track = (type: "product_click" | "add_to_cart") => {
    void recordReelEvent(
      buildTrackingEvent({
        reelId: reel.id,
        productId: reel.productId,
        offerId: selected?.id ?? reel.offerId,
        sellerId: reel.sellerId,
        type,
        sessionId: sessionId(),
      }),
    ).catch(() => undefined);
  };

  const addToCart = () => {
    setMessage("");
    if (!selected) {
      setMessage("Dit aanbod is niet meer beschikbaar.");
      return;
    }
    try {
      const offer: ApprovedOfferSnapshot = {
        id: selected.productId,
        sellerId: reel.sellerId,
        commerceSellerId: selected.sellerId,
        offerId: selected.id,
        skuId: selected.skuId,
        variantName: selected.variant,
        packQuantity: selected.packQuantity,
        offerState: selected.state,
        title: reel.title,
        priceCents: selected.priceCents,
        stock: selected.availabilityExample,
        isActive: selected.state === "published",
      };
      // Bound offer must still match variant/price/stock at click time. A
      // different selected offer is validated against its own live price/stock
      // by the same cart adapter below.
      if (selected.id === reel.offerId) assertOfferSellable(reel, offer, inCart);
      else if (selected.availabilityExample <= inCart) throw new Error("out_of_stock");
      adapter.setQuantity(selected.id, inCart + 1);
      track("add_to_cart");
      setMessage("Toegevoegd aan je mandje.");
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Toevoegen is niet gelukt.");
    }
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
        {offers.length > 0 && (
          <label className="block space-y-1 text-sm">
            <span>Variant / aanbod</span>
            <select
              value={selected?.id ?? ""}
              onChange={(event) => setSelectedOfferId(event.target.value)}
              className="w-full rounded-lg bg-white px-3 py-2 text-black"
            >
              {offers.map((offer) => (
                <option key={offer.id} value={offer.id} disabled={offer.availabilityExample < 1}>
                  {offer.variant} · {offer.packQuantity}× · €{(offer.priceCents / 100).toFixed(2)}
                  {offer.availabilityExample < 1 ? " · uitverkocht" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          type="button"
          onClick={addToCart}
          disabled={!selected || selected.availabilityExample <= inCart}
          className="block w-full rounded-xl bg-white px-4 py-3 text-center font-bold text-black disabled:opacity-50"
        >
          In winkelmand
        </button>
        <Link
          to="/product/$id"
          params={{ id: reel.productId }}
          search={{ offer: selected?.id ?? reel.offerId } as never}
          onClick={() => track("product_click")}
          className="block rounded-xl border border-white/70 px-4 py-3 text-center font-bold text-white"
        >
          شوف المنتج على بورفات
        </Link>
        {message && (
          <p role="status" className="text-sm">
            {message}
          </p>
        )}
      </div>
    </article>
  );
}
