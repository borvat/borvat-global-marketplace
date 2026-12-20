import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Headphones, PackageOpen, RefreshCw, ShieldCheck, Store, Truck } from "lucide-react";
import { getPublicStoreProfile } from "@/lib/store-profile.functions";
import { storeSlug, type StoreRead } from "@/lib/catalog/public-store";
import { SellerTrustMetrics } from "@/components/trust/seller-trust-storefront";
import { buildSellerTrustSummary } from "@/lib/trust/storefront";
import { LegalGuaranteeNotice } from "@/components/legal-guarantee-notice";
import { Button } from "@/components/ui/button";

async function profile(input: string): Promise<StoreRead> {
  const slug = storeSlug(input);
  if (!slug) return { state: "absent" };
  try {
    return await getPublicStoreProfile({ data: { slug } });
  } catch {
    return { state: "unavailable" };
  }
}
export const Route = createFileRoute("/store/$slug")({
  loader: ({ params }) => profile(params.slug),
  gcTime: 0,
  staleTime: 10000,
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({
    meta: [
      { title: "Winkel op BORVAT" },
      {
        name: "description",
        content: "Lees de winkelinformatie en bekijk de verzendlanden op BORVAT.",
      },
      { property: "og:title", content: "Winkel op BORVAT" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: StorePage,
});

function Back() {
  return (
    <Link
      to="/"
      className="mt-5 inline-flex min-h-11 items-center gap-1 font-bold text-brand underline underline-offset-4"
    >
      Naar de homepage
    </Link>
  );
}
const country = { NL: "Nederland", DE: "Duitsland", FR: "Frankrijk", BE: "België" };
function StorePage() {
  const { slug } = Route.useParams();
  const initial = Route.useLoaderData();
  const hydrated = useHydrated();
  const { data, refetch, isFetching, isError } = useQuery({
    queryKey: ["public-store-profile", slug],
    queryFn: () => profile(slug),
    initialData: initial,
    gcTime: 0,
    refetchOnMount: false,
    staleTime: 10000,
    refetchOnWindowFocus: true,
    refetchInterval: (query) => (query.state.data?.state === "found" ? 60000 : false),
    retry: false,
  });
  const shop =
    !isError && data.state === "found" && data.profile.slug === storeSlug(slug)
      ? data.profile
      : null;
  if (!shop) {
    const absent = !isError && data.state === "absent";
    return (
      <div className="mx-auto flex min-h-[50vh] max-w-lg flex-col items-center justify-center px-5 py-10 text-center">
        <Store aria-hidden className="mb-5 h-12 w-12 text-brand" />
        <h1 className="text-2xl font-bold tracking-tight">
          {absent ? "Geen openbare winkel gevonden" : "Winkel tijdelijk niet bereikbaar"}
        </h1>
        <p className="mt-3 text-muted-foreground" role="status">
          {absent
            ? "Controleer de link of ga terug naar BORVAT."
            : "We kunnen de winkelgegevens nu niet controleren. Probeer het opnieuw."}
        </p>
        {!absent && (
          <Button
            type="button"
            className="mt-5 min-h-11 rounded-xl bg-brand"
            onClick={() => void refetch()}
            disabled={!hydrated || isFetching}
          >
            <RefreshCw size={17} aria-hidden />
            {isFetching ? "Controleren…" : "Opnieuw proberen"}
          </Button>
        )}
        <Back />
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-5xl px-3 py-5 sm:px-6 sm:py-9 [overflow-wrap:anywhere]">
      <header className="flex flex-col items-start gap-4 rounded-3xl bg-brand p-5 text-brand-foreground sm:flex-row sm:gap-6 sm:p-8">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-accent-yellow text-accent-foreground sm:h-20 sm:w-20">
          <Store aria-hidden className="h-7 w-7 sm:h-10 sm:w-10" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold">Winkel op BORVAT</p>
          <h1 className="mt-1 text-2xl leading-tight font-extrabold tracking-tight sm:text-4xl">
            <bdi>{shop.name}</bdi>
          </h1>
          {shop.intro && <p className="mt-2 max-w-prose">{shop.intro}</p>}
          <p className="mt-4 flex items-start gap-2 text-sm">
            <ShieldCheck size={18} className="shrink-0" aria-hidden />
            Identiteit van het bedrijf gecontroleerd
          </p>
        </div>
      </header>
      <div className="my-5 grid items-start gap-5 md:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          {(shop.about || shop.categories.length > 0) && (
            <section className="rounded-2xl border bg-card p-4 sm:p-5">
              <h2 className="mb-2 text-lg font-bold">Over deze winkel</h2>
              {shop.about && <p className="max-w-prose whitespace-pre-line">{shop.about}</p>}
              {shop.categories.length > 0 && (
                <ul
                  className="mt-3 flex flex-wrap gap-2"
                  aria-label="Categorieën volgens de winkel"
                >
                  {shop.categories.map((code) => (
                    <li
                      className="rounded-full bg-muted px-3 py-1 text-sm font-medium first-letter:uppercase"
                      key={code}
                    >
                      {code.replaceAll("-", " ")}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          <section className="space-y-2 rounded-2xl border bg-card p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <Truck aria-hidden size={19} />
              Verzendlanden
            </h2>
            <p>
              {shop.countries.length
                ? shop.countries.map((code) => country[code]).join(" · ")
                : "Geen verzendlanden bevestigd voor deze markt."}
            </p>
            <p className="text-sm text-muted-foreground">
              De winkel geeft deze informatie zelf door. Controleer per artikel of bezorging op jouw
              adres mogelijk is.
            </p>
          </section>
          <section className="space-y-2 rounded-2xl border bg-card p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <PackageOpen aria-hidden size={19} />
              Retour en garantie
            </h2>
            {shop.returns && (
              <>
                <p className="text-sm font-semibold">Retourinformatie van de winkel</p>
                <p className="whitespace-pre-line">{shop.returns}</p>
              </>
            )}
            <p className="text-sm text-muted-foreground">
              Je wettelijke rechten blijven gelden, ook als de winkel iets anders vermeldt.
            </p>
            <LegalGuaranteeNotice />
          </section>
        </div>
        <div className="space-y-4">
          <section className="rounded-2xl bg-accent p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <Headphones aria-hidden size={19} />
              Hulp bij je aankoop
            </h2>
            <p className="mt-2">
              Je vraag gaat eerst naar BORVAT. Als de winkel moet helpen, krijgt die een aparte
              servicevraag.
            </p>
            <Link
              to="/orders"
              className="mt-2 inline-flex min-h-11 items-center font-bold text-brand underline underline-offset-4"
            >
              Mijn bestellingen
            </Link>
          </section>
          <SellerTrustMetrics summary={buildSellerTrustSummary({})} />
          <p className="text-sm text-muted-foreground">
            Hier verschijnen alleen artikelen en video's die aantoonbaar bij deze winkel horen.
          </p>
        </div>
      </div>
      <Back />
    </div>
  );
}
