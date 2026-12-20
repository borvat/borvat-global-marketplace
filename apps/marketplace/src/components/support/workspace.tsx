import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ChevronRight, Plus, RefreshCw, Store } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  group,
  guid,
  isShop,
  type Audience,
  type Context,
  type HelpSearch,
  type Kind,
  type Shop,
  type ShopRole,
} from "@/lib/support/contract";
import { supportDesk } from "@/lib/support/service";
import { Phase, Problem } from "./common";
import { History } from "./history";
import { Composer } from "./composer";
import { action, field, nav, panel, primary } from "./style";
import type { FormatHelp } from "./words";

const desk = supportDesk(supabase);
const ephemeral = {
  gcTime: 0,
  retry: false,
  refetchOnWindowFocus: "always",
  refetchInterval: 60000,
} as const;
type Props = { role: Audience; actor: string; ticket?: string; start?: HelpSearch; f: FormatHelp };
type BoardProps = { ctx: Context; f: FormatHelp; shop?: Shop; ticket?: string; start?: HelpSearch };
type NewCase = { kind: Kind; reference?: string };
const selection = (start?: HelpSearch): NewCase | null =>
  start?.item
    ? { kind: "order", reference: start.item }
    : start?.product
      ? { kind: "product", reference: start.product }
      : null;

export default function Exercise({ actor, role, f, start, ticket }: Props) {
  if (start?.invalid || (ticket !== undefined && !guid.safeParse(ticket).success))
    return (
      <section className={panel}>
        <p role="alert">{f.text("invalidLink")}</p>
      </section>
    );
  if (isShop(role)) return <ShopChoice actor={actor} role={role} f={f} />;
  return <Board ctx={group(actor, role)} f={f} start={start} ticket={ticket} />;
}

function ShopChoice({ actor, role, f }: { actor: string; role: ShopRole; f: FormatHelp }) {
  const [chosen, pick] = useState("");
  const q = useQuery({
    queryKey: ["help-shops", actor, role],
    queryFn: () => desk.shops(actor, role),
    ...ephemeral,
  });
  const t = f.text;
  if (q.isError) return <Problem f={f} error={q.error} retry={() => void q.refetch()} />;
  if (!q.data) return <p role="status">{t("loading")}</p>;
  const collection = q.data;
  const shop = collection.find((r) => r.store === chosen);
  return (
    <>
      <div className={panel + " space-y-3"}>
        <label className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm font-bold">
          <span className="flex items-center gap-2">
            <Store size={18} aria-hidden />
            {t("shopLabel")}
          </span>
          <select
            className={field + " flex-1 basis-64"}
            value={shop?.store ?? ""}
            onChange={(e) => pick(e.currentTarget.value)}
            data-testid="help-shop"
          >
            <option value="">{t("chooseShop")}</option>
            {collection.map((r) => (
              <option key={r.store} value={r.store}>
                {r.organisation ?? t("owner")} · {r.name ?? t("business")} · {r.store.slice(-8)}
              </option>
            ))}
          </select>
        </label>
        {shop && (
          <p className="text-sm font-bold">
            <bdi>{shop.organisation ?? t("owner")}</bdi> · <bdi>{shop.name ?? t("business")}</bdi> ·{" "}
            <bdi dir="ltr">{shop.store.slice(-8)}</bdi>
          </p>
        )}
        {shop && shop.status !== "active" && (
          <p className="text-sm text-amber-950" role="status">
            {t("limited")}
          </p>
        )}
      </div>
      {shop && (
        <Board
          key={[shop.company, shop.store, shop.status].join("/")}
          ctx={group(actor, role, shop)}
          shop={shop}
          f={f}
        />
      )}
    </>
  );
}

type BuyerView = {
  destination: string | null;
  index: number;
  pending: boolean;
  acknowledgement?: string;
  general?: boolean;
};
function Board({ ctx, shop, f, ticket, start }: BoardProps) {
  const navigate = useNavigate();
  const client = useQueryClient();
  // Only transient view settings and the revision returned by the service
  // cross the route transition. Neither history.state nor the URL gets a draft.
  const key = ["help-view", ctx.actor] as const;
  const [view] = useState(() => {
    if (ctx.as !== "buyer" || start?.item || start?.product) return;
    const value = client.getQueryData<BuyerView>(key);
    return value?.destination === (ticket ?? null) ? value : undefined;
  });
  useEffect(() => {
    if (ctx.as === "buyer")
      client.removeQueries({ queryKey: ["help-view", ctx.actor], exact: true });
  }, [ctx.actor, ctx.as, client, ticket]);
  const t = f.text;
  const [current, focus] = useState<string | null>(ticket ?? null);
  const [fresh, begin] = useState<NewCase | null>(() =>
    view?.general ? { kind: "general" } : selection(start),
  );
  const [mine, filter] = useState(view?.pending ?? false);
  const [page, go] = useState(view?.index ?? 0);
  const [revision, load] = useState(0);
  const [saved, mark] = useState(view?.acknowledgement);
  const column = useRef<HTMLDivElement>(null);
  const canOpen = ctx.as === "buyer" || ctx.as === "merchant";
  const scope = [ctx.actor, ctx.as, ctx.company, ctx.store];
  const inbox = useQuery({
    queryKey: ["help-list", ...scope, page, mine, revision],
    queryFn: () => desk.list(ctx, page, mine),
    ...ephemeral,
  });
  const thread = useQuery({
    queryKey: ["help-thread", ...scope, current, revision],
    enabled: !!current && !!inbox.data && !inbox.isError,
    queryFn: () => desk.thread(ctx, current!),
    ...ephemeral,
  });
  const target = useQuery({
    queryKey: ["help-source", ...scope, fresh?.kind, fresh?.reference, revision],
    enabled: !!fresh?.reference && !!inbox.data && !inbox.isError,
    queryFn: () =>
      desk.prepare(ctx, fresh?.kind === "order" ? "order" : "product", fresh!.reference!),
    ...ephemeral,
  });
  const selected = !!current || !!fresh;
  const jump = () => {
    if (!column.current) return;
    column.current.focus({ preventScroll: true });
    const top = column.current.getBoundingClientRect().top;
    if (top < 0 || top > innerHeight * 0.6) column.current.scrollIntoView({ block: "start" });
  };
  useEffect(() => {
    if (current || fresh) jump();
  }, [current, fresh, revision]);
  function changeBuyer(next: BuyerView, replace: boolean) {
    client.setQueryData<BuyerView>(key, next);
    if (next.destination)
      void navigate({
        to: "/account/support/$conversationId",
        params: { conversationId: next.destination },
        replace,
      });
    else void navigate({ to: "/account/support", search: {}, replace });
  }
  function show(id: string | null, newCase: NewCase | null = null, pending = mine, index = page) {
    if (ctx.as === "buyer" && (id !== (ticket ?? null) || start?.item || start?.product)) {
      changeBuyer(
        { destination: id, index, pending, general: newCase?.kind === "general" },
        !id || !!fresh,
      );
      return;
    }
    mark(undefined);
    focus(id);
    begin(newCase);
  }
  function reload() {
    mark(undefined);
    load((n) => n + 1);
  }
  function received(id: string, confirmed: string) {
    if (ctx.as === "buyer" && ticket !== id) {
      changeBuyer(
        { destination: id, index: 0, pending: false, acknowledgement: confirmed },
        !!fresh,
      );
      return;
    }
    show(id);
    mark(confirmed);
    load((n) => n + 1);
  }
  if (inbox.isError) return <Problem f={f} error={inbox.error} retry={reload} />;
  const list = inbox.data;
  const total = list ? (mine ? list.pending : list.total) : 0;
  const waiting = (
    <p role="status" className={panel}>
      {t("loading")}
    </p>
  );
  return (
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[21rem_1fr]">
      <section
        className={panel + " space-y-3 " + (selected ? "hidden lg:block" : "")}
        aria-label={t("directory")}
        data-testid="help-inbox"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">{t("directory")}</h2>
          <button className={action} type="button" disabled={inbox.isFetching} onClick={reload}>
            <RefreshCw size={15} aria-hidden />
            {t("refresh")}
          </button>
        </div>
        {canOpen && (
          <button
            type="button"
            data-testid="help-new"
            className={primary + " w-full"}
            onClick={() => show(null, { kind: ctx.as === "buyer" ? "general" : "merchant" })}
          >
            <Plus size={18} aria-hidden />
            {t("start")}
          </button>
        )}
        {ctx.as === "buyer" && (
          <div className="text-sm text-slate-700">
            <p>{t("fromOrders")}</p>
            <Link to="/orders" className={nav}>
              {t("ordersLink")}
            </Link>
          </div>
        )}
        {list ? (
          <>
            <div className="flex flex-wrap gap-2">
              {[false, true].map((flag) => (
                <button
                  type="button"
                  aria-pressed={mine === flag}
                  key={String(flag)}
                  className={mine === flag ? primary : action}
                  onClick={() => {
                    go(0);
                    filter(flag);
                    show(null, null, flag, 0);
                  }}
                >
                  {t(flag ? "mine" : "all")}{" "}
                  <span dir="ltr">{flag ? list.pending : list.total}</span>
                </button>
              ))}
            </div>
            {list.items.length ? (
              <ul className="space-y-2" data-testid="help-items">
                {list.items.map((row) => (
                  <li key={row.ticket}>
                    <button
                      type="button"
                      aria-current={row.ticket === current ? "true" : undefined}
                      className={
                        "w-full space-y-1 rounded-xl border p-3 text-start hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand " +
                        (row.ticket === current ? "border-brand bg-blue-50" : "border-slate-200")
                      }
                      onClick={() => show(row.ticket)}
                    >
                      <span className="flex flex-wrap items-center justify-between gap-1">
                        <strong className="text-sm">{t(row.topic)}</strong>
                        <Phase row={row} f={f} />
                      </span>
                      <span className="flex flex-wrap items-center justify-between gap-1 text-xs text-slate-700">
                        <bdi dir="ltr">#{row.ticket.slice(-8)}</bdi>
                        <time dateTime={row.updatedAt}>{f.date(row.updatedAt)}</time>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-2 text-sm text-slate-700" role="status" data-testid="help-empty">
                {t("empty")}
              </p>
            )}
            {(total > 12 || page > 0) && (
              <nav
                className="flex flex-wrap items-center justify-between gap-2 text-sm"
                aria-label={t("page")}
              >
                <button
                  type="button"
                  disabled={!page}
                  className={action}
                  onClick={() => go(page - 1)}
                >
                  {t("previous")}
                </button>
                <bdi dir="ltr">
                  {page + 1} / {Math.max(page + 1, Math.ceil(total / 12))}
                </bdi>
                <button
                  type="button"
                  disabled={(page + 1) * 12 >= total}
                  className={action}
                  onClick={() => go(page + 1)}
                >
                  {t("next")}
                </button>
              </nav>
            )}
          </>
        ) : (
          waiting
        )}
      </section>
      <div
        ref={column}
        tabIndex={-1}
        className={
          "min-w-0 scroll-mt-4 space-y-3 outline-none " + (!selected ? "hidden lg:block" : "")
        }
      >
        {selected && (
          <button
            type="button"
            className={action}
            onClick={() => show(null)}
            data-testid="help-back"
          >
            <ArrowLeft size={16} aria-hidden className="rtl:rotate-180" />
            {t("list")}
          </button>
        )}
        {saved && !thread.isError && saved === thread.data?.revision && (
          <p
            data-testid="help-saved"
            role="status"
            className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm font-bold text-emerald-950"
          >
            {t("saved")}. {t("savedNote")}
          </p>
        )}
        {!selected ? (
          <p className={panel + " flex items-center gap-2 text-sm text-slate-700"}>
            <ChevronRight size={17} aria-hidden className="rtl:rotate-180" />
            {t("chooseCase")}
          </p>
        ) : !list ? (
          waiting
        ) : fresh ? (
          target.isError ? (
            <Problem f={f} error={target.error} retry={reload} />
          ) : fresh.reference && !target.data ? (
            waiting
          ) : (
            <Composer
              key={[fresh.kind, target.data?.stamp, revision].join(":")}
              ctx={ctx}
              shop={shop}
              f={f}
              source={target.data}
              kind={fresh.kind}
              send={desk.send}
              cancel={() => show(null)}
              done={received}
              reset={reload}
            />
          )
        ) : thread.isError ? (
          <Problem f={f} error={thread.error} retry={reload} />
        ) : !thread.data ? (
          waiting
        ) : (
          <History
            key={thread.data.ticket + thread.data.revision}
            f={f}
            ctx={ctx}
            shop={shop}
            thread={thread.data}
            send={desk.send}
            done={received}
            reset={reload}
          />
        )}
      </div>
    </div>
  );
}
