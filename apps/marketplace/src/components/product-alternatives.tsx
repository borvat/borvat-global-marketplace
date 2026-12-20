import { useStoreMarket } from "@/hooks/use-store-market";
import { listingLabels } from "@/lib/catalog/store-listing";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check, ArrowRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  alternatives,
  titleWords,
  type AlternativeMode,
  type PublicProduct,
} from "@/lib/catalog/public-product";
import { type Choices } from "@/hooks/use-public-catalogue";
import { storeMoney } from "@/lib/catalog/store-market";
import { department } from "@/lib/catalog/store-departments";
import { ChoiceBar } from "./compare-catalogue";
import { Grid, RetryCatalogue } from "./catalogue-browse";

export function ProductAlternatives({
  product: p,
  choices,
}: {
  product: PublicProduct;
  choices: Choices;
}) {
  const market = useStoreMarket(),
    ui = listingLabels[market.language];

  const tabs = [
    ["near", ui.near],
    ["budget", ui.budget],
    ["another", ui.another],
  ] as const;
  const [mode, choose] = useState<AlternativeMode>("near");
  const [word, pick] = useState("");
  const terms = titleWords(p.title);
  const read = useQuery({
    queryKey: ["alternatives", p.id, p.seller_id, p.category_id, p.price_cents, mode, word],
    queryFn: () => alternatives(supabase, p, mode, word),
    gcTime: 0,
    retry: false,
    enabled: !!p.category_id,
  });
  if (!p.category_id) return <ChoiceBar choices={choices} />;
  const cat = p.categories;
  return (
    <section
      id="alternatieven"
      tabIndex={-1}
      aria-labelledby="alternatieven-label"
      className="scroll-mt-3 md:scroll-mt-32 space-y-4 rounded-2xl border-t-4 border-brand bg-muted/50 p-3 sm:p-5 [overflow-wrap:anywhere]"
    >
      <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1">
        <h2 id="alternatieven-label" className="text-xl font-extrabold tracking-tight sm:text-2xl">
          {cat ? ui.choices.replace("{name}", () => department(market, cat)) : ui.choicesGeneric}
        </h2>
        {cat && (
          <Link
            to="/c/$slug"
            params={{ slug: cat.slug }}
            search={{ stock: 1 }}
            className="inline-flex min-h-11 items-center gap-1 font-bold text-brand underline underline-offset-4"
          >
            {ui.allStock}
            <ArrowRight className="rtl:rotate-180" aria-hidden size={16} />
          </Link>
        )}
      </header>
      <div role="group" aria-label={ui.showWhich} className="flex flex-wrap gap-2">
        {tabs.map(([key, title]) => (
          <button
            type="button"
            className={`flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${mode === key ? "bg-brand border-brand text-white" : "bg-card border-brand/40 text-brand hover:bg-accent"}`}
            key={key}
            aria-pressed={mode === key}
            onClick={() => choose(key)}
          >
            {mode === key && <Check size={16} aria-hidden />}
            {title}
          </button>
        ))}
      </div>
      {terms.length > 0 && (
        <label className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-bold">
          {ui.word}
          <select
            value={word}
            onChange={(e) => pick(e.currentTarget.value)}
            className="min-h-11 w-full scroll-mt-3 md:scroll-mt-28 max-w-full rounded-xl border border-input bg-card px-3 text-base font-normal sm:w-auto"
          >
            <option value="">{ui.titles}</option>
            {terms.map((term) => (
              <option key={term} value={term}>
                {term}
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="max-w-3xl text-sm text-muted-foreground">
        {(mode === "budget"
          ? ui.priceCap
          : mode === "another"
            ? ui.priceOther
            : ui.priceNear
        ).replace("{price}", storeMoney(p.price_cents, market))}{" "}
        {ui.checkPack}
      </p>
      <ChoiceBar choices={choices} />
      {read.isFetching || read.isPending ? (
        <p role="status">{ui.itemCheck}</p>
      ) : read.isError ? (
        <RetryCatalogue what={ui.other} retry={() => void read.refetch()} />
      ) : read.data.length ? (
        <Grid choices={choices} items={read.data} />
      ) : (
        <p className="rounded-xl bg-card p-4 text-sm" role="status">
          {ui.noAlternatives}
        </p>
      )}
    </section>
  );
}
