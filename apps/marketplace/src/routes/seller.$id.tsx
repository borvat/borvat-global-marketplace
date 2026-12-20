import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Store } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { TrustBadge } from "@/components/trust/trust-badge";
import {
  SellerProducts,
  SellerReels,
  SellerTrustMetrics,
  type StorefrontProduct,
} from "@/components/trust/seller-trust-storefront";
import { listPublishedReelsForSeller } from "@/lib/reels/repository";
import type { ProductReel } from "@/lib/reels/domain";
import { buildSellerTrustSummary } from "@/lib/trust/storefront";
import { publicSellerName } from "@/lib/catalog/public-product-claims";

export const Route = createFileRoute("/seller/$id")({
  head: () => ({
    meta: [
      { title: "Verkoperspagina — BORVAT" },
      { name: "description", content: "Bekijk producten en reels van deze verkoper op BORVAT." },
      { property: "og:title", content: "Verkoperspagina — BORVAT" },
      { property: "og:description", content: "Producten en reels van deze verkoper." },
    ],
  }),
  component: SellerPublic,
});

type LoadState = "loading" | "loaded" | "unavailable";

function SellerPublic() {
  const { id } = Route.useParams();
  return <Storefront key={id} id={id} />;
}

function Storefront({ id }: { id: string }) {
  const [shopName, setShopName] = useState<string | null>(null);
  const [products, setProducts] = useState<StorefrontProduct[]>([]);
  const [reels, setReels] = useState<ProductReel[]>([]);
  const [state, setState] = useState<LoadState>("loading");

  useEffect(() => {
    let cancelled = false;
    setState("loading");
    void Promise.allSettled([
      supabase.from("profiles").select("seller_shop_name").eq("id", id).maybeSingle(),
      supabase
        .from("products")
        .select("id,title,price_cents,original_price_cents,image_url")
        .eq("seller_id", id)
        .eq("is_active", true)
        .eq("is_draft", false)
        .order("created_at", { ascending: false })
        .limit(48),
      listPublishedReelsForSeller(id),
    ]).then(([profile, productResult, reelResult]) => {
      if (cancelled) return;
      if (profile.status === "fulfilled" && !profile.value.error) {
        setShopName(publicSellerName(profile.value.data?.seller_shop_name) || "Verkoper");
      } else {
        setShopName("Verkoper");
      }
      setProducts(
        productResult.status === "fulfilled" && !productResult.value.error
          ? (productResult.value.data ?? [])
          : [],
      );
      setReels(reelResult.status === "fulfilled" ? reelResult.value : []);
      setState(
        productResult.status === "rejected" ||
          (productResult.status === "fulfilled" && productResult.value.error)
          ? "unavailable"
          : "loaded",
      );
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  // No public server aggregate exists yet for ratings, delivery speed,
  // returns or followers. Seed product ratings are not evidence.
  const trustSummary = buildSellerTrustSummary({});

  return (
    <main className="mx-auto max-w-6xl px-3 py-4 sm:px-6 sm:py-8">
      <header className="rounded-3xl border border-border bg-card p-4 sm:p-6">
        <div className="flex items-start gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-muted sm:h-20 sm:w-20">
            <Store aria-hidden className="h-8 w-8 text-muted-foreground" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Verkoper op BORVAT
            </p>
            <h1 className="mt-1 break-words text-2xl font-bold sm:text-3xl">
              {shopName ?? "Verkoper laden…"}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Alleen gepubliceerde producten en reels worden hier getoond. Contact verloopt via
              BORVAT.
            </p>
          </div>
        </div>
        <div className="mt-4">
          <TrustBadge sellerId={id} />
        </div>
      </header>

      <div className="mt-4">
        <SellerTrustMetrics summary={trustSummary} />
      </div>

      {state === "loading" ? (
        <p className="mt-8 text-muted-foreground" role="status">
          Winkel laden…
        </p>
      ) : state === "unavailable" ? (
        <p className="mt-8 rounded-2xl border border-dashed border-border p-4 text-muted-foreground">
          Producten zijn tijdelijk niet beschikbaar. Probeer het later opnieuw.
        </p>
      ) : (
        <>
          <SellerProducts products={products} />
          <SellerReels reels={reels} />
        </>
      )}

      <Link to="/" className="mt-8 inline-block text-sm text-brand hover:underline">
        ← Naar de homepage
      </Link>
    </main>
  );
}
