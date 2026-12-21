import { readMarket, countryNames } from "@/lib/catalog/store-market";
import { useStoreMarket } from "@/hooks/use-store-market";
import { shopLabels } from "@/lib/catalog/store-profile";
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
  head: ({ match }) => {
    const ui = shopLabels[readMarket(match.search).language];
    return {
      meta: [
        { title: ui.shop },
        {
          name: "description",
          content: ui.shopMeta,
        },
        { property: "og:title", content: ui.shop },
        { property: "og:type", content: "website" },
      ],
    };
  },
  component: StorePage,
});

function Back() {
  const market = useStoreMarket(),
    ui = shopLabels[market.language];

  return (
    <Link
      to="/"
      className="mt-5 inline-flex min-h-11 items-center gap-1 font-bold text-brand underline underline-offset-4"
    >
      {ui.home}
    </Link>
  );
}

function StorePage() {
  const market = useStoreMarket(),
    ui = shopLabels[market.language];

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
        <h1 className="text-2xl font-bold tracking-tight">{absent ? ui.noShop : ui.failed}</h1>
        <p className="mt-3 text-muted-foreground" role="status">
          {absent ? ui.verify : ui.tryAgain}
        </p>
        {!absent && (
          <Button
            type="button"
            className="mt-5 min-h-11 rounded-xl bg-brand"
            onClick={() => void refetch()}
            disabled={!hydrated || isFetching}
          >
            <RefreshCw size={17} aria-hidden />
            {isFetching ? ui.checking : ui.retry}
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
          <p className="text-sm font-bold">{ui.shop}</p>
          <h1 className="mt-1 text-2xl leading-tight font-extrabold tracking-tight sm:text-4xl">
            <bdi>{shop.name}</bdi>
          </h1>
          {shop.intro && (
            <p className="mt-2 max-w-prose">
              <bdi>{shop.intro}</bdi>
            </p>
          )}
          <p className="mt-4 flex items-start gap-2 text-sm">
            <ShieldCheck size={18} className="shrink-0" aria-hidden />
            {ui.identityCheck}
          </p>
        </div>
      </header>
      <div className="my-5 grid items-start gap-5 md:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          {(shop.about || shop.categories.length > 0) && (
            <section className="rounded-2xl border bg-card p-4 sm:p-5">
              <h2 className="mb-2 text-lg font-bold">{ui.about}</h2>
              {shop.about && (
                <p className="max-w-prose whitespace-pre-line">
                  <bdi>{shop.about}</bdi>
                </p>
              )}
              {shop.categories.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-2" aria-label={ui.categories}>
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
              {ui.destinations}
            </h2>
            <p>
              {shop.countries.length
                ? shop.countries.map((code) => countryNames[market.language][code]).join(" · ")
                : ui.none}
            </p>
            <p className="text-sm text-muted-foreground">{ui.destInfo}</p>
          </section>
          <section className="space-y-2 rounded-2xl border bg-card p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <PackageOpen aria-hidden size={19} />
              {ui.guarantee}
            </h2>
            {shop.returns && (
              <>
                <p className="text-sm font-semibold">{ui.policy}</p>
                <p className="whitespace-pre-line">
                  <bdi>{shop.returns}</bdi>
                </p>
              </>
            )}
            <p className="text-sm text-muted-foreground">{ui.rights}</p>
            <LegalGuaranteeNotice
              key={market.locale}
              country={market.country}
              language={market.language}
            />
          </section>
        </div>
        <div className="space-y-4">
          <section className="rounded-2xl bg-accent p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <Headphones aria-hidden size={19} />
              {ui.help}
            </h2>
            <p className="mt-2">{ui.handover}</p>
            <Link
              to="/orders"
              className="mt-2 inline-flex min-h-11 items-center font-bold text-brand underline underline-offset-4"
            >
              {ui.orders}
            </Link>
          </section>
          <SellerTrustMetrics summary={buildSellerTrustSummary({})} />
          <p className="text-sm text-muted-foreground">{ui.rule}</p>
        </div>
      </div>
      <Back />
    </div>
  );
}
