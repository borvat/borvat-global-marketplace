import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, RefreshCw, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useVerifiedBuyer } from "@/hooks/use-verified-buyer";
import { supabase } from "@/integrations/supabase/client";
import { formatEur } from "@/lib/format";
import { STATUS_LABEL, type OrderStatus } from "@/lib/order-status";
import { carriers } from "@/lib/carrier-tracking";
import {
  sellerQueue,
  orderLookup,
  type OrderLookup,
  states,
  readTransition,
  type SellerLine,
  type Transition,
} from "@/lib/seller-operations";
import { updateOrderItemStatus } from "@/lib/order-status.functions";

export const Route = createFileRoute("/_authenticated/seller/orders")({
  ssr: false,
  validateSearch: (q: Record<string, unknown>): { stage?: OrderStatus } => {
    const stage = states.find((s) => s === q.stage);
    return stage ? { stage } : {};
  },
  head: () => ({
    meta: [{ title: "Bestelregels — BORVAT" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: SellerOrders,
});

function SellerOrders() {
  const { stage } = Route.useSearch();
  const actor = useVerifiedBuyer();
  if (!actor.id)
    return (
      <p role="status" className="p-6">
        {actor.phase === "loading"
          ? "Account controleren…"
          : "Je account kon niet worden gecontroleerd."}
      </p>
    );
  return <Inbox key={actor.id + (stage ?? "all")} owner={actor.id} initial={stage} />;
}
const stamp = new Intl.DateTimeFormat("nl-NL", {
  timeZone: "Europe/Amsterdam",
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const tabs = { all: "Alles", ...STATUS_LABEL, new: "Nieuw" };
type View = keyof typeof tabs;

function Inbox({ owner, initial }: { owner: string; initial?: OrderStatus }) {
  const [view, setView] = useState<View>(initial ?? "all");
  const [page, go] = useState(1);
  const [revision, load] = useState(0);
  const [open, choose] = useState<string | null>(null);
  const [notice, announce] = useState("");
  const [column, setColumn] = useState<keyof OrderLookup>("order_number");
  const [input, type] = useState("");
  const [search, apply] = useState<OrderLookup>({});
  const [problem, showProblem] = useState("");
  const [pending, lock] = useState(false);
  const busy = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const q = useQuery({
    queryKey: ["seller-queue", owner, view, page, revision],
    queryFn: () =>
      sellerQueue(supabase, owner, { ...search, page, ...(view !== "all" && { status: view }) }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  function navigate(next: View, number = 1, text = "") {
    choose(null);
    announce(text);
    setView(next);
    go(number);
    load((r) => r + 1);
    if (text || number !== page) heading.current?.focus();
  }
  async function submit(action: Transition) {
    if (busy.current) return;
    busy.current = true;
    lock(true);
    try {
      const actor = await supabase.auth.getUser();
      if (actor.error || actor.data.user?.id !== owner) throw Error("changed");
      const result = await updateOrderItemStatus({ data: action });
      if (!result || result.id !== action.itemId || result.status !== action.status)
        throw Error("unconfirmed");
      const count = q.data?.lines.length ?? 0;
      navigate(
        view,
        view !== "all" && count === 1 && page > 1 ? page - 1 : page,
        action.status === "processing"
          ? "De bestelregel staat nu in verwerking."
          : "De verzending is vastgelegd. De ontvangst door de klant is nog niet bevestigd.",
      );
    } catch {
      announce(
        "De wijziging is niet bevestigd. Controleer de actuele status met Vernieuwen voordat je opnieuw probeert.",
      );
    } finally {
      lock(false);
      busy.current = false;
    }
  }
  return (
    <div lang="nl" className="mx-auto max-w-4xl space-y-4 px-4 py-6 text-sm">
      <Link
        to="/seller/dashboard"
        className="inline-flex items-center gap-1 font-semibold text-brand underline underline-offset-4"
      >
        <ArrowLeft size={16} aria-hidden />
        Werkoverzicht
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold tracking-tight" tabIndex={-1} ref={heading}>
          Bestelregels
        </h1>
        <Button
          variant="outline"
          type="button"
          className="min-h-11 rounded-xl"
          onClick={() => navigate(view, page)}
          disabled={pending || q.isFetching}
        >
          <RefreshCw aria-hidden size={16} /> Vernieuwen
        </Button>
      </div>
      <p>
        Per regel zie je de status en het bedrag aan artikelen voor dit account. Eén order kan
        meerdere regels bevatten.
      </p>
      <form
        role="search"
        aria-label="Bestelregels zoeken"
        onSubmit={(e) => {
          e.preventDefault();
          const filter = orderLookup(column, input);
          if (!filter) {
            showProblem(
              column === "tracking_code"
                ? "Gebruik de volledige verzendcode zonder contactgegevens."
                : "Vul de acht tekens van het ordernummer of het volledige nummer in.",
            );
            return;
          }
          showProblem("");
          apply(filter);
          navigate("all");
        }}
        className="space-y-2"
      >
        <div className="flex flex-wrap gap-2">
          <select
            className="min-h-11 rounded-xl border border-input bg-card px-3"
            aria-label="Zoeken op"
            disabled={pending}
            value={column}
            onChange={(e) => {
              setColumn(
                e.currentTarget.value === "tracking_code" ? "tracking_code" : "order_number",
              );
              type("");
              showProblem("");
            }}
          >
            <option value="order_number">Ordernummer</option>
            <option value="tracking_code">Verzendcode</option>
          </select>
          <input
            className="min-h-11 min-w-32 flex-1 rounded-xl border border-input px-3"
            aria-label="Zoekwaarde"
            disabled={pending}
            autoComplete="off"
            maxLength={48}
            dir="ltr"
            value={input}
            onChange={(e) => type(e.currentTarget.value)}
            placeholder={
              column === "order_number" ? "8 tekens of volledig nummer" : "Volledige verzendcode"
            }
          />
          <Button type="submit" className="min-h-11 rounded-xl" disabled={pending}>
            Zoeken
          </Button>
        </div>
        {problem && (
          <p role="alert" className="font-semibold">
            {problem}
          </p>
        )}
        {(search.order_number || search.tracking_code) && (
          <button
            disabled={pending}
            type="button"
            className="font-bold text-brand underline [overflow-wrap:anywhere]"
            onClick={() => {
              type("");
              apply({});
              showProblem("");
              navigate("all");
            }}
          >
            Zoekfilter wissen · <bdi dir="ltr">{search.order_number ?? search.tracking_code}</bdi>
          </button>
        )}
      </form>
      <div role="group" aria-label="Status filteren" className="flex flex-wrap gap-2">
        {(Object.keys(tabs) as View[]).map((k) => (
          <Button
            key={k}
            className="min-h-10 rounded-xl px-3"
            type="button"
            aria-pressed={view === k}
            variant={view === k ? "default" : "outline"}
            onClick={() => navigate(k)}
            disabled={pending}
          >
            {tabs[k]}
          </Button>
        ))}
      </div>
      <div role="status" aria-live="polite">
        {notice && (
          <p data-testid="order-response" className="rounded-xl bg-muted p-3 font-semibold">
            {notice}
          </p>
        )}
      </div>
      {q.isPending ? (
        <p role="status">Bestelregels ophalen…</p>
      ) : q.isError ? (
        <p role="alert" className="rounded-xl bg-muted p-4">
          We kunnen de bestelregels voor dit account niet controleren. Kies Vernieuwen of controleer
          je verkopersaccount.
        </p>
      ) : (
        <>
          <p className="text-muted-foreground" data-testid="order-count">
            {q.data.total === 1 ? "1 bestelregel" : q.data.total + " bestelregels"} · Pagina {page}
          </p>
          {!q.data.lines.length ? (
            <p className="rounded-2xl border border-dashed border-border p-6">
              Geen bestelregels in deze selectie.
            </p>
          ) : (
            <div className="space-y-3">
              {q.data.lines.map((row) => (
                <article
                  key={row.id}
                  data-testid={"seller-line-" + row.id}
                  className="rounded-2xl border border-border bg-card p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-medium text-muted-foreground">
                      Order{" "}
                      <bdi dir="ltr" className="font-bold text-foreground">
                        {row.order_id.slice(0, 8).toUpperCase()}
                      </bdi>{" "}
                      · Bijgewerkt{" "}
                      <time dateTime={row.updated_at}>
                        {stamp.format(new Date(row.updated_at))}
                      </time>
                    </div>
                    <span className="rounded-full bg-brand/10 px-2.5 py-1 text-xs font-bold text-brand">
                      {tabs[row.status]}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 basis-52">
                      <h2 className="text-base font-bold [overflow-wrap:anywhere]">{row.title}</h2>
                      <p>
                        {row.quantity} × {formatEur(row.price_cents)} ·{" "}
                        <strong>{formatEur(row.quantity * row.price_cents)}</strong>
                      </p>
                    </div>
                    {row.status === "new" || row.status === "processing"
                      ? open !== row.id && (
                          <Button
                            type="button"
                            className="min-h-11 rounded-xl"
                            disabled={pending}
                            onClick={() => {
                              choose(row.id);
                              announce("");
                            }}
                          >
                            {row.status === "new" ? (
                              "Verwerking starten"
                            ) : (
                              <>
                                <Truck size={16} aria-hidden />
                                Verzending invoeren
                              </>
                            )}
                          </Button>
                        )
                      : null}
                  </div>
                  <details className="mt-2 text-xs">
                    <summary className="cursor-pointer font-semibold text-brand underline">
                      Volledige nummers
                    </summary>
                    <dl className="mt-2 grid gap-1 [overflow-wrap:anywhere]">
                      <dt>Order</dt>
                      <dd>
                        <bdi dir="ltr">{row.order_id}</bdi>
                      </dd>
                      <dt>Bestelregel</dt>
                      <dd>
                        <bdi dir="ltr">{row.id}</bdi>
                      </dd>
                    </dl>
                  </details>
                  {row.tracking_code && (
                    <p className="mt-2 [overflow-wrap:anywhere]">
                      {row.tracking_carrier || "Verzendcode"} ·{" "}
                      <bdi dir="ltr">{row.tracking_code}</bdi>{" "}
                      {row.tracking_url && (
                        <a
                          href={row.tracking_url}
                          className="font-bold text-brand underline"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Naar vervoerder
                        </a>
                      )}
                    </p>
                  )}
                  {open === row.id && (
                    <Step
                      row={row}
                      pending={pending}
                      submit={submit}
                      close={() => {
                        choose(null);
                        announce("");
                      }}
                    />
                  )}
                </article>
              ))}
            </div>
          )}
          {(page > 1 || q.data.more) && (
            <div className="flex items-center justify-between gap-2">
              <Button
                disabled={pending || page === 1}
                variant="outline"
                onClick={() => navigate(view, page - 1)}
              >
                <ChevronLeft aria-hidden />
                Vorige
              </Button>
              <Button
                disabled={pending || !q.data.more}
                variant="outline"
                onClick={() => navigate(view, page + 1)}
              >
                Volgende
                <ChevronRight aria-hidden />
              </Button>
            </div>
          )}
        </>
      )}
      <p className="rounded-xl bg-muted p-4 leading-relaxed">
        De verzendstatus van een regel bepaalt geen uitbetaling. Hiervoor is per pakket bewijs nodig
        van de werkelijke ontvangst door de klant.
      </p>
    </div>
  );
}

function Step({
  row,
  pending,
  submit,
  close,
}: {
  row: SellerLine;
  pending: boolean;
  submit: (v: Transition) => void;
  close: () => void;
}) {
  const shipping = row.status === "processing";
  const [carrier, select] = useState("");
  const [code, type] = useState("");
  const [review, check] = useState<Transition | null>(null);
  const [error, warn] = useState("");
  const next = () =>
    readTransition({
      itemId: row.id,
      status: shipping ? "shipped" : "processing",
      expectedUpdatedAt: row.updated_at,
      ...(shipping && { tracking: { carrier, code } }),
    });
  const prepare = () => {
    try {
      check(next());
      warn("");
    } catch {
      warn(
        "Kies een vervoerder en controleer de verzendcode. Gebruik geen link of contactgegevens.",
      );
    }
  };
  return (
    <div className="mt-4 rounded-xl bg-muted p-4">
      {shipping && !review ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            prepare();
          }}
        >
          <p>
            Vul de gegevens van het pakket voor deze regel in. Hiermee koop je geen verzendetiket.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="font-semibold">
              Vervoerder
              <select
                value={carrier}
                onChange={(e) => select(e.target.value)}
                className="mt-1 block min-h-11 w-full rounded-lg border border-input bg-card px-3 font-normal"
              >
                <option value="">Kies een vervoerder</option>
                {carriers.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="min-w-0 font-semibold">
              Verzendcode
              <input
                dir="ltr"
                autoComplete="off"
                maxLength={48}
                className="mt-1 block min-h-11 w-full rounded-lg border border-input bg-card px-3 font-normal"
                value={code}
                onChange={(e) => type(e.target.value)}
              />
            </label>
          </div>
          {error && (
            <p role="alert" className="mt-2 font-semibold">
              {error}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="submit" className="min-h-11">
              Gegevens controleren
            </Button>
            <Button type="button" variant="outline" onClick={close}>
              Sluiten
            </Button>
          </div>
        </form>
      ) : (
        <>
          <p className="font-bold">
            {shipping
              ? "Is dit pakket overgedragen aan de vervoerder?"
              : "Deze regel in verwerking nemen?"}
          </p>
          {review?.tracking && (
            <p className="mt-1 [overflow-wrap:anywhere]">
              {review.tracking.carrier} · <bdi dir="ltr">{review.tracking.code}</bdi>
            </p>
          )}
          <p className="mt-1">
            {shipping
              ? "Bevestig alleen als je het pakket al hebt afgegeven."
              : "De status verandert van nieuw naar in verwerking."}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              className="min-h-11 whitespace-normal"
              disabled={pending}
              onClick={() => submit(review ?? next())}
            >
              {pending ? "Bezig…" : shipping ? "Overdracht bevestigen" : "Verwerking bevestigen"}
            </Button>
            {review && (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => check(null)}
              >
                Aanpassen
              </Button>
            )}
            <Button type="button" variant="outline" disabled={pending} onClick={close}>
              Sluiten
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
