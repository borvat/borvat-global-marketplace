import { useStoreMarket } from "@/hooks/use-store-market";
import { browseLabels } from "@/lib/catalog/store-browse";
import { catalogueHeader } from "@/lib/navigation-surfaces";
import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, RefreshCw, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { comparison, featureRows, type Compared } from "@/lib/catalog/browse";
import type { Choices } from "@/hooks/use-public-catalogue";
import { storeMoney } from "@/lib/catalog/store-market";
import { ProductThumbnail } from "./catalogue-photo";
import { Button } from "./ui/button";

const button = "min-h-11 h-auto rounded-xl whitespace-normal text-sm font-bold";
export function ChoiceBar({ choices }: { choices: Choices }) {
  const market = useStoreMarket(),
    ui = browseLabels[market.language];

  const { list, toggle, clear } = choices;
  const header = useRouterState({ select: (s) => catalogueHeader(s.location.pathname) });
  const client = useQueryClient();
  const [open, show] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  if (!list.length) return null;
  return (
    <div
      className={`sticky ${header === "desktop" ? "top-1 md:top-[6.75rem]" : "top-[6.75rem]"} z-20 rounded-2xl border border-primary/30 bg-card px-2 py-2 shadow-lg sm:px-4`}
      aria-label={ui.myComparison}
      role="region"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="px-1 text-sm font-semibold">
          <span className="sr-only">{ui.chosen} </span>
          {list.length} {ui.of} 3
        </p>
        <div className="hidden min-w-0 flex-1 items-center gap-2 lg:flex">
          {list.map((item) => (
            <button
              type="button"
              className="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-xl bg-muted px-3 text-sm hover:bg-accent"
              key={item.id}
              onClick={() => toggle(item)}
              aria-label={ui.remove.replace("{title}", () => item.title)}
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
            {ui.compare}
          </Button>
          <Button
            className="min-h-11 min-w-11 rounded-xl"
            type="button"
            variant="ghost"
            size="icon"
            aria-label={ui.clear}
            onClick={clear}
          >
            <X aria-hidden />
          </Button>
        </div>
      </div>
      <details className="mt-1 lg:hidden">
        <summary className="cursor-pointer rounded-lg px-1 py-1 text-sm font-semibold text-brand">
          {ui.adjust}
        </summary>
        <div className="max-h-44 overflow-y-auto">
          {list.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => toggle(item)}
              className="flex min-h-11 w-full items-center justify-between gap-2 border-t px-1 text-start text-sm"
              aria-label={ui.remove.replace("{title}", () => item.title)}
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
  const market = useStoreMarket(),
    ui = browseLabels[market.language];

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
          {ui.compareTitle}
        </h2>
        <Button
          className="min-h-11 min-w-11 rounded-full"
          variant="outline"
          aria-label={ui.close}
          type="button"
          size="icon"
          onClick={dismiss}
        >
          <X aria-hidden />
        </Button>
      </div>
      <div className="space-y-4 px-2 py-4 text-sm min-[360px]:px-4">
        <p>{ui.pending}</p>
        {q.isFetching ? (
          <p role="status">{ui.checking}</p>
        ) : q.isError || !q.data ? (
          <p role="alert">{ui.compareError}</p>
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
          {ui.refresh}
        </Button>
      </div>
    </dialog>
  );
}

function ComparisonTable({ result }: { result: Compared }) {
  const market = useStoreMarket(),
    ui = browseLabels[market.language];

  const [different, filter] = useState(false);
  const rows = featureRows(result, different);
  const brand = result.map((r) => r.item?.brand ?? null);
  const traits = [
    ...(!brand.some(Boolean) ||
    (different && new Set(brand.filter((_, i) => !!result[i].item)).size < 2)
      ? []
      : [{ key: "brand", name: ui.brand, values: brand }]),
    ...rows.map((r) => ({ ...r, key: "feature:" + r.name })),
  ];
  const changed = result.some((r) => r.priceChanged || r.availabilityChanged || !r.item);
  return (
    <>
      {changed && (
        <p role="status" className="rounded-xl bg-accent px-3 py-2 font-semibold">
          {ui.changedHint}
        </p>
      )}
      <label className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
        <input
          type="checkbox"
          className="size-5 shrink-0"
          checked={different}
          onChange={(e) => filter(e.target.checked)}
        />
        {ui.differences}
      </label>
      {result.length > 2 && <p className="text-xs text-muted-foreground md:hidden">{ui.swipe}</p>}
      <div
        role="region"
        aria-label={ui.table}
        tabIndex={0}
        className="scroll-ps-24 overflow-x-auto overscroll-x-contain rounded-xl border focus-visible:ring-2 focus-visible:ring-primary sm:scroll-ps-28"
      >
        <table
          className="w-full table-fixed border-separate border-spacing-0 text-start text-sm [&_th:first-child]:sticky [&_th:first-child]:start-0 [&_th:first-child]:z-[1] max-sm:[&_td]:p-2 max-sm:[&_th]:p-2 [&_tbody_td]:border-b [&_tbody_th]:border-b"
          style={{ minWidth: result.length === 2 ? "15rem" : 92 + result.length * 120 }}
        >
          <caption className="sr-only">{ui.caption}</caption>
          <thead>
            <tr>
              <th
                scope="col"
                className="w-[5.25rem] border-b bg-muted p-3 font-semibold [overflow-wrap:anywhere] min-[380px]:w-[5.75rem] sm:w-28"
              >
                {ui.product}
              </th>
              {result.map(({ before, item }) => (
                <th
                  key={before.id}
                  scope="col"
                  className="border-b border-s p-3 align-top font-bold [overflow-wrap:anywhere]"
                >
                  {item ? (
                    <Link
                      className="group flex flex-col gap-2 text-brand underline underline-offset-2 [&>span]:max-w-full"
                      to="/product/$id"
                      params={{ id: item.id }}
                    >
                      <ProductThumbnail small seller={item.seller_id} src={item.image_url} />
                      {item.title}
                    </Link>
                  ) : (
                    <>
                      {before.title}
                      <span className="mt-2 block text-sm font-medium">{ui.notAvailable}</span>
                    </>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="[&_td]:border-s [&_td]:px-3 [&_td]:py-3 [&_td]:align-top [&_td]:[overflow-wrap:anywhere] [&_th]:bg-muted [&_th]:px-3 [&_th]:py-3 [&_th]:font-semibold [&_th]:[overflow-wrap:anywhere] [&_tr]:border-b">
            <tr>
              <th scope="row">{ui.price}</th>
              {result.map(({ before, item, priceChanged }) => (
                <td key={before.id}>
                  {item ? (
                    <>
                      <strong className="text-base tabular-nums">
                        {storeMoney(item.price_cents, market)}
                      </strong>
                      {priceChanged && (
                        <span className="block font-semibold text-brand">
                          {ui.before} {storeMoney(before.price_cents, market)}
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
              <th scope="row">{ui.stockTitle}</th>
              {result.map(({ before, item, availabilityChanged }) => (
                <td key={before.id}>
                  {item ? (item.stock > 0 ? ui.available : ui.soldOut) : "—"}
                  {availabilityChanged && (
                    <strong className="block text-brand">{ui.updated}</strong>
                  )}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">{ui.seller}</th>
              {result.map(({ before, item }) => (
                <td key={before.id}>
                  <bdi>{item?.seller_name ?? "—"}</bdi>
                </td>
              ))}
            </tr>
            {traits.map((r) => (
              <tr key={r.key}>
                <th scope="row">{r.name}</th>
                {r.values.map((v, i) => (
                  <td key={result[i].before.id}>
                    <bdi>{v ?? "—"}</bdi>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!traits.length && <p>{different ? ui.same : ui.noTraits}</p>}
      <p className="text-xs text-muted-foreground">{ui.dash}</p>
    </>
  );
}
