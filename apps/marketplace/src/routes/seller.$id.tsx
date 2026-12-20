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
import { whole } from "@/lib/catalog/evidence";
import { catalogueKey, visible } from "@/lib/catalog/browse";
import { Button } from "@/components/ui/button";
import { publicNames } from "@/lib/catalog/public-seller-names";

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
  if (!catalogueKey(id))
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-xl font-bold">Geen verkoperspagina gevonden</h1>
        <Link to="/" className="mt-4 inline-block min-h-11 text-brand underline">
          Naar de homepage
        </Link>
      </div>
    );
  return <Storefront key={id} id={id} />;
}

function Storefront({ id }: { id: string }) {
  const [shopName, setShopName] = useState<string | null>(null);
  const [page, show] = useState(0),
    [revision, retry] = useState(0);
  const [more, setMore] = useState(false);
  const perPage = 24;
  const [products, setProducts] = useState<StorefrontProduct[]>([]);
  const [reels, setReels] = useState<ProductReel[]>([]);
  const [state, setState] = useState<LoadState>("loading");

  useEffect(() => {
    let cancelled = false;
    setState("loading");
    void Promise.allSettled([
      publicNames(supabase, [id]),
      supabase
        .from("products")
        .select("id,title,price_cents,image_url,seller_id,stock,is_active,is_draft", {
          count: "exact",
        })
        .eq("seller_id", id)
        .eq("is_active", true)
        .eq("is_draft", false)
        .order("created_at", { ascending: false })
        .order("id")
        .range(page * perPage, (page + 1) * perPage - 1),
      listPublishedReelsForSeller(id),
    ]).then(([profile, productResult, reelResult]) => {
      if (cancelled) return;
      const display =
        profile.status === "fulfilled" ? profile.value.find((row) => row.id === id) : null;
      setShopName(display?.seller_shop_name || "Verkoper");
      const response = productResult.status === "fulfilled" ? productResult.value : null;
      const rows = response?.data,
        count = response?.count;
      const valid =
        !!rows &&
        whole(count) &&
        !response?.error &&
        rows.length === Math.min(perPage, Math.max(0, count - page * perPage)) &&
        new Set(rows.map((p) => p.id)).size === rows.length &&
        rows.every(
          (p) =>
            p.seller_id === id &&
            p.is_active === true &&
            p.is_draft === false &&
            catalogueKey(p.id) &&
            !!visible(p.title, 500) &&
            whole(p.stock) &&
            whole(p.price_cents, 1),
        );
      setProducts(valid ? rows : []);
      setMore(valid && (page + 1) * perPage < count);
      setReels(reelResult.status === "fulfilled" ? reelResult.value : []);
      setState(valid ? "loaded" : "unavailable");
    });
    return () => {
      cancelled = true;
    };
  }, [id, page, revision]);

  // No public server aggregate exists yet for ratings, delivery speed,
  // returns or followers. Seed product ratings are not evidence.
  const trustSummary = buildSellerTrustSummary({});

  return (
    <div className="mx-auto max-w-6xl px-3 py-4 sm:px-6 sm:py-8">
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
          Producten zijn tijdelijk niet beschikbaar.{" "}
          <Button variant="link" onClick={() => retry((n) => n + 1)}>
            Opnieuw proberen
          </Button>
        </p>
      ) : (
        <>
          {page && !products.length ? (
            <p role="status">Geen artikelen meer op deze pagina.</p>
          ) : (
            <SellerProducts products={products} />
          )}
          {(page > 0 || more) && (
            <nav aria-label="Winkelpagina’s" className="my-4 flex flex-wrap items-center gap-3">
              <Button disabled={!page} variant="outline" onClick={() => show((n) => n - 1)}>
                Vorige
              </Button>
              <span>Pagina {page + 1}</span>
              <Button disabled={!more} variant="outline" onClick={() => show((n) => n + 1)}>
                Volgende
              </Button>
            </nav>
          )}
          <SellerReels reels={reels} />
        </>
      )}

      <Link to="/" className="mt-8 inline-block text-sm text-brand hover:underline">
        ← Naar de homepage
      </Link>
    </div>
  );
}
