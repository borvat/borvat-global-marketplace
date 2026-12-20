import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useState, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatEur } from "@/lib/format";
import { useVerifiedBuyer } from "@/hooks/use-verified-buyer";
import { ProductThumbnail } from "@/components/catalogue-photo";
import { listingPage, removeListing, type View, type Item } from "@/lib/catalog/seller-listings";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/seller/products")({
  ssr: false,
  validateSearch: (q: Record<string, unknown>): { filter?: "empty" } =>
    q.filter === "empty" ? { filter: "empty" } : {},
  head: () => ({
    meta: [{ title: "Mijn producten — BORVAT" }, { name: "robots", content: "noindex" }],
  }),
  component: SellerProductsLayout,
});

function SellerProductsLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return pathname.replace(/\/$/, "") === "/seller/products" ? <OwnRows /> : <Outlet />;
}
function OwnRows() {
  const actor = useVerifiedBuyer();
  const { filter } = Route.useSearch();
  if (!actor.id)
    return (
      <p role="status" className="p-6">
        {actor.phase === "loading"
          ? "Account controleren…"
          : "Je account kon niet worden gecontroleerd."}
      </p>
    );
  return <MyProducts seller={actor.id} key={actor.id + (filter ?? "")} initial={filter ?? "all"} />;
}
const labels = {
  all: "Alles",
  live: "Actief",
  drafts: "Concepten",
  paused: "Gepauzeerd",
  empty: "Uitverkocht",
};
function MyProducts({ seller, initial }: { seller: string; initial: View }) {
  const [page, show] = useState(0),
    [revision, next] = useState(0);
  const [view, choose] = useState<View>(initial);
  const [text, enter] = useState(""),
    [query, search] = useState("");
  const [notice, set] = useState("");
  const q = useQuery({
    queryKey: ["own-listings", seller, view, page, query, revision],
    queryFn: () => listingPage(supabase, seller, page, view, query),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const reload = () => next((r) => r + 1);
  return (
    <div className="container mx-auto max-w-4xl space-y-4 px-3 py-5 text-sm" lang="nl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/seller/dashboard" className="font-semibold text-brand underline">
            Werkoverzicht
          </Link>
          <h1 className="mt-1 text-2xl font-bold">Mijn producten</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link to="/seller/suggestions" className="font-bold text-brand underline">
            Voorstellen bekijken
          </Link>
          <Button asChild>
            <Link to="/seller/products/new">
              <Plus aria-hidden size={16} />
              Nieuw product
            </Link>
          </Button>
        </div>
      </div>
      <p>
        Artikelen van dit account. Een actief artikel wordt pas zichtbaar na goedkeuring. Beheer de
        voorraad per winkel apart.
      </p>
      <form
        aria-label="Artikel zoeken"
        role="search"
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          search(text.trim());
          show(0);
          set("");
          reload();
        }}
      >
        <input
          aria-label="Zoek in mijn producten"
          placeholder="Zoek op titel"
          type="search"
          maxLength={100}
          pattern="[^*]*"
          title="Zoek zonder sterretje"
          data-testid="listing-search"
          value={text}
          onChange={(e) => enter(e.target.value)}
          className="min-h-11 min-w-32 flex-1 rounded-xl border border-input px-3"
        />
        <Button className="h-11" variant="outline" type="submit">
          Zoeken
        </Button>
      </form>
      {query && (
        <button
          type="button"
          className="text-brand underline [overflow-wrap:anywhere]"
          onClick={() => {
            search("");
            enter("");
            show(0);
          }}
        >
          Zoekfilter wissen · {query}
        </button>
      )}
      <div role="group" aria-label="Status" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {(Object.keys(labels) as View[]).map((k) => (
          <Button
            variant={view === k ? "default" : "outline"}
            className="h-10 rounded-xl"
            key={k}
            aria-pressed={view === k}
            onClick={() => {
              choose(k);
              show(0);
              set("");
            }}
          >
            {labels[k]}
          </Button>
        ))}
      </div>
      {notice && (
        <p role="status" className="rounded-lg bg-muted p-3">
          {notice}
        </p>
      )}
      {q.isPending ? (
        <p role="status">Producten ophalen…</p>
      ) : q.isError ? (
        <p role="alert">
          Je producten konden niet worden geladen.{" "}
          <Button variant="link" onClick={reload}>
            Opnieuw laden
          </Button>
        </p>
      ) : !q.data.rows.length ? (
        <p className="rounded-xl border border-dashed border-border p-6">
          Geen producten in deze selectie.
        </p>
      ) : (
        <>
          <p className="text-muted-foreground">
            {q.data.total === 1 ? "1 product" : q.data.total + " producten"}
          </p>
          <div className="divide-y divide-border rounded-xl border border-border">
            {q.data.rows.map((p) => (
              <ListingCard
                seller={seller}
                key={p.id}
                p={p}
                done={() => {
                  set("Concept verwijderd.");
                  if (page && q.data.rows.length === 1) show(page - 1);
                  reload();
                }}
              />
            ))}
          </div>
        </>
      )}
      {(page > 0 || q.data?.more) && (
        <nav aria-label="Pagina’s" className="flex flex-wrap items-center justify-center gap-3">
          <Button variant="outline" disabled={!page} onClick={() => show((n) => n - 1)}>
            Vorige
          </Button>
          <span>Pagina {page + 1}</span>
          <Button variant="outline" disabled={!q.data?.more} onClick={() => show((n) => n + 1)}>
            Volgende
          </Button>
        </nav>
      )}
    </div>
  );
}
function ListingCard({ seller, p, done }: { seller: string; p: Item; done: () => void }) {
  const [review, ask] = useState(false);
  const [pending, wait] = useState(false);
  const [failure, failed] = useState(false);
  const lock = useRef(false);
  const draft = p.is_draft && !p.is_active;
  const remove = async () => {
    if (!review || !draft || lock.current) return;
    lock.current = true;
    wait(true);
    failed(false);
    try {
      await removeListing(supabase, seller, p);
      done();
    } catch {
      failed(true);
    } finally {
      lock.current = false;
      wait(false);
    }
  };
  return (
    <article className="space-y-3 p-3 sm:p-4" data-testid={"listing-" + p.id}>
      <div className="flex flex-wrap items-center gap-3">
        <ProductThumbnail src={p.image_url} seller={p.seller_id} small />
        <div className="min-w-[7rem] flex-1 space-y-1">
          <h2 className="font-bold [overflow-wrap:anywhere]">{p.title}</h2>
          <p>
            {formatEur(p.price_cents)} · Voorraad {p.stock}
          </p>
          <strong
            className={
              "inline-block rounded-full px-2.5 py-1 text-xs " +
              (p.is_draft
                ? "bg-muted text-muted-foreground"
                : p.is_active
                  ? "bg-emerald-50 text-emerald-900"
                  : "bg-amber-50 text-amber-900")
            }
          >
            {p.is_draft ? "Concept" : p.is_active ? "Actief" : "Gepauzeerd"}
          </strong>
        </div>
        {!review && (
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <Button asChild variant="outline" className="h-10 flex-1 sm:flex-auto">
              <Link
                to="/seller/products/$id/edit"
                params={{ id: p.id }}
                aria-label={"Bewerken · " + p.title}
              >
                <Pencil aria-hidden size={16} />
                Bewerken
              </Link>
            </Button>
            {draft && (
              <Button
                variant="link"
                className="h-10 text-red-800"
                data-testid={"remove-" + p.id}
                aria-label={"Verwijderen · " + p.title}
                onClick={() => {
                  ask(true);
                  failed(false);
                }}
              >
                Verwijderen
              </Button>
            )}
          </div>
        )}
      </div>
      {review && (
        <div className="space-y-3 rounded-xl bg-muted p-3" data-testid="remove-review">
          <p>Dit concept definitief verwijderen? Dit kun je niet ongedaan maken.</p>
          {failure && (
            <p role="alert" data-testid="remove-error">
              Verwijderen is niet bevestigd. Controleer of dit nog de nieuwste versie is.
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <Button disabled={pending} variant="outline" onClick={() => ask(false)}>
              Annuleren
            </Button>
            <Button
              disabled={pending}
              data-testid="remove-confirm"
              className="bg-red-800 text-white hover:bg-red-900"
              onClick={remove}
            >
              {pending ? "Controleren…" : "Definitief verwijderen"}
            </Button>
          </div>
        </div>
      )}
    </article>
  );
}
