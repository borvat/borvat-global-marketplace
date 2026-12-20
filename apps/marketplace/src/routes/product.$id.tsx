import { useStoreMarket } from "@/hooks/use-store-market";
import { listingLabels } from "@/lib/catalog/store-listing";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Truck, Store, Heart, Share2, Minus, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ProductGallery } from "@/components/catalogue-photo";
import { readMarket, storeMoney } from "@/lib/catalog/store-market";
import { department } from "@/lib/catalog/store-departments";
import { toast } from "sonner";
import { ChoiceToggle } from "@/components/catalogue-browse";
import { localSupport } from "@/lib/support/mode";
import { ProductAlternatives } from "@/components/product-alternatives";
import { useChoices } from "@/hooks/use-public-catalogue";
import { publicProduct, productUrl, type PublicProduct } from "@/lib/catalog/public-product";
import { IsolatedBuyerApplication } from "../components/commercial/application-provider";
import { ISOLATED_COMMERCE, CONNECTED_TEST_COMMERCE } from "../lib/commercial/runtime-mode";
import { InitialOfferSummary } from "../components/commercial/shop/initial-offer";
import type { InitialOffer } from "../lib/commercial/product-document";
import { productSearch, type ProductSearch } from "@/lib/catalog/buyer-cart";
import { addItem } from "@/lib/catalog/basket-actions";
import { useWishlistItem } from "@/hooks/use-wishlist-item";
import { announceBasketChange, useVerifiedBuyer } from "@/hooks/use-verified-buyer";
import { ProductVideoSelection } from "@/components/reels/product-video-selection";
import { ProductReels } from "@/components/reels/product-reels";
import { LegalGuaranteeNotice } from "@/components/legal-guarantee-notice";

export const Route = createFileRoute("/product/$id")({
  validateSearch: (raw: Record<string, unknown>): ProductSearch =>
    ISOLATED_COMMERCE ? (raw as ProductSearch) : productSearch(raw),
  loader: CONNECTED_TEST_COMMERCE
    ? async ({ location }): Promise<InitialOffer | null> => {
        if (!import.meta.env.SSR) return null;
        const { readDocumentOffer } = await import("../lib/commercial/product-document.server");
        return readDocumentOffer(location.href);
      }
    : undefined,
  headers: CONNECTED_TEST_COMMERCE
    ? () => ({
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex, nofollow",
      })
    : undefined,
  head: ({ loaderData, match }) => {
    const ui = listingLabels[readMarket(match.search).language];
    return CONNECTED_TEST_COMMERCE
      ? {
          meta: [
            { title: loaderData ? `${loaderData.title} · BORVAT` : "BORVAT" },
            { name: "robots", content: "noindex,nofollow" },
            ...(loaderData ? [{ name: "description", content: loaderData.description }] : []),
          ],
        }
      : {
          meta: [
            { title: ui.page },
            { name: "description", content: ui.meta },
            { property: "og:title", content: ui.page },
            { property: "og:description", content: ui.meta },
          ],
        };
  },
  component: ProductPage,
});

function ProductPage() {
  if (CONNECTED_TEST_COMMERCE) return <ConnectedProductPage />;
  return ISOLATED_COMMERCE ? <IsolatedBuyerApplication /> : <LegacyProductPage />;
}

const subscribe = () => () => {};
function ConnectedProductPage() {
  const first = Route.useLoaderData();
  // Only use the document snapshot on the server and its initial hydration.
  // SPA transitions and subsequent reads always use the current shop session.
  const hydrating = useSyncExternalStore(
    subscribe,
    () => false,
    () => true,
  );
  return (
    <IsolatedBuyerApplication
      initialProduct={hydrating && first ? <InitialOfferSummary offer={first} /> : null}
    />
  );
}

function LegacyProductPage() {
  const { id } = Route.useParams();
  const selection = Route.useSearch();
  const market = useStoreMarket();
  return (
    <LegacyListing
      key={JSON.stringify([id, market.country, selection.offer, selection.reel, selection.blocked])}
      id={id}
      selection={selection}
    />
  );
}
function LegacyListing({ id, selection }: { id: string; selection: ProductSearch }) {
  const market = useStoreMarket(),
    ui = listingLabels[market.language];

  const linked = !!(selection.offer || selection.reel || selection.blocked);
  const buyer = useVerifiedBuyer();
  const [failure, setFailure] = useState(false);
  const [revision, retry] = useState(0);
  const [busy, working] = useState(false);
  const lock = useRef(false);
  const [p, setP] = useState<PublicProduct | null>(null);
  const [copy, setCopy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [qty, setQty] = useState(1);
  const choices = useChoices();
  const wishlist = useWishlistItem(id, !linked && !!p);
  const navigate = useNavigate();
  const accountVersion = useRef(0);
  useEffect(() => {
    const version = ++accountVersion.current;
    return () => {
      accountVersion.current = version + 1;
    };
  }, [buyer.id]);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setFailure(false);
    setP(null);
    void publicProduct(supabase, id)
      .then((row) => {
        if (!current) return;
        setP(row);
        setQty((n) => (row && row.stock >= n ? n : 1));
      })
      .catch(() => {
        if (current) setFailure(true);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [id, revision]);

  useEffect(() => {
    function refresh() {
      if (document.visibilityState === "visible" && !lock.current) retry((n) => n + 1);
    }
    function resume(e: PageTransitionEvent) {
      if (e.persisted) refresh();
    }
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", resume);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", resume);
    };
  }, []);

  async function change() {
    if (!p || linked || lock.current || buyer.phase === "loading") return;
    if (buyer.phase === "unavailable") {
      toast.error(ui.accountError);
      return;
    }
    if (!buyer.id) {
      void navigate({ to: "/auth", search: { next: window.location.pathname } });
      return;
    }
    lock.current = true;
    working(true);
    const action = accountVersion.current;
    try {
      await addItem(supabase, buyer.id, p, qty);
      if (action !== accountVersion.current) return;
      announceBasketChange();
      toast.success(ui.added);
    } catch (error) {
      if (action !== accountVersion.current) return;
      if (error instanceof Error && ["changed", "stock"].includes(error.message)) {
        setQty(1);
        retry((n) => n + 1);
        toast.error(ui.changed);
      } else toast.error(ui.error);
    } finally {
      lock.current = false;
      working(false);
    }
  }
  async function share() {
    if (!p || linked) return;
    const url = productUrl(window.location.href, p.id, selection);
    if (!url) return;
    try {
      if (navigator.share) {
        await navigator.share({ title: p.title, url });
        return;
      }
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        toast.success(ui.copied);
        return;
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
    setCopy(url);
  }

  if (failure)
    return (
      <div role="alert" className="mx-auto max-w-7xl p-4">
        {ui.unavailable}{" "}
        <button className="underline" onClick={() => retry((n) => n + 1)}>
          {ui.retry}
        </button>
      </div>
    );
  if (loading) return <div className="max-w-7xl mx-auto px-3 py-4">{ui.loading}</div>;
  if (!p) return <div className="max-w-7xl mx-auto px-3 py-4">{ui.missing}</div>;

  const shopName = p.seller_name;

  return (
    <div className="max-w-7xl mx-auto px-3 py-4 space-y-8">
      <div className="grid items-start gap-4 md:grid-cols-2 md:gap-8">
        <div className="min-w-0 md:sticky md:top-28">
          <ProductGallery
            key={p.id}
            title={p.title}
            primary={p.image_url}
            seller={p.seller_id}
            gallery={p.gallery}
          />
        </div>
        <div className="min-w-0 [overflow-wrap:anywhere]" data-testid="listing-summary">
          {p.categories && (
            <Link
              to="/c/$slug"
              params={{ slug: p.categories.slug }}
              className="text-sm text-brand underline underline-offset-2"
            >
              {department(market, p.categories)}
            </Link>
          )}
          {p.brand && (
            <div className="text-xs uppercase tracking-wide text-muted-foreground mt-2">
              {p.brand}
            </div>
          )}
          <h1 className="text-2xl md:text-3xl font-bold mt-1 mb-2">
            <bdi>{p.title}</bdi>
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <Link
              to="/seller/$id"
              params={{ id: p.seller_id }}
              className="inline-flex min-h-9 items-center gap-1.5 font-medium text-brand underline underline-offset-2"
            >
              <Store className="size-4 shrink-0" aria-hidden />
              {shopName ? ui.soldBy.replace("{seller}", () => shopName) : ui.genericSeller}
            </Link>
            <span className="text-muted-foreground">{ui.noReviews}</span>
          </div>
          <div className="my-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-3xl font-bold text-price md:text-4xl">
              {storeMoney(p.price_cents, market)}
            </p>
            <p
              className={
                p.stock > 0
                  ? "text-sm font-bold text-success"
                  : "text-sm font-bold text-destructive"
              }
            >
              {p.stock > 0 ? ui.available.replace("{count}", String(p.stock)) : ui.soldOut}
            </p>
          </div>
          {!linked && p.stock === 0 && p.category_id && (
            <a
              href="#alternatieven"
              className="mb-3 inline-flex min-h-11 items-center gap-1 rounded-xl bg-brand px-4 text-sm font-bold text-white"
            >
              {ui.alternatives}
            </a>
          )}
          <p className="mb-4 flex items-start gap-2 text-sm text-muted-foreground">
            <Truck aria-hidden className="mt-0.5 size-4 shrink-0 text-brand" />
            {ui.delivery}
          </p>
          {/* Keep the official notice before quantity and basket controls. */}
          <LegalGuaranteeNotice
            key={market.locale}
            country={market.country}
            language={market.language}
          />
          {linked ? (
            <ProductVideoSelection product={p} selection={selection} />
          ) : (
            <>
              {p.stock > 0 && (
                <div
                  className="mb-3 flex flex-wrap items-center gap-3"
                  role="group"
                  aria-label={ui.quantity}
                >
                  <span className="text-sm font-medium">{ui.quantity}</span>
                  <div className="flex items-center border border-border rounded-lg overflow-hidden">
                    <button
                      onClick={() => setQty(Math.max(1, qty - 1))}
                      className="p-3.5 hover:bg-muted"
                      disabled={busy || qty <= 1}
                      aria-label={ui.less}
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span
                      aria-live="polite"
                      className="w-10 text-center text-sm font-medium tabular-nums"
                    >
                      {qty}
                    </span>
                    <button
                      onClick={() => setQty(Math.min(p.stock, qty + 1))}
                      className="p-3.5 hover:bg-muted"
                      disabled={busy || qty >= p.stock}
                      aria-label={ui.more}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                  {qty > 1 && Number.isSafeInteger(qty * p.price_cents) && (
                    <span role="status" className="text-sm font-bold tabular-nums">
                      {qty} {ui.units} · {storeMoney(qty * p.price_cents, market)}
                    </span>
                  )}
                </div>
              )}
              <div className="flex gap-2 sm:gap-3">
                <button
                  onClick={change}
                  disabled={busy || p.stock < qty || buyer.phase === "loading"}
                  className="flex-1 bg-accent-yellow text-accent-foreground font-bold py-3 rounded-xl hover:opacity-90 disabled:opacity-50"
                >
                  {busy ? ui.checking : p.stock > 0 ? ui.basket : ui.soldOut}
                </button>
                <button
                  disabled={busy || wishlist.waiting}
                  aria-pressed={wishlist.saved}
                  onClick={wishlist.toggle}
                  className="rounded-xl border border-border px-4 py-3 hover:bg-muted"
                  aria-label={wishlist.label}
                >
                  <Heart
                    className={`w-5 h-5 ${wishlist.saved ? "fill-destructive text-destructive" : ""}`}
                  />
                </button>
                <button
                  onClick={share}
                  className="px-4 py-3 border border-border rounded-xl hover:bg-muted"
                  aria-label={ui.share}
                >
                  <Share2 className="w-5 h-5" />
                </button>
              </div>
              {copy && (
                <label className="mt-3 block text-sm font-semibold">
                  {ui.link}
                  <input
                    className="mt-1 block w-full min-h-11 rounded-lg border px-3"
                    readOnly
                    value={copy}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                </label>
              )}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <ChoiceToggle item={p} choices={choices} />
                {p.stock > 0 && p.category_id && (
                  <a
                    href="#alternatieven"
                    className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-brand underline underline-offset-4"
                  >
                    {ui.alternatives}
                  </a>
                )}
              </div>
            </>
          )}
          {p.highlights && p.highlights.length > 0 && (
            <div className="mt-6 bg-card border border-border rounded-xl p-5">
              <h2 className="font-bold mb-3">{ui.features}</h2>
              <ul className="space-y-1.5 text-sm">
                {p.highlights.map((h, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="text-brand">•</span>
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {p.description && (
            <div className="mt-4 bg-card border border-border rounded-xl p-5">
              <h2 className="font-bold mb-2">{ui.details}</h2>
              <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                <bdi>{p.description}</bdi>
              </p>
            </div>
          )}
          {p.specs && Object.keys(p.specs).length > 0 && (
            <div className="mt-4 bg-card border border-border rounded-xl p-5">
              <h2 className="font-bold mb-3">{ui.specs}</h2>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
                {Object.entries(p.specs).map(([k, v]) => (
                  <div
                    key={k}
                    className="flex justify-between gap-3 border-b border-border/50 py-1.5"
                  >
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="font-medium text-right">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      </div>

      {!linked && localSupport() && (
        <Link
          to="/account/support"
          search={{ product: p.id }}
          className="inline-flex min-h-11 items-center gap-1 font-bold text-brand underline underline-offset-4"
        >
          {ui.help}
        </Link>
      )}
      {!linked && <ProductReels productId={p.id} />}

      {!linked && <ProductAlternatives product={p} choices={choices} />}
    </div>
  );
}
