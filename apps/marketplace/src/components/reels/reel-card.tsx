import { useStoreMarket } from "@/hooks/use-store-market";
import { videoLabels } from "@/lib/catalog/store-videos";
import { Link } from "@tanstack/react-router";
import { useContext, useState, useSyncExternalStore } from "react";
import { ApplicationContext } from "@/components/commercial/application-context";
import type { CommercialDemoAdapter } from "@/lib/commercial/demo-adapter";
import { assertOfferSellable, type ProductReel } from "@/lib/reels/domain";
import { eligibleReel } from "@/lib/reels/availability";
import type { InventoryResolution } from "@/lib/inventory/domain";
import { shoppableReelState } from "@/lib/reels/shoppable";
import { TrustBadge } from "@/components/trust/trust-badge";
import { storeMoney } from "@/lib/catalog/store-market";
import { formatEur } from "@/lib/format";

type Props = { reel: ProductReel; inventory?: InventoryResolution };
export function ReelCard({ reel, inventory }: Props) {
  const market = useStoreMarket(),
    ui = videoLabels[market.language];

  const demo = useContext(ApplicationContext);
  if (demo) return <IsolatedCard key={reel.id} reel={reel} adapter={demo} />;
  if (!inventory || !reel.mediaUrl || !eligibleReel(reel, inventory)) return null;
  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card">
      <video
        controls
        playsInline
        preload="none"
        aria-label={reel.title}
        src={reel.mediaUrl}
        poster={reel.posterUrl ?? undefined}
        className="aspect-[9/16] max-h-[60vh] w-full bg-black object-contain"
      />
      <div className="flex flex-1 flex-col items-start gap-3 p-4">
        <h2 className="break-words text-lg font-bold" dir="auto">
          {reel.title}
        </h2>
        <p className="break-words text-sm" dir="auto">
          {reel.caption}
        </p>
        <p className="font-semibold">
          <bdi>{reel.variantName}</bdi> · {reel.packQuantity}× ·{" "}
          {storeMoney(reel.priceCentsSnapshot, market)}
        </p>
        <TrustBadge commerceSellerId={reel.commerceSellerId} sellerId={reel.sellerId} compact />
        <Link
          to="/product/$id"
          params={{ id: reel.productId }}
          search={{ offer: reel.offerId, reel: reel.id }}
          className="mt-auto block w-full rounded-xl bg-brand px-4 py-3 text-center font-bold text-brand-foreground"
        >
          {ui.offer}
        </Link>
      </div>
    </article>
  );
}

/** The local adapter owns its entire catalogue. Never request media, badges,
 * tracking or availability from a remote service in a rehearsal. */
function IsolatedCard({ reel, adapter }: { reel: ProductReel; adapter: CommercialDemoAdapter }) {
  const snapshot = useSyncExternalStore(
    adapter.subscribe,
    adapter.getSnapshot,
    adapter.getServerSnapshot,
  );
  const [id, choose] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const count = (view: typeof snapshot) =>
    view.cart.find((line) => line.offerId === reel.offerId)?.quantity ?? 0;
  const read = (view: typeof snapshot) =>
    shoppableReelState({
      reel,
      offers: view.offers,
      selectedOfferId: id,
      quantityInCart: count(view),
    });
  const current = read(snapshot);
  if (!current.visible) return null;
  function add() {
    const view = adapter.getSnapshot();
    const next = read(view);
    if (!next.visible || !next.canAdd || !next.selected) {
      setNotice("Dit aanbod is gewijzigd. Controleer het opnieuw.");
      return;
    }
    const item = next.selected;
    try {
      assertOfferSellable(
        reel,
        {
          id: item.productId,
          sellerId: reel.sellerId,
          commerceSellerId: item.sellerId,
          offerId: item.id,
          skuId: item.skuId,
          variantName: item.variant,
          packQuantity: item.packQuantity,
          offerState: item.state,
          title: reel.title,
          priceCents: item.priceCents,
          stock: item.availabilityExample,
          isActive: item.state === "published",
        },
        count(view),
      );
      adapter.setQuantity(item.id, count(view) + 1);
      setNotice("Toegevoegd aan je testmandje.");
    } catch {
      setNotice("Controleer het aanbod opnieuw.");
    }
  }
  return (
    <article className="space-y-3 rounded-2xl border p-4">
      <h2 className="text-xl font-bold">{reel.title}</h2>
      <p>{reel.caption}</p>
      {current.offers.map((item) => (
        <button
          type="button"
          className="rounded-xl border p-3"
          key={item.id}
          aria-pressed={id === item.id}
          disabled={item.availabilityExample < 1}
          onClick={() => choose(item.id)}
        >
          {item.sellerName} · {item.variant} · {item.packQuantity}× · {formatEur(item.priceCents)}
        </button>
      ))}
      <button
        type="button"
        onClick={add}
        className="block rounded-xl bg-brand p-3 text-brand-foreground"
        disabled={!current.canAdd}
      >
        {current.reason === "variant_required"
          ? "Kies eerst een variant"
          : current.reason === "price_changed"
            ? "Prijs gewijzigd"
            : current.reason === "out_of_stock"
              ? "Uitverkocht"
              : "In winkelmand"}
      </button>
      <Link to="/product/$id" params={{ id: reel.productId }} search={{ offer: reel.offerId }}>
        Bekijk het product
      </Link>
      <p role="status">{notice}</p>
    </article>
  );
}
