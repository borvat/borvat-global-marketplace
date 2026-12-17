import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ProductCard, type ProductCardData } from "@/components/product-card";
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

function WishlistPage() {
  const [items, setItems] = useState<ProductCardData[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailure(false);
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (cancelled) return;
      if (!user) throw new Error("Geen aangemelde gebruiker");
      const { data, error } = await supabase
        .from("wishlist_items")
        .select("products(id,title,price_cents,image_url,seller_id)")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });
      if (cancelled) return;
      if (error) throw error;
      const mapped = (data ?? [])
        .map((d) => d.products)
        .filter((product): product is NonNullable<typeof product> => product !== null);
      setItems(await withPublicSellerNames(mapped));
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
  }, [refresh]);

  return (
    <div className="max-w-7xl mx-auto px-3 py-4">
      <h1 className="text-2xl font-bold mb-1">Mijn verlanglijstje</h1>
      {!loading && !failure && (
        <p className="text-sm text-muted-foreground mb-4">
          {items.length} {items.length === 1 ? "product" : "producten"} opgeslagen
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
      ) : items.length === 0 ? (
        <div className="bg-card border border-border rounded-xl p-8 text-center">
          <Heart className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground mb-4">Je verlanglijstje is nog leeg.</p>
          <Link to="/" className="text-brand hover:underline font-medium">
            Ontdek producten
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {items.map((p) => (
            <ProductCard key={p.id} p={p} />
          ))}
        </div>
      )}
    </div>
  );
}
