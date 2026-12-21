import { readMarket, storeMoney } from "@/lib/catalog/store-market";
import { useStoreMarket } from "@/hooks/use-store-market";
import { ordersLabels } from "@/lib/catalog/store-orders";
import { createFileRoute, Link } from "@tanstack/react-router";
import { localSupport } from "@/lib/support/mode";
import { useVerifiedBuyer } from "@/hooks/use-verified-buyer";
import { guid } from "zod";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { orderState } from "@/lib/catalog/store-order-status";
import {
  readBuyerPage,
  buyerPageSize as pageSize,
  type BuyerHistoryRow as Order,
} from "@/lib/buyer-account";
import { ORDER_STATUS_FLOW, STATUS_BADGE } from "@/lib/order-status";

export const Route = createFileRoute("/_authenticated/orders")({
  validateSearch: (q: Record<string, unknown>): { order?: string } =>
    !Object.hasOwn(q, "order")
      ? {}
      : { order: guid().safeParse(q.order).data?.toLowerCase() ?? "" },
  head: ({ match }) => {
    const ui = ordersLabels[readMarket(match.search).language];
    return {
      meta: [
        { title: ui.title },
        { name: "robots", content: "noindex,nofollow" },
        { name: "referrer", content: "no-referrer" },
      ],
    };
  },
  component: Orders,
});

type Item = Order["order_items"][number];
function ParcelReference({ item }: { item: Item }) {
  const market = useStoreMarket(),
    ui = ordersLabels[market.language];

  const { tracking_code: code, tracking_carrier: carrier, tracking_url: link } = item;
  if (!code) return null;
  return (
    <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-lg bg-muted px-3 py-2 text-xs [overflow-wrap:anywhere]">
      <span className="text-muted-foreground">{ui.tracking} </span>
      {carrier && <span className="font-medium">{carrier} </span>}
      <bdi className="font-semibold" dir="ltr">
        {code}
      </bdi>
      {link && (
        <a
          href={link}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex min-h-8 items-center font-semibold text-brand underline"
        >
          {ui.track} {carrier}
        </a>
      )}
    </div>
  );
}

function fmtDate(d: string | null, locale: string) {
  if (!d || !Number.isFinite(Date.parse(d))) return null;
  return new Date(d).toLocaleString(locale, {
    timeZone: "Europe/Amsterdam",
    day: "numeric",
    year: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function Timeline({ item, createdAt }: { item: Item; createdAt: string }) {
  const market = useStoreMarket(),
    ui = ordersLabels[market.language];

  if (item.status === "cancelled") {
    return (
      <div className="text-xs text-destructive">
        {ui.cancelled} {fmtDate(item.cancelled_at, market.locale) ?? "-"}
      </div>
    );
  }
  const stamps: Record<string, string | null> = {
    new: createdAt,
    processing: item.processing_at,
    shipped: item.shipped_at,
    delivered: item.delivered_at,
  };
  const currentIdx = ORDER_STATUS_FLOW.indexOf(item.status as (typeof ORDER_STATUS_FLOW)[number]);
  if (currentIdx < 0) return null;
  return (
    <ol className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-2 [overflow-wrap:anywhere]">
      {ORDER_STATUS_FLOW.map((s, i) => {
        const active = i <= currentIdx;
        return (
          <li
            key={s}
            aria-current={i === currentIdx ? "step" : undefined}
            className="min-w-0 text-center"
          >
            <div className={`h-1.5 rounded ${active ? "bg-brand" : "bg-border"}`} aria-hidden />
            <div
              className={`text-xs mt-1 ${active ? "text-foreground font-medium" : "text-muted-foreground"}`}
            >
              {orderState(s, market.language)}
            </div>
            <div className="text-xs text-muted-foreground">
              {fmtDate(stamps[s], market.locale) ?? "—"}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Orders() {
  const market = useStoreMarket(),
    ui = ordersLabels[market.language];

  const buyer = useVerifiedBuyer();
  const { order } = Route.useSearch();
  if (buyer.phase !== "ready")
    return (
      <div className="p-6" role="status">
        {buyer.phase === "loading" ? ui.checking : ui.login}
      </div>
    );
  return <History key={JSON.stringify([buyer.id, order])} userId={buyer.id} selected={order} />;
}
function History({ userId, selected }: { userId: string; selected?: string }) {
  const market = useStoreMarket(),
    ui = ordersLabels[market.language];

  const [orders, setOrders] = useState<Order[] | null>(null);
  const [failed, fail] = useState(false);
  const [retry, again] = useState(0);
  const [page, go] = useState(0);
  const [total, count] = useState(0);
  useEffect(() => {
    let active = true;
    fail(false);
    setOrders(null);
    if (selected === "") {
      setOrders([]);
      return;
    }
    void (async () => {
      const { orders: data, total: amount } = await readBuyerPage(supabase, userId, {
        page: page + 1,
        ...(selected && { order_id: selected }),
      });
      if (!active) return;
      if (!selected && page > 0 && !data.length) {
        go(Math.max(0, page - 1));
        return;
      }
      count(amount);
      setOrders(data);
    })().catch(() => {
      if (active) fail(true);
    });
    return () => {
      active = false;
    };
  }, [userId, selected, page, retry]);

  if (failed)
    return (
      <div role="alert" className="mx-auto max-w-4xl px-3 py-8">
        {ui.failure}{" "}
        <button className="text-brand underline" onClick={() => again((n) => n + 1)}>
          {ui.retry}
        </button>
      </div>
    );
  if (orders === null)
    return (
      <div className="max-w-4xl mx-auto px-3 py-8 text-muted-foreground" role="status">
        {ui.loading}
      </div>
    );
  return (
    <div className="max-w-4xl mx-auto px-3 py-4">
      {selected !== undefined ? (
        <Link to="/orders" search={{}} className="text-sm text-brand underline">
          {ui.all}
        </Link>
      ) : (
        <Link to="/account" className="text-sm text-brand underline">
          {ui.account}
        </Link>
      )}
      <h1 className="text-2xl font-bold mb-4 mt-2">{ui.orders}</h1>
      {orders.length === 0 ? (
        <div className="bg-card border border-border rounded p-8 text-center">
          <p className="text-muted-foreground mb-4">
            {selected !== undefined ? ui.unavailable : ui.empty}
          </p>
          <Link to="/" className="text-brand hover:underline">
            {ui.shop}
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((o) => (
            <div key={o.id} className="bg-card border border-border rounded p-4">
              <div className="flex justify-between mb-3 flex-wrap gap-2">
                <div>
                  <div className="font-bold">
                    {ui.number}
                    {market.language === "nl" || market.language === "en" ? "" : " "}
                    <bdi dir="ltr">{o.id.slice(0, 8)}</bdi>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {ui.date} {fmtDate(o.created_at, market.locale)}
                  </div>
                </div>
                <div className="text-price font-bold">{storeMoney(o.total_cents, market)}</div>
              </div>
              <div className="divide-y divide-border">
                {o.order_items.map((i) => (
                  <div key={i.id} className="py-3">
                    <div className="flex justify-between gap-3 flex-wrap">
                      <div className="min-w-0 text-sm [overflow-wrap:anywhere]">
                        <div className="font-medium">{i.title ?? ui.unknown}</div>
                        <div className="text-muted-foreground text-xs">
                          {i.quantity} × {storeMoney(i.price_cents, market)}
                        </div>
                      </div>
                      <span
                        className={`text-xs px-2 py-1 rounded h-fit ${i.status === "delivered" ? "bg-emerald-50 text-emerald-900" : i.status === "cancelled" ? "bg-red-50 text-red-900" : i.status !== "unknown" ? STATUS_BADGE[i.status] : "bg-muted text-foreground"}`}
                      >
                        {orderState(i.status, market.language)}
                      </span>
                    </div>
                    <Timeline item={i} createdAt={o.created_at} />
                    {i.status === "delivered" && (
                      <p className="mt-2 text-sm text-muted-foreground">{ui.deliveryNote}</p>
                    )}
                    <ParcelReference item={i} />
                    {localSupport() && (
                      <Link
                        to="/account/support"
                        search={{ item: i.id }}
                        className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-bold text-brand underline underline-offset-4"
                      >
                        {ui.help}
                        <span className="sr-only">
                          {" "}
                          · {i.title} · {i.id.slice(-8)}
                        </span>
                      </Link>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {!selected && total > pageSize && (
        <nav
          aria-label={ui.pages}
          className="mt-5 flex flex-wrap items-center justify-between gap-3"
        >
          <button
            className="rounded-xl border px-4 py-2 text-brand disabled:opacity-60"
            disabled={!page}
            onClick={() => go(page - 1)}
          >
            {ui.prev}
          </button>
          <span className="text-sm" role="status">
            {page + 1} {ui.of} {Math.ceil(total / pageSize)}
          </span>
          <button
            className="rounded-xl border px-4 py-2 text-brand disabled:opacity-60"
            disabled={(page + 1) * pageSize >= total}
            onClick={() => go(page + 1)}
          >
            {ui.next}
          </button>
        </nav>
      )}
    </div>
  );
}
