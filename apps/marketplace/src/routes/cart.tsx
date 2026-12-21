import { readMarket, countryNames, storeMoney } from "@/lib/catalog/store-market";
import { useStoreMarket } from "@/hooks/use-store-market";
import { basketLabels } from "@/lib/catalog/store-basket";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState, useRef } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { publicNames } from "@/lib/catalog/public-seller-names";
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
        { name: "robots", content: "noindex,nofollow" },
        { name: "referrer", content: "no-referrer" },
        { name: "description", content: ui.description },
        { property: "og:title", content: ui.page },
        { property: "og:description", content: ui.summary },
      ],
    };
  },
  component: CartPage,
});

const base = "mx-auto max-w-4xl px-4 py-8";
const pageSize = 24;
const pager =
  "min-h-11 rounded-xl border px-3 text-sm font-bold hover:bg-muted disabled:opacity-50";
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
  const [page, setPage] = useState(0);
  const [attention, filter] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const summary = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const restore = useRef<{ line: string; direction: "less" | "more" | "remove" } | null>(null);
  const problems = result?.summary.unavailable ?? 0;
  const checking = attention && problems > 0;
  const rows = useMemo(() => {
    const all = result?.rows ?? [];
    return checking ? all.filter((row) => !availableLine(row)) : all;
  }, [result, checking]);
  const last = Math.max(0, Math.ceil(rows.length / pageSize) - 1);
  const shown = Math.min(page, last);
  const start = shown * pageSize,
    end = Math.min(start + pageSize, rows.length);
  const portion = rows.slice(start, end);
  const sellers = Array.from(
    new Set(portion.flatMap((r) => (published(r.products) ? [r.products.seller_id] : []))),
  ).sort();
  const names = useQuery({
    queryKey: ["cart-public-names", userId, sellers],
    queryFn: sellers.length ? () => publicNames(supabase, sellers) : skipToken,
    gcTime: 0,
    retry: false,
  });
  const sellerName = (id: string) =>
    !names.isFetching && names.isSuccess
      ? names.data.find((a) => a.id === id)?.seller_shop_name
      : null;
  const focusOn = (node: HTMLHeadingElement | null) => {
    node?.focus({ preventScroll: true });
    node?.scrollIntoView({ block: "start" });
  };
  const go = (index: number) => {
    setPage(index);
    focusOn(heading.current);
  };
  useEffect(() => {
    if (!result || busy) return;
    if (page > last) setPage(last);
    if (attention && problems === 0) filter(false);
  }, [result, busy, page, last, attention, problems]);
  useEffect(() => {
    if (busy || !restore.current) return;
    if (failed) {
      restore.current = null;
      return;
    }
    if (!result) return;
    const { line, direction } = restore.current;
    restore.current = null;
    // Only reclaim focus if the refreshed list removed the control.
    if (document.activeElement !== document.body) return;
    const item = Array.from(list.current?.children ?? []).find(
      (el) => el.getAttribute("data-line") === line,
    );
    const button = item?.querySelector<HTMLButtonElement>(
      `button[data-step="${direction}"]:enabled`,
    );
    (button ?? item?.querySelector("a") ?? heading.current)?.focus();
  }, [busy, failed, result]);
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
    restore.current = {
      line: line.id,
      direction: quantity === 0 ? "remove" : quantity < line.quantity ? "less" : "more",
    };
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
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
            <p role="status" className="text-muted-foreground">
              {result.summary.count !== result.rows.length && (
                <>
                  {result.summary.count} {ui.units} ·{" "}
                </>
              )}
              {result.rows.length}{" "}
              {market.language === "ar"
                ? totalNoun(result.rows.length, "ar")
                : result.rows.length === 1
                  ? ui.one
                  : ui.many}
            </p>
            {result.rows.length > 3 && (
              <button
                type="button"
                className="min-h-10 font-semibold text-brand underline underline-offset-2 md:hidden"
                onClick={() => focusOn(summary.current)}
              >
                {ui.jump}
              </button>
            )}
          </div>
          {problems > 0 && (
            <div role="group" aria-label={ui.view} className="mb-4 flex flex-wrap gap-2">
              {[false, true].map((value) => (
                <button
                  type="button"
                  key={String(value)}
                  aria-pressed={checking === value}
                  disabled={busy}
                  className="min-h-11 rounded-full border border-brand/30 px-4 text-sm font-bold text-brand hover:bg-muted aria-pressed:bg-brand aria-pressed:text-brand-foreground"
                  onClick={() => {
                    filter(value);
                    setPage(0);
                  }}
                >
                  {value ? ui.review : ui.all} ({value ? problems : result.rows.length})
                </button>
              ))}
            </div>
          )}
          <div aria-busy={busy} className="grid gap-4 md:grid-cols-3">
            <div className="min-w-0 md:col-span-2">
              <h2
                className="mb-3 scroll-mt-36 text-lg font-bold [overflow-wrap:anywhere]"
                ref={heading}
                tabIndex={-1}
              >
                {checking ? ui.review : ui.list}
                {last > 0 && (
                  <bdi
                    dir="ltr"
                    className="ms-2 inline-block text-sm font-medium tabular-nums text-muted-foreground"
                  >
                    {start + 1}–{end} / {rows.length}
                  </bdi>
                )}
              </h2>
              <ul ref={list} className="space-y-3">
                {portion.map((row) => {
                  const product = published(row.products) ? row.products : null;
                  const title = product?.title || ui.missing;
                  const seller = product && sellerName(product.seller_id);
                  return (
                    <li
                      key={row.id}
                      data-line={row.id}
                      className="flex flex-wrap gap-3 rounded-2xl border bg-card p-4"
                    >
                      {product && (
                        <ProductThumbnail
                          src={product.image_url}
                          seller={product.seller_id}
                          small
                        />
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
                        {seller && (
                          <p className="text-xs text-muted-foreground">
                            {ui.sold} <bdi>{seller}</bdi>
                          </p>
                        )}
                        {product && (
                          <p className="text-sm text-muted-foreground">
                            {storeMoney(product.price_cents, market)} {ui.per}
                          </p>
                        )}
                        {!availableLine(row) && (
                          <p className="text-sm font-bold text-destructive">
                            {product
                              ? product.stock > 0
                                ? ui.left.replace("{stock}", String(product.stock))
                                : ui.out
                              : ui.removeHint}
                          </p>
                        )}
                      </div>
                      <div className="flex w-full flex-wrap items-center gap-2">
                        <div className="flex items-center rounded-xl bg-muted/40">
                          {/* Keep the count and both controls together even when enlarged. */}
                          <button
                            type="button"
                            disabled={busy || !product || row.quantity <= 1}
                            className={step}
                            data-step="less"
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
                            data-step="more"
                            aria-label={ui.more + " " + title}
                            onClick={() => update(row, row.quantity + 1)}
                          >
                            <Plus size={16} aria-hidden />
                          </button>
                        </div>
                        {product && availableLine(row) && (
                          <strong className="ms-auto text-end text-base tabular-nums">
                            <span className="sr-only">{ui.amount} </span>
                            <bdi>{storeMoney(row.quantity * product.price_cents, market)}</bdi>
                          </strong>
                        )}
                        <button
                          type="button"
                          data-step="remove"
                          className={step + (availableLine(row) ? "" : " ms-auto")}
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
              {last > 0 && (
                <nav
                  aria-label={ui.pages}
                  className="mt-4 flex flex-wrap items-center justify-between gap-2"
                >
                  <button
                    className={pager}
                    type="button"
                    disabled={busy || !shown}
                    onClick={() => go(shown - 1)}
                  >
                    {ui.prev}
                  </button>
                  <bdi className="text-sm font-bold tabular-nums" dir="ltr">
                    {shown + 1} / {last + 1}
                  </bdi>
                  <button
                    className={pager}
                    type="button"
                    disabled={busy || shown >= last}
                    onClick={() => go(shown + 1)}
                  >
                    {ui.next}
                  </button>
                </nav>
              )}
            </div>
            <aside className="min-w-0 h-fit space-y-3 rounded-2xl border bg-card p-4 [overflow-wrap:anywhere]">
              <h2 ref={summary} tabIndex={-1} className="scroll-mt-36 text-lg font-bold">
                {result.rows.length > pageSize ? ui.allPages : ui.overview}
              </h2>
              <div className="flex flex-wrap justify-between gap-2">
                <span>{ui.available}</span>
                <strong className="tabular-nums" data-testid="cart-subtotal">
                  {storeMoney(result.summary.subtotal, market)}
                </strong>
              </div>
              {checking && <p className="text-sm">{ui.excludedHint}</p>}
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
              {result.rows.length > 3 && (
                <button
                  type="button"
                  className="min-h-10 w-full text-sm font-bold text-brand underline md:hidden"
                  onClick={() => focusOn(heading.current)}
                >
                  {ui.jumpBack}
                </button>
              )}
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
