import { useStoreMarket } from "@/hooks/use-store-market";
import { browseLabels } from "@/lib/catalog/store-browse";
import { Link } from "@tanstack/react-router";
import { Star, Heart, Store } from "lucide-react";
import { ProductThumbnail } from "./catalogue-photo";
import { storeMoney } from "@/lib/catalog/store-market";
import { useWishlistItem } from "@/hooks/use-wishlist-item";
import { publicSellerName, verifiedProductRating } from "@/lib/catalog/public-product-claims";

export type ProductCardData = {
  id: string;
  title: string;
  price_cents: number;
  image_url: string | null;
  seller_id?: string | null;
  seller_name?: string | null;
  stock?: number;
  /** Only a verified-review aggregate may populate these fields. */
  verified_rating?: number | null;
  verified_review_count?: number | null;
};

export function ProductCard({ p }: { p: ProductCardData }) {
  const market = useStoreMarket(),
    ui = browseLabels[market.language];

  const sellerName = publicSellerName(p.seller_name);
  const rating = verifiedProductRating({
    average: p.verified_rating,
    verifiedReviewCount: p.verified_review_count,
  });
  const wishlist = useWishlistItem(p.id);

  return (
    <article className="relative flex h-full min-w-0 flex-col rounded-xl border border-border bg-card transition hover:shadow-md">
      <button
        type="button"
        onClick={wishlist.toggle}
        disabled={wishlist.waiting}
        className="absolute end-1.5 top-1.5 z-10 flex size-11 items-center justify-center rounded-full border border-border bg-card shadow-sm"
        aria-label={wishlist.label + " · " + p.title}
        aria-pressed={wishlist.saved}
      >
        <Heart
          aria-hidden
          className={`h-4 w-4 ${wishlist.saved ? "fill-destructive text-destructive" : "text-muted-foreground"}`}
        />
      </button>
      <Link
        to="/product/$id"
        params={{ id: p.id }}
        className="group flex h-full min-w-0 flex-col p-3"
      >
        <div className="mb-3">
          <ProductThumbnail seller={p.seller_id} src={p.image_url} />
        </div>
        <h3 className="text-sm line-clamp-2 [overflow-wrap:anywhere] min-h-[2.5rem] mb-1 font-medium">
          <bdi>{p.title}</bdi>
        </h3>
        <div className="mb-2 flex items-center gap-1 text-xs text-muted-foreground">
          <Store className="h-3 w-3 shrink-0" aria-hidden />
          <span className="line-clamp-2 [overflow-wrap:anywhere]">
            {sellerName ? (
              <>
                <span className="sr-only sm:not-sr-only">{ui.soldBy} </span>
                <bdi>{sellerName}</bdi>
              </>
            ) : (
              ui.anonymous
            )}
          </span>
        </div>
        {rating && (
          <div className="mb-2 flex items-center gap-1 text-xs text-muted-foreground">
            <Star className="h-3 w-3 fill-accent-yellow text-accent-yellow" aria-hidden />
            <span>{rating.average.toFixed(1)}</span>
            <span>
              ({rating.reviewCount} {ui.reviews})
            </span>
          </div>
        )}
        <div className="mt-auto flex flex-wrap items-end gap-x-2">
          <strong className="text-lg font-bold tabular-nums text-price">
            {storeMoney(p.price_cents, market)}
          </strong>
          {p.stock === 0 && (
            <span className="text-xs font-semibold text-muted-foreground">{ui.soldOut}</span>
          )}
        </div>
      </Link>
    </article>
  );
}
