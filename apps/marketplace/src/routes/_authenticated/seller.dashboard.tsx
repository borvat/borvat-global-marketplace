import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Boxes,
  ChartNoAxesCombined,
  ChevronRight,
  ClipboardList,
  MessageCircle,
  MessagesSquare,
  PackageCheck,
  PackageOpen,
  Plus,
  RefreshCw,
  Store,
  Tags,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { sellerSummary } from "@/lib/seller-operations";
import { useVerifiedBuyer } from "@/hooks/use-verified-buyer";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/seller/dashboard")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Verkoopoverzicht — BORVAT" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: Dashboard,
});
function Dashboard() {
  const actor = useVerifiedBuyer();
  if (!actor.id)
    return (
      <p role="status" className="p-6">
        {actor.phase === "loading"
          ? "Account controleren…"
          : "Je account kon niet worden gecontroleerd."}
      </p>
    );
  return <Overview key={actor.id} owner={actor.id} />;
}
const numbers = new Intl.NumberFormat("nl-NL");
const links = [
  {
    to: "/seller/orders",
    icon: PackageCheck,
    name: "Alle bestelregels",
    hint: "Controleer de status of zoek een zending.",
  },
  {
    to: "/seller/products",
    icon: Tags,
    name: "Producten beheren",
    hint: "Pas je prijs, voorraad of foto aan.",
  },
  {
    to: "/seller/finances",
    icon: ChartNoAxesCombined,
    name: "Financiën per winkel",
    hint: "Bekijk geboekte bedragen en ontbrekende kosten.",
  },
  {
    to: "/seller/stores",
    icon: Store,
    name: "Winkels en kanalen",
    hint: "Bekijk je winkels en gekoppelde verkoopkanalen.",
  },
  {
    to: "/seller/questions",
    icon: MessageCircle,
    name: "Servicevragen",
    hint: "Controleer of BORVAT informatie nodig heeft.",
  },
  {
    to: "/seller/messages",
    icon: MessagesSquare,
    name: "Hulp voor je winkel",
    hint: "Houd je eigen vragen apart van serviceverzoeken.",
  },
] as const;
const tasks = [
  {
    key: "incoming",
    name: "Nieuwe regels",
    cta: "Begin met verwerken",
    icon: ClipboardList,
    to: "/seller/orders",
    search: { stage: "new" },
  },
  {
    key: "preparing",
    name: "In verwerking",
    cta: "Verzending vastleggen",
    icon: PackageCheck,
    to: "/seller/orders",
    search: { stage: "processing" },
  },
  {
    key: "unavailable",
    name: "Uitverkocht",
    cta: "Controleer voorraad",
    icon: PackageOpen,
    to: "/seller/products",
    search: { filter: "empty" },
  },
  {
    key: "pending",
    name: "Voorstellen",
    cta: "Bekijk wijzigingen",
    icon: Boxes,
    to: "/seller/suggestions",
    search: {},
  },
] as const;
function Overview({ owner }: { owner: string }) {
  const [revision, refresh] = useState(0);
  const q = useQuery({
    queryKey: ["seller-summary", owner, revision],
    queryFn: () => sellerSummary(supabase, owner),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  return (
    <div lang="nl" className="mx-auto max-w-5xl space-y-6 px-4 py-6 text-sm md:py-9">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="mb-1 font-bold text-brand">Verkoopcentrum</p>
          <h1 className="text-3xl font-extrabold tracking-tight">Mijn werkoverzicht</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            className="min-h-11 rounded-xl"
            variant="outline"
            type="button"
            onClick={() => refresh((x) => x + 1)}
            disabled={q.isFetching}
          >
            <RefreshCw aria-hidden size={16} /> Vernieuwen
          </Button>
          <Button className="min-h-11 rounded-xl" asChild>
            <Link to="/seller/products/new">
              <Plus aria-hidden size={17} />
              Nieuw product
            </Link>
          </Button>
        </div>
      </div>
      <section aria-label="Taken" className="space-y-3">
        <p>
          Alleen de gegevens van dit verkopersaccount. Eén bestelling kan meerdere regels hebben.
        </p>
        {q.isPending ? (
          <p role="status" className="p-4">
            Taken ophalen…
          </p>
        ) : q.isError ? (
          <p role="alert" className="rounded-2xl bg-muted p-5">
            We kunnen de taken van dit verkopersaccount niet controleren. Controleer je account en
            kies Vernieuwen.
          </p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {tasks.map(({ key, name, cta, icon: Icon, to, search }) => {
                const number = q.data[key];
                return (
                  <Link
                    key={key}
                    to={to}
                    search={search}
                    data-testid={"task-" + key}
                    className={`group flex min-w-0 flex-col gap-2 rounded-2xl border p-4 shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 ${key === "incoming" ? "border-brand bg-brand text-brand-foreground" : "border-border bg-card hover:border-brand"}`}
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      {name}
                      <Icon aria-hidden size={20} />
                    </div>
                    <span
                      className={
                        number === null
                          ? "my-auto font-bold"
                          : "text-3xl font-extrabold tabular-nums"
                      }
                    >
                      {number === null ? "Niet beschikbaar" : numbers.format(number)}
                    </span>
                    <span className="mt-auto flex items-center justify-between gap-1 font-semibold group-hover:underline">
                      {cta}
                      <ChevronRight aria-hidden size={16} />
                    </span>
                  </Link>
                );
              })}
            </div>
            {Object.values(q.data).includes(null) && (
              <p role="status" className="rounded-lg bg-muted p-3">
                Niet alle aantallen zijn beschikbaar. Vernieuw het overzicht om het opnieuw te
                proberen.
              </p>
            )}
          </>
        )}
      </section>
      <section aria-labelledby="manage-work">
        <h2 className="mb-3 text-xl font-bold" id="manage-work">
          Beheren
        </h2>
        <div className="grid gap-2 md:grid-cols-2">
          {links.map(({ to, name, hint, icon: Icon }) => (
            <Link
              className="group flex items-center gap-3 rounded-xl border border-border p-4 hover:border-brand"
              key={to}
              to={to}
            >
              <span className="rounded-xl bg-brand/10 p-2.5 text-brand">
                <Icon aria-hidden size={22} />
              </span>
              <span className="flex-1">
                <strong className="block text-base group-hover:underline">{name}</strong>
                <span className="text-muted-foreground">{hint}</span>
              </span>
              <ChevronRight aria-hidden size={18} />
            </Link>
          ))}
        </div>
      </section>
      <section aria-labelledby="account-insights">
        <h2 className="mb-1 text-xl font-bold" id="account-insights">
          Inzicht en planning
        </h2>
        <p className="mb-3 text-sm text-muted-foreground">
          Controleer de gegevens van je eigen account. De voorbeelden voor campagnes, videobundels
          en inkoop leggen geen kosten vast.
        </p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {(
            [
              ["/seller/reels", "Productvideo’s"],
              ["/seller/suggestions", "Voorstellen controleren"],
              ["/seller/vip", "Videobundels"],
              ["/seller/advertising", "Advertenties"],
              ["/seller/sourcing", "Inkooppartijen"],
              ["/seller/shipping", "Verzending controleren"],
            ] as const
          ).map(([to, text]) => (
            <Link
              key={to}
              to={to}
              className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-border p-3 font-semibold text-brand hover:border-brand"
            >
              {text}
              <ChevronRight aria-hidden size={18} />
            </Link>
          ))}
        </div>
      </section>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted px-4 py-3">
        <p>
          Bekijk de catalogus en voorraad van je bedrijf, los van de producten op dit
          verkoopaccount.
        </p>
        <Link to="/seller/manager" className="font-bold text-brand underline underline-offset-4">
          Bedrijfsbeheer openen
        </Link>
        <Link to="/seller/order-desk" className="font-bold text-brand underline underline-offset-4">
          Oefenen met voorbeeldorders
        </Link>
      </div>
    </div>
  );
}
