import { catalogueHeader } from "@/lib/navigation-surfaces";
import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, RefreshCw, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { comparison, featureRows, type Compared } from "@/lib/catalog/browse";
import type { Choices } from "@/hooks/use-public-catalogue";
import { formatEur } from "@/lib/format";
import { ProductThumbnail } from "./catalogue-photo";
import { Button } from "./ui/button";

const button = "min-h-11 h-auto rounded-xl whitespace-normal text-sm font-bold";
export function ChoiceBar({ choices }: { choices: Choices }) {
  const { list, toggle, clear } = choices;
  const header = useRouterState({ select: (s) => catalogueHeader(s.location.pathname) });
  const client = useQueryClient();
  const [open, show] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  if (!list.length) return null;
  return (
    <div
      className={`sticky ${header === "desktop" ? "top-1 md:top-[6.5rem]" : "top-[6.5rem]"} z-20 rounded-2xl border border-primary/30 bg-card px-2 py-2 shadow-lg sm:px-4`}
      aria-label="Mijn vergelijking"
      role="region"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="px-1 text-sm font-semibold">
          <span className="sr-only">Gekozen producten </span>
          {list.length} van 3
        </p>
        <div className="hidden min-w-0 flex-1 items-center gap-2 lg:flex">
          {list.map((item) => (
            <button
              type="button"
              className="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-xl bg-muted px-3 text-sm hover:bg-accent"
              key={item.id}
              onClick={() => toggle(item)}
              aria-label={"Verwijder " + item.title + " uit vergelijking"}
            >
              <span className="truncate">{item.title}</span>
              <X size={15} aria-hidden className="shrink-0" />
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <Button
            ref={trigger}
            className={button + " px-2.5 sm:px-5"}
            type="button"
            disabled={list.length < 2}
            onClick={() => show(true)}
            aria-haspopup="dialog"
          >
            <ArrowLeftRight aria-hidden className="hidden sm:block" />
            Vergelijk
          </Button>
          <Button
            className="min-h-11 min-w-11 rounded-xl"
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Vergelijking wissen"
            onClick={clear}
          >
            <X aria-hidden />
          </Button>
        </div>
      </div>
      <details className="mt-1 lg:hidden">
        <summary className="cursor-pointer rounded-lg px-1 py-1 text-sm font-semibold text-brand">
          Keuze aanpassen
        </summary>
        <div className="max-h-44 overflow-y-auto">
          {list.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => toggle(item)}
              className="flex min-h-11 w-full items-center justify-between gap-2 border-t px-1 text-left text-sm"
              aria-label={"Verwijder " + item.title + " uit vergelijking"}
            >
              <span className="line-clamp-2 [overflow-wrap:anywhere]">{item.title}</span>
              <X aria-hidden size={16} className="shrink-0" />
            </button>
          ))}
        </div>
      </details>
      {open && list.length >= 2 && (
        <Comparison
          choices={choices}
          close={() => {
            show(false);
            void client.resetQueries({ queryKey: ["public-grid"] });
            trigger.current?.focus();
          }}
        />
      )}
    </div>
  );
}
function Comparison({ choices, close }: { choices: Choices; close: () => void }) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [revision, refresh] = useState(0);
  function dismiss() {
    // Release native modality before focusing the button that opened it.
    dialog.current?.close();
    close();
  }
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    return () => node?.close();
  }, []);
  const q = useQuery({
    queryKey: ["public-comparison", choices.scope, choices.list, revision],
    queryFn: () => comparison(supabase, choices.list),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: true,
  });
  return (
    <dialog
      ref={dialog}
      aria-labelledby={title}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      className="fixed inset-0 m-auto max-h-[92dvh] w-[calc(100%-1rem)] max-w-4xl overflow-auto overscroll-contain rounded-2xl border bg-card p-0 text-foreground shadow-2xl backdrop:bg-slate-950/60"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b bg-card px-4 py-2">
        <h2 className="text-xl font-extrabold tracking-tight" id={title}>
          Producten vergelijken
        </h2>
        <Button
          className="min-h-11 min-w-11 rounded-full"
          variant="outline"
          aria-label="Vergelijking sluiten"
          type="button"
          size="icon"
          onClick={dismiss}
        >
          <X aria-hidden />
        </Button>
      </div>
      <div className="space-y-4 p-4 text-sm">
        <p>Je ziet de artikelprijzen. Bezorgkosten en bezorgdatum zijn nog niet bevestigd.</p>
        {q.isFetching ? (
          <p role="status">Prijzen en voorraad controleren…</p>
        ) : q.isError || !q.data ? (
          <p role="alert">Vergelijken lukt nu niet. Controleer de producten opnieuw.</p>
        ) : (
          <ComparisonTable result={q.data} />
        )}
        <Button
          className={button}
          type="button"
          variant="outline"
          onClick={() => refresh((r) => r + 1)}
          disabled={q.isFetching}
        >
          <RefreshCw aria-hidden />
          Gegevens vernieuwen
        </Button>
      </div>
    </dialog>
  );
}

function ComparisonTable({ result }: { result: Compared }) {
  const [different, filter] = useState(false);
  const rows = featureRows(result, different);
  const brand = result.map((r) => r.item?.brand ?? null);
  const traits = [
    ...(!brand.some(Boolean) ||
    (different && new Set(brand.filter((_, i) => !!result[i].item)).size < 2)
      ? []
      : [{ name: "Merk", values: brand }]),
    ...rows,
  ];
  const changed = result.some((r) => r.priceChanged || r.availabilityChanged || !r.item);
  return (
    <>
      {changed && (
        <p role="status" className="rounded-xl bg-accent px-3 py-2 font-semibold">
          Je selectie is gewijzigd. Controleer de actuele gegevens.
        </p>
      )}
      <label className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
        <input
          type="checkbox"
          className="size-5 shrink-0"
          checked={different}
          onChange={(e) => filter(e.target.checked)}
        />
        Alleen afwijkende kenmerken
      </label>
      <p className="text-xs text-muted-foreground md:hidden">
        Veeg opzij voor de andere producten.
      </p>
      <div
        role="region"
        aria-label="Vergelijkingstabel"
        tabIndex={0}
        className="scroll-ps-24 overflow-x-auto overscroll-x-contain rounded-xl border focus-visible:ring-2 focus-visible:ring-primary sm:scroll-ps-28"
      >
        <table
          className="w-full table-fixed border-separate border-spacing-0 text-left text-sm [&_th:first-child]:sticky [&_th:first-child]:left-0 [&_th:first-child]:z-[1] max-sm:[&_td]:p-2 max-sm:[&_th]:p-2 [&_tbody_td]:border-b [&_tbody_th]:border-b"
          style={{ minWidth: 92 + result.length * 120 }}
        >
          <caption className="sr-only">
            Prijzen, verkopers, beschikbaarheid en kenmerken per artikel
          </caption>
          <thead>
            <tr>
              <th scope="col" className="w-[5.75rem] border-b bg-muted p-3 font-semibold sm:w-28">
                Product
              </th>
              {result.map(({ before, item }) => (
                <th
                  key={before.id}
                  scope="col"
                  className="border-b border-l p-3 align-top font-bold [overflow-wrap:anywhere]"
                >
                  {item ? (
                    <Link
                      className="group flex flex-col gap-2 text-brand underline underline-offset-2"
                      to="/product/$id"
                      params={{ id: item.id }}
                    >
                      <ProductThumbnail small seller={item.seller_id} src={item.image_url} />
                      {item.title}
                    </Link>
                  ) : (
                    <>
                      {before.title}
                      <span className="mt-2 block text-sm font-medium">
                        Niet meer beschikbaar voor deze keuze
                      </span>
                    </>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="[&_td]:border-l [&_td]:px-3 [&_td]:py-3 [&_td]:align-top [&_td]:[overflow-wrap:anywhere] [&_th]:bg-muted [&_th]:px-3 [&_th]:py-3 [&_th]:font-semibold [&_th]:[overflow-wrap:anywhere] [&_tr]:border-b">
            <tr>
              <th scope="row">Prijs</th>
              {result.map(({ before, item, priceChanged }) => (
                <td key={before.id}>
                  {item ? (
                    <>
                      <strong className="text-base tabular-nums">
                        {formatEur(item.price_cents)}
                      </strong>
                      {priceChanged && (
                        <span className="block font-semibold text-brand">
                          Bij selectie {formatEur(before.price_cents)}
                        </span>
                      )}
                    </>
                  ) : (
                    "—"
                  )}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">Voorraad</th>
              {result.map(({ before, item, availabilityChanged }) => (
                <td key={before.id}>
                  {item ? (item.stock > 0 ? "Op voorraad" : "Uitverkocht") : "—"}
                  {availabilityChanged && <strong className="block text-brand">Gewijzigd</strong>}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">Verkoper</th>
              {result.map(({ before, item }) => (
                <td key={before.id}>{item?.seller_name ?? "—"}</td>
              ))}
            </tr>
            {traits.map((r) => (
              <tr key={r.name}>
                <th scope="row">{r.name}</th>
                {r.values.map((v, i) => (
                  <td key={result[i].before.id}>{v ?? "—"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!traits.length && (
        <p>
          {different
            ? "Geen verschillen in de beschikbare kenmerken."
            : "Geen aanvullende kenmerken beschikbaar."}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Een streepje betekent dat de informatie ontbreekt. Controleer de verpakking en uitvoering op
        de productpagina.
      </p>
    </>
  );
}
