import { useId, useMemo, useRef, useState } from "react";
import { Link, useHydrated } from "@tanstack/react-router";
import { ArrowRight, ChevronRight, LayoutGrid, Search, X } from "lucide-react";
import { useStoreMarket } from "@/hooks/use-store-market";
import { department } from "@/lib/catalog/store-departments";
import { directoryLabels } from "@/lib/catalog/store-directory";
import type { useCategories } from "@/hooks/use-public-catalogue";

const size = 18;
const key = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim();
const control =
  "min-h-11 rounded-xl border border-slate-400 px-3 text-sm font-bold text-brand hover:bg-slate-100 disabled:text-slate-500";

export function CategoryDirectory({
  catalog,
  onLanding = false,
}: {
  catalog: ReturnType<typeof useCategories>;
  onLanding?: boolean;
}) {
  const market = useStoreMarket(),
    ui = directoryLabels[market.language];
  const interactive = useHydrated();
  const title = useId();
  const button = useRef<HTMLButtonElement>(null),
    modal = useRef<HTMLDialogElement>(null),
    field = useRef<HTMLInputElement>(null);
  const [term, type] = useState("");
  const [page, go] = useState(0);
  const [opened, toggle] = useState(false);
  const index = useMemo(
    () =>
      !opened || !catalog.isSuccess
        ? []
        : catalog.data.map((c) => {
            const name = department(market, c);
            return { id: c.id, slug: c.slug, name, key: key(name) };
          }),
    [opened, catalog.isSuccess, catalog.data, market],
  );
  const match = key(term);
  const results = match ? index.filter((c) => c.key.includes(match)) : index;
  const last = Math.max(0, Math.ceil(results.length / size) - 1);
  const current = Math.min(page, last),
    at = current * size;
  const update = (value: string) => {
    type(value);
    go(0);
  };
  const select = (index: number) => {
    go(index);
    modal.current?.scrollTo(0, 0);
    field.current?.focus({ preventScroll: true });
  };
  const close = () => modal.current?.close();
  const show = () => {
    toggle(true);
    modal.current?.showModal();
    modal.current?.scrollTo(0, 0);
    field.current?.focus({ preventScroll: true });
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={ui.open}
        title={ui.open}
        data-testid={onLanding ? "home-directory" : "category-directory"}
        className={
          onLanding
            ? "inline-flex min-h-11 items-center gap-2 text-sm font-bold text-brand underline underline-offset-4"
            : "inline-flex min-h-11 min-w-10 shrink-0 items-center justify-center gap-2 rounded-lg px-1 text-sm font-bold hover:bg-white/10 min-[460px]:px-2"
        }
        aria-haspopup="dialog"
        disabled={!interactive}
        onClick={show}
      >
        {onLanding ? (
          <>
            {ui.open} <ArrowRight className="rtl:rotate-180" size={16} aria-hidden />
          </>
        ) : (
          <>
            <LayoutGrid aria-hidden className="size-[18px]" />
            <span className="hidden min-[460px]:inline">{ui.name}</span>
          </>
        )}
      </button>
      <dialog
        ref={modal}
        aria-labelledby={title}
        className="m-auto max-h-[88dvh] w-full max-w-[min(96vw,48rem)] overflow-auto overscroll-contain scroll-pt-36 rounded-2xl bg-background text-foreground shadow-2xl backdrop:bg-slate-950/50"
        onClose={() => {
          toggle(false);
          update("");
          button.current?.focus({ preventScroll: true });
        }}
      >
        <div className="sticky top-0 z-10 rounded-t-2xl border-b bg-background px-4 pb-4 pt-2 sm:px-6 sm:pt-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-xl font-extrabold text-brand" id={title}>
              <LayoutGrid className="size-5" aria-hidden />
              {ui.name}
            </h2>
            <button
              onClick={close}
              type="button"
              aria-label={ui.close}
              className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted hover:bg-slate-200"
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <label className="relative block">
            <span className="sr-only">{ui.search}</span>
            <Search
              size={18}
              aria-hidden
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-brand"
            />
            <input
              disabled={!interactive}
              value={term}
              type="search"
              autoComplete="off"
              maxLength={150}
              data-testid={onLanding ? "find-home-category" : "find-category"}
              placeholder={ui.search}
              ref={field}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  close();
                }
              }}
              onChange={(e) => update(e.currentTarget.value)}
              className="min-h-12 w-full rounded-xl border border-slate-400 pe-2 ps-10 text-base text-slate-950 outline-offset-2 placeholder:text-slate-600 focus-visible:outline-2 focus-visible:outline-brand"
            />
          </label>
        </div>
        <div className="space-y-3 px-4 pb-5 pt-4 sm:px-6">
          {catalog.isError ? (
            <div role="alert" className="space-y-3">
              <p>{ui.error}</p>
              <button type="button" className={control} onClick={() => void catalog.refetch()}>
                {ui.retry}
              </button>
            </div>
          ) : catalog.isPending ? (
            <p role="status">{ui.loading}</p>
          ) : !index.length ? (
            <p role="status">{ui.empty}</p>
          ) : !results.length ? (
            <>
              <p role="status">{ui.none}</p>
              <button
                type="button"
                className={control}
                onClick={() => {
                  update("");
                  field.current?.focus();
                }}
              >
                {ui.reset}
              </button>
            </>
          ) : (
            <>
              <p className="text-sm font-bold text-muted-foreground" role="status">
                {ui.name}{" "}
                <bdi dir="ltr" className="ms-1 inline-block tabular-nums">
                  {at + 1}–{Math.min(at + size, results.length)} / {results.length}
                </bdi>
              </p>
              <ul className="grid gap-2 min-[450px]:grid-cols-2 md:grid-cols-3">
                {results.slice(at, at + size).map((c) => (
                  <li key={c.id} className="min-w-0">
                    <Link
                      to="/c/$slug"
                      params={{ slug: c.slug }}
                      onClick={(e) => {
                        if (!e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && e.button === 0)
                          close();
                      }}
                      className="flex h-full min-h-12 items-center justify-between gap-2 rounded-xl bg-muted/60 px-3 py-2 text-start text-sm font-bold text-brand [overflow-wrap:anywhere] hover:bg-accent-yellow/25 focus-visible:relative focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-brand"
                    >
                      <bdi>{c.name}</bdi>
                      <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
                    </Link>
                  </li>
                ))}
              </ul>
              {last > 0 && (
                <nav
                  aria-label={ui.list}
                  className="flex flex-wrap items-center justify-between gap-2"
                >
                  <button
                    className={control}
                    type="button"
                    disabled={!current}
                    onClick={() => select(current - 1)}
                  >
                    {ui.previous}
                  </button>
                  <bdi className="text-sm font-bold tabular-nums" dir="ltr">
                    {current + 1} / {last + 1}
                  </bdi>
                  <button
                    className={control}
                    type="button"
                    disabled={current >= last}
                    onClick={() => select(current + 1)}
                  >
                    {ui.next}
                  </button>
                </nav>
              )}
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
