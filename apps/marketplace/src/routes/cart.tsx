import { readMarket, countryNames, storeMoney } from "@/lib/catalog/store-market";
import { useStoreMarket } from "@/hooks/use-store-market";
import { basketLabels } from "@/lib/catalog/store-basket";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, useRef } from "react";
import { Trash2, Minus, Plus, ShoppingBag, ArrowRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ProductThumbnail } from "@/components/catalogue-photo";
import { totalNoun } from "@/lib/catalog/store-browse";
import { useVerifiedBuyer, announceBasketChange } from "@/hooks/use-verified-buyer";
import { useBuyerBasket } from "@/hooks/use-buyer-basket";
import { changeItem } from "@/lib/catalog/basket-actions";
import { availableLine, published, type CartEntry } from "@/lib/catalog/buyer-cart";
import { IsolatedBuyerApplication } from "../components/commercial/application-provider";
import { ISOLATED_COMMERCE } from "../lib/commercial/runtime-mode";

export const Route = createFileRoute("/cart")({
  head: ({ match }) => {
    const ui = basketLabels[readMarket(match.search).language];
    return {
      meta: [
        { title: ui.page },
        { name: "description", content: ui.description },
        { property: "og:title", content: ui.page },
        { property: "og:description", content: ui.summary },
      ],
    };
  },
  component: CartPage,
});

const base = "mx-auto max-w-4xl px-4 py-8";
const step =
  "flex h-10 w-10 items-center justify-center rounded-xl border hover:bg-muted disabled:opacity-40";
function CartPage() {
  return ISOLATED_COMMERCE ? <IsolatedBuyerApplication /> : <LegacyCartPage />;
}
function LegacyCartPage() {
  const market = useStoreMarket(),
    ui = basketLabels[market.language];

  const buyer = useVerifiedBuyer();
  if (buyer.phase !== "ready")
    return (
      <div className={base}>
        <h1 className="mb-3 text-2xl font-bold">{ui.title}</h1>
        {buyer.phase === "loading" ? (
          <p role="status">{ui.loading}</p>
        ) : buyer.phase === "unavailable" ? (
          <p role="alert">{ui.unverified}</p>
        ) : (
          <>
            <p className="mb-4">{ui.requiresLogin}</p>
            <Link
              to="/auth"
              search={{ next: "/cart" }}
              className="inline-block rounded-xl bg-brand px-4 py-3 text-brand-foreground"
            >
              {ui.login}
            </Link>
          </>
        )}
      </div>
    );
  return <Basket key={buyer.id} userId={buyer.id} />;
}
function Basket({ userId }: { userId: string }) {
  const market = useStoreMarket(),
    ui = basketLabels[market.language];

  const { cart: result, failed, retry } = useBuyerBasket(userId);
  const [busy, working] = useState(false);
  const [error, warn] = useState(false);
  const lock = useRef(false),
    active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  async function update(line: CartEntry, quantity: number) {
    if (lock.current) return;
    lock.current = true;
    working(true);
    warn(false);
    try {
      await changeItem(supabase, userId, line, quantity);
      if (active.current) announceBasketChange();
    } catch {
      if (active.current) warn(true);
    } finally {
      try {
        if (active.current) await retry();
      } finally {
        lock.current = false;
        if (active.current) working(false);
      }
    }
  }
  return (
    <div className={base}>
      <h1 className="mb-3 text-2xl font-bold">{ui.title}</h1>
      {error && (
        <p role="alert" className="mb-4 rounded-xl border p-4">
          {ui.writeError}
        </p>
      )}
      {failed ? (
        <div role="alert">
          {ui.loadError}
          <button type="button" className="ms-2 font-bold underline" onClick={() => void retry()}>
            {ui.retry}
          </button>
        </div>
      ) : !result ? (
        <p role="status">{ui.fetch}</p>
      ) : !result.rows.length ? (
        <div className="space-y-4 rounded-xl border bg-card p-8 text-center">
          <ShoppingBag aria-hidden className="mx-auto h-12 w-12 text-muted-foreground" />
          <p>{ui.empty}</p>
          <Link to="/" className="inline-block font-bold text-brand hover:underline">
            {ui.shop}
          </Link>
        </div>
      ) : (
        <>
          <p role="status" className="mb-4 text-sm text-muted-foreground">
            {result.summary.count}{" "}
            {market.language === "ar"
              ? totalNoun(result.summary.count, "ar")
              : result.summary.count === 1
                ? ui.one
                : ui.many}
          </p>
          <div aria-busy={busy} className="grid gap-4 md:grid-cols-3">
            <ul className="space-y-3 md:col-span-2">
              {result.rows.map((row) => {
                const product = published(row.products) ? row.products : null;
                const title = product?.title || ui.missing;
                return (
                  <li key={row.id} className="flex flex-wrap gap-3 rounded-2xl border bg-card p-4">
                    {product && (
                      <ProductThumbnail src={product.image_url} seller={product.seller_id} small />
                    )}
                    <div className="flex-1 min-w-[8rem] space-y-1 [overflow-wrap:anywhere]">
                      {product ? (
                        <Link
                          to="/product/$id"
                          params={{ id: product.id }}
                          className="break-words font-bold hover:underline"
                        >
                          {title}
                        </Link>
                      ) : (
                        <strong>{title}</strong>
                      )}
                      {product && (
                        <p>
                          {storeMoney(product.price_cents, market)} {ui.per}
                        </p>
                      )}
                      {!availableLine(row) && (
                        <p className="text-sm font-bold text-destructive">
                          {product
                            ? ui.left.replace("{stock}", String(product.stock))
                            : ui.removeHint}
                        </p>
                      )}
                    </div>
                    <div className="flex w-full items-center gap-2">
                      <button
                        type="button"
                        disabled={busy || !product || row.quantity <= 1}
                        className={step}
                        aria-label={ui.less + " " + title}
                        onClick={() => update(row, row.quantity - 1)}
                      >
                        <Minus size={16} aria-hidden />
                      </button>
                      <b className="px-1">{row.quantity}</b>
                      <button
                        type="button"
                        disabled={busy || !product || row.quantity >= product.stock}
                        className={step}
                        aria-label={ui.more + " " + title}
                        onClick={() => update(row, row.quantity + 1)}
                      >
                        <Plus size={16} aria-hidden />
                      </button>
                      <button
                        type="button"
                        className={step + " ms-auto"}
                        aria-label={ui.remove + " " + title}
                        disabled={busy}
                        onClick={() => update(row, 0)}
                      >
                        <Trash2 size={17} aria-hidden />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            <aside className="min-w-0 h-fit space-y-3 rounded-2xl border bg-card p-4 [overflow-wrap:anywhere]">
              <h2 className="text-lg font-bold">{ui.overview}</h2>
              <div className="flex flex-wrap justify-between gap-2">
                <span>{ui.available}</span>
                <strong className="tabular-nums" data-testid="cart-subtotal">
                  {storeMoney(result.summary.subtotal, market)}
                </strong>
              </div>
              {result.summary.unavailable > 0 && (
                <p className="text-sm">
                  {ui.excluded} · {result.summary.unavailable}
                </p>
              )}
              <p className="text-sm text-muted-foreground">
                {ui.shipping}{" "}
                {ui.shared.replace("{country}", countryNames[market.language][market.country])}
              </p>
              <p className="border-t pt-3 font-semibold">{ui.offline}</p>
              <Link
                to="/"
                className="flex items-center justify-center gap-2 rounded-xl bg-brand px-4 py-3 font-semibold text-brand-foreground"
              >
                {ui.shop} <ArrowRight size={17} className="rtl:rotate-180" aria-hidden />
              </Link>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
