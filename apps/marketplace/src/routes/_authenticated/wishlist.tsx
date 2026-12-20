import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ProductCard, type ProductCardData } from "@/components/product-card";
import { useVerifiedBuyer, basketChange, announceBasketChange } from "@/hooks/use-verified-buyer";
import { setWishlist } from "@/lib/catalog/basket-actions";
import { Heart } from "lucide-react";
import { withPublicSellerNames } from "@/lib/catalog/public-seller-names";

export const Route = createFileRoute("/_authenticated/wishlist")({
  head: () => ({
    meta: [
      { title: "Mijn verlanglijstje — Borvat" },
      { name: "description", content: "Bekijk je opgeslagen producten op Borvat." },
      { property: "og:title", content: "Mijn verlanglijstje — Borvat" },
      { property: "og:description", content: "Je opgeslagen producten." },
    ],
  }),
  component: WishlistPage,
});

const size = 24;
function WishlistPage() {
  const buyer = useVerifiedBuyer();
  if (buyer.phase !== "ready")
    return (
      <div role="status">
        {buyer.phase === "loading" ? "Laden…" : "Log in om je verlanglijstje te bekijken."}
      </div>
    );
  return <SavedItems key={buyer.id} userId={buyer.id} />;
}
function SavedItems({ userId }: { userId: string }) {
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
      const {
        data,
        error,
        count: amount,
      } = await supabase
        .from("wishlist_items")
        .select(
          "product_id,products(id,title,price_cents,image_url,seller_id,is_active,is_draft)",
          { count: "exact" },
        )
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .order("product_id")
        .range(page * size, (page + 1) * size - 1);
      if (cancelled) return;
      if (error || !data || amount === null) throw Error("unavailable");
      if (page > 0 && !data.length) {
        go((value) => Math.max(0, value - 1));
        return;
      }
      const unavailable: string[] = [];
      const mapped = data.flatMap((item) => {
        const p = item.products;
        if (p?.id === item.product_id && p.is_active === true && p.is_draft === false) return [p];
        unavailable.push(item.product_id);
        return [];
      });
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
      <h1 className="text-2xl font-bold mb-1">Mijn verlanglijstje</h1>
      {!loading && !failure && (
        <p className="text-sm text-muted-foreground mb-4">
          {total} {total === 1 ? "product" : "producten"} opgeslagen
        </p>
      )}

      {loading ? (
        <p role="status" className="text-muted-foreground">
          Laden…
        </p>
      ) : failure ? (
        <div role="alert" className="bg-card border border-border rounded-xl p-6">
          <p>Je verlanglijstje kon niet worden geladen.</p>
          <button
            type="button"
            className="mt-3 font-medium text-brand underline"
            onClick={() => setRefresh((r) => r + 1)}
          >
            Opnieuw proberen
          </button>
        </div>
      ) : total === 0 ? (
        <div className="bg-card border border-border rounded-xl p-8 text-center">
          <Heart className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground mb-4">Je verlanglijstje is nog leeg.</p>
          <Link to="/" className="text-brand hover:underline font-medium">
            Ontdek producten
          </Link>
        </div>
      ) : (
        <>
          {problem && <p role="alert">Het artikel kon niet worden verwijderd.</p>}
          {missing.map((id, i) => (
            <div
              className="mb-3 flex flex-wrap justify-between gap-3 rounded-xl border p-4"
              key={id}
            >
              <span>Artikel niet meer beschikbaar · {i + 1}</span>
              <button
                type="button"
                className="font-bold underline"
                disabled={busy}
                onClick={() => removeUnavailable(id)}
              >
                Verwijder uit verlanglijstje
              </button>
            </div>
          ))}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {items.map((p) => (
              <ProductCard key={p.id} p={p} />
            ))}
          </div>
          {total > size && (
            <nav aria-label="Pagina’s" className="mt-4 flex justify-center gap-6">
              <button
                className="font-bold disabled:opacity-50"
                type="button"
                disabled={page === 0}
                onClick={() => go(page - 1)}
              >
                Vorige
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
                Volgende
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
