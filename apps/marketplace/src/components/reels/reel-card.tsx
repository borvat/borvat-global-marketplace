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
import { shoppableReelState } from "@/lib/reels/shoppable";
import { TrustBadge } from "@/components/trust/trust-badge";
import { applyInventorySnapshots } from "@/lib/inventory/domain";
import { reserveInventory } from "@/lib/inventory/repository";
import { useInventorySnapshots } from "@/components/inventory/use-inventory";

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
  const [selectedOfferId, setSelectedOfferId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const inCart = selectedOfferId
    ? (snapshot.cart.find((line) => line.offerId === selectedOfferId)?.quantity ?? 0)
    : 0;
  const inventory = useInventorySnapshots([reel.offerId]);
  const shop = shoppableReelState({
    reel,
    offers: applyInventorySnapshots(snapshot.offers, inventory),
    selectedOfferId,
    quantityInCart: inCart,
  });
  const product = snapshot.products.find((item) => item.id === reel.productId);
  if (!shop.visible) return null;
  const { offers, selected } = shop;

  const track = (type: "product_click" | "add_to_cart") => {
    void recordReelEvent(
      buildTrackingEvent({
        reelId: reel.id,
        productId: reel.productId,
        offerId: reel.offerId,
        sellerId: reel.sellerId,
        type,
        sessionId: sessionId(),
      }),
    ).catch(() => undefined);
  };

  const addToCart = async () => {
    setMessage("");
    if (!selected || !shop.canAdd) {
      setMessage(
        shop.reason === "variant_required"
          ? "Kies eerst een variant."
          : shop.reason === "out_of_stock"
            ? "Uitverkocht."
            : shop.reason === "price_changed"
              ? "De prijs is gewijzigd. Bekijk het product opnieuw."
              : "Dit aanbod is niet meer beschikbaar.",
      );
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
      // MVP: only the reel's linked offer is purchasable here, matching the
      // attribution rule. Other options remain on the product page.
      assertOfferSellable(reel, offer, inCart);
      if (inventory.length > 0) {
        await reserveInventory({
          offerId: selected.id,
          quantity: 1,
          expectedPriceCents: selected.priceCents,
          idempotencyKey: `reel:${reel.id}:${sessionId()}:${inCart + 1}`,
        });
      }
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
        <section
          aria-label="Product"
          className="space-y-3 rounded-2xl bg-black/55 p-3 backdrop-blur"
        >
          <div className="flex items-center gap-3">
            {reel.posterUrl ? (
              <img src={reel.posterUrl} alt="" className="h-14 w-14 rounded-xl object-cover" />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-white/15 text-xs">
                BORVAT
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold">{product?.title ?? reel.title}</p>
              <p className="text-sm text-white/80">
                {selected
                  ? `€${(selected.priceCents / 100).toFixed(2)} · ${
                      shop.remainingStock > 0 ? `${shop.remainingStock} op voorraad` : "Uitverkocht"
                    } · ${selected.sellerName}`
                  : "Kies een variant voor prijs en voorraad"}
              </p>
              {inCart > 0 && <p className="text-xs text-white/70">{inCart} in je mandje</p>}
              <TrustBadge commerceSellerId={reel.commerceSellerId} compact />
            </div>
          </div>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Variant">
            {offers.map((offer) => (
              <button
                key={offer.id}
                type="button"
                role="radio"
                aria-checked={selected?.id === offer.id}
                disabled={offer.availabilityExample < 1}
                onClick={() => setSelectedOfferId(offer.id)}
                className={`rounded-full border px-3 py-2 text-sm disabled:opacity-40 ${
                  selected?.id === offer.id
                    ? "border-white bg-white font-bold text-black"
                    : "border-white/60 text-white"
                }`}
              >
                {offer.variant} · {offer.packQuantity}× · €{(offer.priceCents / 100).toFixed(2)}
                {offer.availabilityExample < 1 ? " · uitverkocht" : ""}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void addToCart()}
            disabled={!shop.canAdd}
            className="block w-full rounded-xl bg-white px-4 py-3 text-center font-bold text-black disabled:opacity-50"
          >
            {shop.reason === "variant_required"
              ? "Kies eerst een variant"
              : shop.reason === "out_of_stock"
                ? "Uitverkocht"
                : "In winkelmand"}
          </button>
          <Link
            to="/product/$id"
            params={{ id: reel.productId }}
            search={{ offer: reel.offerId } as never}
            onClick={() => track("product_click")}
            className="block rounded-xl border border-white/70 px-4 py-3 text-center font-bold text-white"
          >
            شوف المنتج على بورفات
          </Link>
        </section>
        {message && (
          <p role="status" className="text-sm">
            {message}
          </p>
        )}
      </div>
    </article>
  );
}
