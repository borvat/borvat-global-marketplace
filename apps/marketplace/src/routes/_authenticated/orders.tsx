import { createFileRoute, Link } from "@tanstack/react-router";
import { useVerifiedBuyer } from "@/hooks/use-verified-buyer";
import { guid } from "zod";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { formatEur } from "@/lib/format";
import { publicTracking } from "@/lib/carrier-tracking";
import {
  ORDER_STATUS_FLOW,
  STATUS_BADGE,
  STATUS_LABEL,
  type OrderStatus,
} from "@/lib/order-status";

export const Route = createFileRoute("/_authenticated/orders")({
  validateSearch: (q: Record<string, unknown>): { order?: string } =>
    !Object.hasOwn(q, "order")
      ? {}
      : { order: guid().safeParse(q.order).data?.toLowerCase() ?? "" },
  head: () => ({
    meta: [
      { title: "Mijn bestellingen — Borvat" },
      { name: "description", content: "Volg je bestellingen vanaf de ontvangst van je order." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Mijn bestellingen — Borvat" },
      { property: "og:description", content: "Je aankopen bij Borvat." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Orders,
});

type Item = {
  title: string;
  quantity: number;
  price_cents: number;
  status: OrderStatus;
  tracking_carrier: string | null;
  tracking_code: string | null;
  processing_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
};
type Order = {
  id: string;
  total_cents: number;
  status: string;
  created_at: string;
  order_items: Item[];
};

function ParcelReference({ item }: { item: Item }) {
  const { code, carrier, link } = publicTracking(item.tracking_carrier, item.tracking_code);
  if (!code) return null;
  return (
    <div className="mt-2 text-xs bg-muted rounded px-2 py-1.5 [overflow-wrap:anywhere]">
      <span className="text-muted-foreground">Track & trace </span>
      {carrier && <span className="font-medium">{carrier} </span>}
      <bdi dir="ltr">{code}</bdi>
      {link && (
        <a
          href={link}
          target="_blank"
          rel="noreferrer noopener"
          className="ms-2 text-brand underline"
        >
          Volgen bij {carrier}
        </a>
      )}
    </div>
  );
}

function fmtDate(d: string | null) {
  if (!d || !Number.isFinite(Date.parse(d))) return null;
  return new Date(d).toLocaleString("nl-NL", {
    timeZone: "Europe/Amsterdam",
    day: "numeric",
    year: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function Timeline({ item, createdAt }: { item: Item; createdAt: string }) {
  if (item.status === "cancelled") {
    return (
      <div className="text-xs text-destructive">
        Geannuleerd op {fmtDate(item.cancelled_at) ?? "-"}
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
    <ol className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-2">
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
              {STATUS_LABEL[s]}
            </div>
            <div className="text-xs text-muted-foreground">{fmtDate(stamps[s]) ?? "—"}</div>
          </li>
        );
      })}
    </ol>
  );
}

function Orders() {
  const buyer = useVerifiedBuyer();
  const { order } = Route.useSearch();
  if (buyer.phase !== "ready")
    return (
      <div className="p-6" role="status">
        {buyer.phase === "loading"
          ? "Account controleren…"
          : "Je moet ingelogd zijn om je bestellingen te bekijken."}
      </div>
    );
  return <History key={JSON.stringify([buyer.id, order])} userId={buyer.id} selected={order} />;
}
const pageSize = 20;
function History({ userId, selected }: { userId: string; selected?: string }) {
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
      const base = supabase
        .from("orders")
        .select(
          "id,total_cents,status,created_at,order_items(title,quantity,price_cents,status,tracking_carrier,tracking_code,processing_at,shipped_at,delivered_at,cancelled_at)",
          { count: "exact" },
        )
        .eq("user_id", userId);
      const query = selected ? base.eq("id", selected) : base;
      const {
        data,
        error,
        count: amount,
      } = await query
        .order("created_at", { ascending: false })
        .order("id")
        .range(page * pageSize, (page + 1) * pageSize - 1);
      if (!active) return;
      if (error || !data || amount === null) throw Error("unavailable");
      if (!selected && page > 0 && !data.length) {
        go(Math.max(0, page - 1));
        return;
      }
      if (selected && data.some((r) => r.id !== selected)) throw Error("unavailable");
      count(amount);
      setOrders(data as Order[]);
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
        Bestellingen konden niet worden geladen.{" "}
        <button className="text-brand underline" onClick={() => again((n) => n + 1)}>
          Opnieuw proberen
        </button>
      </div>
    );
  if (orders === null)
    return (
      <div className="max-w-4xl mx-auto px-3 py-8 text-muted-foreground" role="status">
        Bestellingen laden…
      </div>
    );
  return (
    <div className="max-w-4xl mx-auto px-3 py-4">
      {selected !== undefined ? (
        <Link to="/orders" search={{}} className="text-sm text-brand underline">
          ← Alle bestellingen
        </Link>
      ) : (
        <Link to="/account" className="text-sm text-brand underline">
          ← Mijn account
        </Link>
      )}
      <h1 className="text-2xl font-bold mb-4 mt-2">Mijn bestellingen</h1>
      {orders.length === 0 ? (
        <div className="bg-card border border-border rounded p-8 text-center">
          <p className="text-muted-foreground mb-4">
            {selected !== undefined
              ? "Deze bestelling is niet beschikbaar."
              : "Nog geen bestellingen."}
          </p>
          <Link to="/" className="text-brand hover:underline">
            Begin met winkelen
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((o) => (
            <div key={o.id} className="bg-card border border-border rounded p-4">
              <div className="flex justify-between mb-3 flex-wrap gap-2">
                <div>
                  <div className="font-bold">Bestelling #{o.id.slice(0, 8)}</div>
                  <div className="text-xs text-muted-foreground">
                    Geplaatst op {fmtDate(o.created_at)}
                  </div>
                </div>
                <div className="text-price font-bold">{formatEur(o.total_cents)}</div>
              </div>
              <div className="divide-y divide-border">
                {o.order_items.map((i, k) => (
                  <div key={k} className="py-3">
                    <div className="flex justify-between gap-3 flex-wrap">
                      <div className="min-w-0 text-sm [overflow-wrap:anywhere]">
                        <div className="font-medium">{i.title}</div>
                        <div className="text-muted-foreground text-xs">
                          {i.quantity} × {formatEur(i.price_cents)}
                        </div>
                      </div>
                      <span
                        className={`text-xs px-2 py-1 rounded h-fit ${i.status === "delivered" ? "bg-emerald-50 text-emerald-900" : i.status === "cancelled" ? "bg-red-50 text-red-900" : Object.hasOwn(STATUS_BADGE, i.status) ? STATUS_BADGE[i.status] : "bg-muted text-foreground"}`}
                      >
                        {Object.hasOwn(STATUS_LABEL, i.status)
                          ? STATUS_LABEL[i.status]
                          : "Status onbekend"}
                      </span>
                    </div>
                    <Timeline item={i} createdAt={o.created_at} />
                    {i.status === "delivered" && (
                      <p className="mt-2 text-sm text-muted-foreground">
                        De bezorging is gemeld. Deze status bevestigt niet dat je het pakket zelf
                        hebt ontvangen.
                      </p>
                    )}
                    <ParcelReference item={i} />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {!selected && total > pageSize && (
        <nav
          aria-label="Pagina’s met bestellingen"
          className="mt-5 flex flex-wrap items-center justify-between gap-3"
        >
          <button
            className="rounded-xl border px-4 py-2 text-brand disabled:opacity-60"
            disabled={!page}
            onClick={() => go(page - 1)}
          >
            Vorige
          </button>
          <span className="text-sm" role="status">
            {page + 1} van {Math.ceil(total / pageSize)}
          </span>
          <button
            className="rounded-xl border px-4 py-2 text-brand disabled:opacity-60"
            disabled={(page + 1) * pageSize >= total}
            onClick={() => go(page + 1)}
          >
            Volgende
          </button>
        </nav>
      )}
    </div>
  );
}
