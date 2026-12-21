import { readMarket } from "@/lib/catalog/store-market";
import { useStoreMarket } from "@/hooks/use-store-market";
import { wishlistLabels } from "@/lib/catalog/store-wishlist";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ProductCard, type ProductCardData } from "@/components/product-card";
import { useVerifiedBuyer, basketChange, announceBasketChange } from "@/hooks/use-verified-buyer";
import { setWishlist } from "@/lib/catalog/basket-actions";
import { Heart } from "lucide-react";
import { savedPage, savedSize as size } from "@/lib/catalog/buyer-lists";
import { withPublicSellerNames } from "@/lib/catalog/public-seller-names";

export const Route = createFileRoute("/_authenticated/wishlist")({
  head: ({ match }) => {
    const ui = wishlistLabels[readMarket(match.search).language];
    return {
      meta: [
        { title: ui.title },
        { name: "robots", content: "noindex,nofollow" },
        { name: "referrer", content: "no-referrer" },
      ],
    };
  },
  component: WishlistPage,
});

function WishlistPage() {
  const market = useStoreMarket(),
    ui = wishlistLabels[market.language];

  const buyer = useVerifiedBuyer();
  if (buyer.phase !== "ready")
    return <div role="status">{buyer.phase === "loading" ? ui.loading : ui.login}</div>;
  return <SavedItems key={buyer.id} userId={buyer.id} />;
}
function SavedItems({ userId }: { userId: string }) {
  const market = useStoreMarket(),
    ui = wishlistLabels[market.language];

  const [page, go] = useState(0);
  const [total, count] = useState(0);
  const [missing, hide] = useState<string[]>([]);
  const [busy, working] = useState(false);
  const [problem, warn] = useState(false);
  const [items, setItems] = useState<ProductCardData[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    function update() {
      setRefresh((value) => value + 1);
    }
    window.addEventListener(basketChange, update);
    return () => window.removeEventListener(basketChange, update);
  }, []);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailure(false);
    (async () => {
      const { items: mapped, unavailable, total: amount } = await savedPage(supabase, userId, page);
      if (cancelled) return;
      if (page > 0 && !mapped.length && !unavailable.length) {
        go((value) => Math.max(0, value - 1));
        return;
      }
      const named = await withPublicSellerNames(supabase, mapped);
      if (!cancelled) {
        setItems(named);
        hide(unavailable);
        count(amount);
      }
    })()
      .catch(() => {
        if (!cancelled) {
          setItems([]);
          setFailure(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refresh, page, userId]);

  async function removeUnavailable(id: string) {
    working(true);
    warn(false);
    try {
      await setWishlist(supabase, userId, id, false);
      announceBasketChange();
    } catch {
      warn(true);
    } finally {
      working(false);
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-3 py-4">
      <h1 className="text-2xl font-bold mb-1">{ui.saved}</h1>
      {!loading && !failure && (
        <p className="text-sm text-muted-foreground mb-4">
          {(total === 1 ? ui.one : ui.many).replace("{count}", String(total))}
        </p>
      )}

      {loading ? (
        <p role="status" className="text-muted-foreground">
          {ui.loading}
        </p>
      ) : failure ? (
        <div role="alert" className="bg-card border border-border rounded-xl p-6">
          <p>{ui.error}</p>
          <button
            type="button"
            className="mt-3 font-medium text-brand underline"
            onClick={() => setRefresh((r) => r + 1)}
          >
            {ui.retry}
          </button>
        </div>
      ) : total === 0 ? (
        <div className="bg-card border border-border rounded-xl p-8 text-center">
          <Heart className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground mb-4">{ui.empty}</p>
          <Link to="/" className="text-brand hover:underline font-medium">
            {ui.discover}
          </Link>
        </div>
      ) : (
        <>
          {problem && <p role="alert">{ui.failed}</p>}
          {missing.map((id, i) => (
            <div
              className="mb-3 flex flex-wrap justify-between gap-3 rounded-xl border p-4"
              key={id}
            >
              <span>
                {ui.unavailable} {i + 1}
              </span>
              <button
                type="button"
                className="font-bold underline"
                disabled={busy}
                onClick={() => removeUnavailable(id)}
              >
                {ui.remove}
                <span className="sr-only"> · {i + 1}</span>
              </button>
            </div>
          ))}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {items.map((p) => (
              <ProductCard key={p.id} p={p} />
            ))}
          </div>
          {total > size && (
            <nav aria-label={ui.pages} className="mt-4 flex justify-center gap-6">
              <button
                className="font-bold disabled:opacity-50"
                type="button"
                disabled={page === 0}
                onClick={() => go(page - 1)}
              >
                {ui.prev}
              </button>
              <span>
                {page + 1} / {Math.ceil(total / size)}
              </span>
              <button
                className="font-bold disabled:opacity-50"
                type="button"
                disabled={(page + 1) * size >= total}
                onClick={() => go(page + 1)}
              >
                {ui.next}
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
