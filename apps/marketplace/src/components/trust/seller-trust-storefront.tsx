import { Link } from "@tanstack/react-router";
import { Package, Play, RotateCcw, Star, Truck, Users } from "lucide-react";
import type { ReactNode } from "react";
import { ProductThumbnail } from "@/components/catalogue-photo";
import { formatEur } from "@/lib/format";
import type { ProductReel } from "@/lib/reels/domain";
import { useReelOffers } from "@/components/reels/use-reel-offers";
import type { ProvenMetric, SellerTrustSummary } from "@/lib/trust/storefront";

export interface StorefrontProduct {
  id: string;
  title: string;
  price_cents: number;
  seller_id: string;
  is_active: boolean;
  is_draft: boolean;
  stock: number;
  image_url: string | null;
}

function MetricCard({
  icon,
  title,
  metric,
  provenText,
}: {
  icon: ReactNode;
  title: string;
  metric: ProvenMetric<unknown>;
  provenText: string;
}) {
  return (
    <article className="min-w-0 rounded-2xl border border-border bg-card p-3 sm:p-4">
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        {icon}
        <span>{title}</span>
      </div>
      {metric.status === "proven" ? (
        <>
          <p className="mt-2 text-lg font-bold leading-tight">{provenText}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Gebaseerd op {metric.sampleSize} geverifieerde waarnemingen
          </p>
        </>
      ) : (
        <>
          <p className="mt-2 text-lg font-bold leading-tight">Nog niet bevestigd</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Nog onvoldoende gecontroleerde gegevens.
          </p>
        </>
      )}
    </article>
  );
}

export function SellerTrustMetrics({ summary }: { summary: SellerTrustSummary }) {
  if (Object.values(summary).every((metric) => metric.status === "unproven"))
    return (
      <section aria-label="Verkopersvertrouwen" className="rounded-2xl border bg-card p-4">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <Star size={17} aria-hidden />
          Verkopersgegevens
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          We hebben nog onvoldoende gegevens om beoordelingen, verzendsnelheid, retouren of volgers
          te bevestigen.
        </p>
      </section>
    );
  return (
    <section aria-label="Verkopersvertrouwen" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <MetricCard
        icon={<Star aria-hidden className="h-4 w-4" />}
        title="Beoordeling"
        metric={summary.rating}
        provenText={
          summary.rating.status === "proven"
            ? `${summary.rating.value.average.toFixed(1)} / 5 · ${summary.rating.value.reviewCount} reviews`
            : ""
        }
      />
      <MetricCard
        icon={<Truck aria-hidden className="h-4 w-4" />}
        title="Verzendsnelheid"
        metric={summary.shipping}
        provenText={
          summary.shipping.status === "proven"
            ? `Mediaan ${summary.shipping.value.medianDays} dagen`
            : ""
        }
      />
      <MetricCard
        icon={<RotateCcw aria-hidden className="h-4 w-4" />}
        title="Retourpercentage"
        metric={summary.returns}
        provenText={
          summary.returns.status === "proven"
            ? `${summary.returns.value.returnRatePercent.toFixed(1)}%`
            : ""
        }
      />
      <MetricCard
        icon={<Users aria-hidden className="h-4 w-4" />}
        title="Volgers"
        metric={summary.followers}
        provenText={
          summary.followers.status === "proven" ? String(summary.followers.value.count) : ""
        }
      />
    </section>
  );
}

export function SellerProducts({ products }: { products: StorefrontProduct[] }) {
  return (
    <section aria-labelledby="seller-products" className="mt-8">
      <h2 id="seller-products" className="flex items-center gap-2 text-xl font-bold">
        <Package aria-hidden className="h-5 w-5" /> Producten
      </h2>
      {products.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-border p-4 text-muted-foreground">
          Deze verkoper heeft nog geen actieve producten.
        </p>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {products.map((product) => (
            <Link
              key={product.id}
              to="/product/$id"
              params={{ id: product.id }}
              className="min-w-0 rounded-2xl border border-border bg-card p-3 transition hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ProductThumbnail src={product.image_url} seller={product.seller_id} />
              <h3 className="mt-3 line-clamp-2 min-h-10 text-sm font-medium [overflow-wrap:anywhere]">
                {product.title}
              </h3>
              <p className="mt-2 text-lg font-bold">{formatEur(product.price_cents)}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {product.stock > 0 ? "Op voorraad" : "Tijdelijk uitverkocht"}
              </p>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

export function SellerReels({ reels: items }: { reels: ProductReel[] }) {
  const { visible: reels } = useReelOffers(items);
  return (
    <section aria-labelledby="seller-reels" className="mt-8">
      <h2 id="seller-reels" className="flex items-center gap-2 text-xl font-bold">
        <Play aria-hidden className="h-5 w-5" /> BORVAT Reels
      </h2>
      {reels.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-border p-4 text-muted-foreground">
          Nog geen gepubliceerde reels van deze verkoper.
        </p>
      ) : (
        <div className="mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2">
          {reels.map((reel) => (
            <Link
              key={reel.id}
              to="/product/$id"
              params={{ id: reel.productId }}
              search={{ offer: reel.offerId, reel: reel.id }}
              className="w-36 shrink-0 snap-start overflow-hidden rounded-2xl border border-border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-44"
            >
              <div className="relative aspect-[9/16] bg-muted">
                {reel.mediaUrl ? (
                  <video
                    src={reel.mediaUrl}
                    poster={reel.posterUrl ?? undefined}
                    className="h-full w-full object-cover"
                    muted
                    playsInline
                    preload="metadata"
                  />
                ) : reel.posterUrl ? (
                  <img
                    src={reel.posterUrl}
                    alt={reel.title}
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center">
                    <Play aria-hidden className="h-8 w-8 text-muted-foreground" />
                  </div>
                )}
              </div>
              <div className="p-3">
                <h3 className="line-clamp-2 min-h-10 text-sm font-medium">{reel.title}</h3>
                <p className="text-sm break-words">
                  <bdi>{reel.variantName}</bdi> · {reel.packQuantity}×
                </p>
                <p className="mt-1 text-sm font-bold">{formatEur(reel.priceCentsSnapshot)}</p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
