import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  RotateCcw,
  SlidersHorizontal,
  ChevronDown,
} from "lucide-react";
import { useEffect, useRef, useState, useId } from "react";
import { useCategories, useChoices, usePage, type Choices } from "@/hooks/use-public-catalogue";
import {
  budgets,
  type BrowseItem,
  type BrowseSearch,
  type Category,
  type Order,
} from "@/lib/catalog/browse";
import { ProductCard } from "./product-card";
import { ChoiceBar } from "./compare-catalogue";
import { Button } from "./ui/button";

const button = "min-h-11 h-auto rounded-xl whitespace-normal text-sm font-bold";
const select =
  "block h-11 w-full min-w-0 max-w-full rounded-xl border border-input bg-card px-2 text-base font-normal text-foreground focus-visible:ring-2 focus-visible:ring-primary";
const all =
  "inline-flex min-h-11 items-center gap-2 text-sm font-bold text-brand underline underline-offset-4";

export function RetryCatalogue({ what, retry }: { what: string; retry: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted p-4">
      <p role="alert" className="text-sm">
        {what} laden lukt nu niet.
      </p>
      <Button variant="outline" type="button" className={button} onClick={retry}>
        <RotateCcw aria-hidden />
        Opnieuw proberen
      </Button>
    </div>
  );
}

function Prices() {
  return (
    <p className="text-sm text-muted-foreground">
      Artikelprijzen zijn exclusief eventuele bezorgkosten.
    </p>
  );
}
export function ChoiceToggle({ item, choices }: { item: BrowseItem; choices: Choices }) {
  const chosen = choices.list.some((c) => c.id === item.id);
  const disabled = !choices.allowed || (!chosen && choices.list.length >= 3);
  return (
    <label
      className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-sm font-semibold ${chosen ? "bg-accent text-brand" : disabled ? "cursor-default text-muted-foreground" : "hover:bg-muted"}`}
    >
      <input
        type="checkbox"
        className="size-[1.125rem] shrink-0 accent-brand"
        checked={chosen}
        disabled={disabled}
        onChange={() => choices.toggle(item)}
      />
      <span>
        Vergelijk<span className="sr-only"> {item.title}</span>
      </span>
    </label>
  );
}
export function Grid({ items, choices }: { items: BrowseItem[]; choices: Choices }) {
  return (
    <>
      {!choices.allowed && (
        <p role="status" className="text-sm">
          Vergelijken is nu niet beschikbaar.
        </p>
      )}
      <div
        className={`grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 ${items.length === 4 ? "xl:grid-cols-4" : items.length === 5 ? "xl:grid-cols-5" : "xl:grid-cols-6"}`}
      >
        {items.map((item) => (
          <div
            key={item.id}
            className="flex min-w-0 flex-col [&_a]:scroll-mt-56 [&_button]:scroll-mt-56 [&_input]:scroll-mt-56"
          >
            <ProductCard p={item} />
            <ChoiceToggle item={item} choices={choices} />
          </div>
        ))}
      </div>
    </>
  );
}
function Empty() {
  return (
    <div className="rounded-2xl bg-muted p-6">
      <p role="status" className="font-semibold">
        Er zijn op dit moment geen artikelen beschikbaar.
      </p>
    </div>
  );
}

export function FreshProducts() {
  const q = usePage({}, 12),
    choices = useChoices();
  return (
    <section className="space-y-3" aria-labelledby="latest-title">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 id="latest-title" className="text-xl font-extrabold tracking-tight sm:text-2xl">
          Nieuw in het assortiment
        </h2>
        <Link className={all} to="/search">
          Alle artikelen <ArrowRight size={16} aria-hidden />
        </Link>
      </div>
      <Prices />
      <ChoiceBar key={choices.scope} choices={choices} />
      {q.isPending ? (
        <p role="status">Artikelen laden…</p>
      ) : q.isError ? (
        <RetryCatalogue what="Artikelen" retry={() => void q.refetch()} />
      ) : !q.data.items.length ? (
        <Empty />
      ) : (
        <Grid items={q.data.items} choices={choices} />
      )}
    </section>
  );
}

type Update = (next: BrowseSearch, categoryChange?: boolean) => void;
function Filters({
  options,
  value,
  category,
  update,
}: {
  options: Category[];
  value: BrowseSearch;
  category?: Category;
  update: Update;
}) {
  const [expanded, show] = useState(false);
  const id = useId();
  const active = [
    category?.name,
    value.max ? `t/m € ${value.max}` : null,
    value.stock ? "op voorraad" : null,
    value.order === "low"
      ? "laagste prijs eerst"
      : value.order === "high"
        ? "hoogste prijs eerst"
        : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
      <div className="space-y-2 sm:hidden">
        <Button
          type="button"
          className={button + " w-full justify-between"}
          variant="outline"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => show(!expanded)}
        >
          <SlidersHorizontal aria-hidden />
          Filteren en sorteren <ChevronDown aria-hidden className={expanded ? "rotate-180" : ""} />
        </Button>
        {!expanded && active && (
          <p className="text-sm font-bold text-brand [overflow-wrap:anywhere]">{active}</p>
        )}
      </div>
      <div
        id={id}
        role="group"
        aria-label="Filteren en sorteren"
        className={`${expanded ? "grid" : "hidden sm:grid"} grid-cols-1 items-end gap-3 rounded-2xl bg-muted p-3 text-sm font-semibold sm:grid-cols-2 sm:p-4 lg:grid-cols-[1.2fr_1fr_1.2fr_1fr]`}
      >
        <label className="grid min-w-0 gap-1">
          Categorie
          <select
            className={select}
            value={category?.id ?? ""}
            onChange={(e) => update({ cat: e.target.value || undefined }, true)}
          >
            <option value="">Alle categorieën</option>
            {options.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid min-w-0 gap-1">
          Maximale artikelprijs
          <select
            className={select}
            value={value.max ?? ""}
            onChange={(e) => update({ max: e.target.value ? Number(e.target.value) : undefined })}
          >
            <option value="">Alle prijzen</option>
            {budgets.map((b) => (
              <option key={b} value={b}>
                Tot en met € {b}
              </option>
            ))}
          </select>
        </label>
        <label className="grid min-w-0 gap-1">
          Sorteren op
          <select
            className={select}
            value={value.order ?? "recent"}
            onChange={(e) => update({ order: e.target.value as Order })}
          >
            <option value="recent">Nieuwste eerst</option>
            <option value="low">Prijs van laag naar hoog</option>
            <option value="high">Prijs van hoog naar laag</option>
          </select>
        </label>
        <label className="flex min-h-11 cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            className="size-5 shrink-0 accent-brand"
            checked={!!value.stock}
            onChange={(e) => update({ stock: e.target.checked ? 1 : undefined })}
          />
          Alleen op voorraad
        </label>
      </div>
    </>
  );
}
function StartOver() {
  return (
    <Link to="/search" search={{}} className={all}>
      Alle artikelen bekijken <ArrowRight aria-hidden size={16} />
    </Link>
  );
}

export function Browse({ filters, slug }: { filters: BrowseSearch; slug?: string }) {
  const categories = useCategories(),
    choices = useChoices(),
    navigate = useNavigate();
  const active = categories.data?.find((c) => (slug ? c.slug === slug : c.id === filters.cat));
  const unknown =
    !!(slug || filters.cat) && (!active || (!!filters.cat && filters.cat !== active.id));
  const invalid = !!filters.invalid;
  const data = usePage(
    { ...filters, cat: active?.id },
    24,
    categories.isSuccess && !unknown && !invalid,
  );
  const page = filters.page ?? 1;
  const update: Update = (next, categoryChange = false) => {
    const search = { ...filters, page: undefined, ...next };
    if (slug && !categoryChange)
      void navigate({ to: "/c/$slug", params: { slug }, search: { ...search, cat: undefined } });
    else void navigate({ to: "/search", search });
  };
  const h = useRef<HTMLHeadingElement>(null);
  const previous = useRef(page);
  useEffect(() => {
    if (previous.current !== page) {
      h.current?.focus({ preventScroll: true });
      h.current?.scrollIntoView({ block: "start" });
      previous.current = page;
    }
  }, [page]);
  const start = (page - 1) * 24 + 1;
  const label = filters.q ? `Zoeken naar ‘${filters.q}’` : (active?.name ?? "Alle artikelen");
  return (
    <section
      aria-labelledby="browse-name"
      className="mx-auto max-w-7xl space-y-4 px-3 py-5 sm:space-y-5"
    >
      <nav aria-label="Kruimelpad" className="flex flex-wrap items-center gap-2 text-sm">
        <Link to="/" className="font-semibold text-brand underline underline-offset-4">
          Home
        </Link>
        <ChevronRight className="size-4 shrink-0" aria-hidden />
        {slug || filters.cat || filters.q || invalid ? (
          <Link
            to="/search"
            search={{}}
            className="font-semibold text-brand underline underline-offset-4"
          >
            Alle artikelen
          </Link>
        ) : (
          <span>Alle artikelen</span>
        )}
      </nav>
      <h1
        ref={h}
        id="browse-name"
        tabIndex={-1}
        className="scroll-mt-28 text-2xl font-extrabold tracking-tight [overflow-wrap:anywhere] sm:text-3xl"
      >
        {invalid ? "Zoekopdracht controleren" : unknown ? "Categorie" : label}
      </h1>
      {invalid ? (
        <>
          <p role="alert">
            Deze zoekopdracht of filter is niet geldig. Gebruik maximaal 100 tekens zonder
            sterretje.
          </p>
          <StartOver />
        </>
      ) : categories.isPending ? (
        <p role="status">Categorieën laden…</p>
      ) : categories.isError ? (
        <RetryCatalogue what="Categorieën" retry={() => void categories.refetch()} />
      ) : unknown ? (
        <>
          <p role="alert">Deze categorie is niet beschikbaar.</p>
          <StartOver />
        </>
      ) : (
        <>
          <Filters options={categories.data} value={filters} category={active} update={update} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Prices />
            {!!(filters.stock || filters.cat || filters.max || slug || filters.order) && (
              <Button
                type="button"
                variant="outline"
                className={button}
                onClick={() =>
                  void navigate({ to: "/search", search: filters.q ? { q: filters.q } : {} })
                }
              >
                <RotateCcw aria-hidden />
                Filters wissen
              </Button>
            )}
          </div>
          <ChoiceBar key={choices.scope} choices={choices} />
          {data.isPending ? (
            <p role="status">Artikelen laden…</p>
          ) : data.isError ? (
            <RetryCatalogue what="Artikelen" retry={() => void data.refetch()} />
          ) : !data.data.items.length ? (
            page > 1 ? (
              <>
                <p role="status">Deze pagina is niet meer beschikbaar.</p>
                <Button type="button" className={button} onClick={() => update({ page: 1 })}>
                  Naar de eerste pagina
                </Button>
              </>
            ) : filters.q || active || filters.max || filters.stock ? (
              <div className="rounded-xl bg-muted p-5">
                <p role="status" className="font-bold">
                  Geen artikelen gevonden.
                </p>
                <p className="mt-1 text-sm">Pas de filters aan of probeer een ander zoekwoord.</p>
                <StartOver />
              </div>
            ) : (
              <Empty />
            )
          ) : (
            <>
              <h2 aria-live="polite" className="text-base font-bold">
                {start} – {start + data.data.items.length - 1} van {data.data.total}{" "}
                {data.data.total === 1 ? "artikel" : "artikelen"}
              </h2>
              <Grid items={data.data.items} choices={choices} />
              {data.data.pages > 1 && (
                <nav
                  aria-label="Resultaatpagina’s"
                  className="flex flex-wrap items-center justify-center gap-2 border-t pt-4 text-sm"
                >
                  <Button
                    type="button"
                    variant="outline"
                    className={button}
                    disabled={page <= 1}
                    onClick={() => update({ page: page - 1 })}
                  >
                    <ArrowLeft aria-hidden />
                    Vorige
                  </Button>
                  <span aria-current="page">
                    {page} van {data.data.pages}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    className={button}
                    disabled={page >= data.data.pages}
                    onClick={() => update({ page: page + 1 })}
                  >
                    Volgende
                    <ArrowRight aria-hidden />
                  </Button>
                </nav>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
