import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useVerifiedBuyer } from "@/hooks/use-verified-buyer";
import {
  authorizeStep,
  consentDetails,
  validateAuthorizationId,
  consentDestination,
  internalDestination,
  sessionOwner,
  type ConsentView,
} from "@/lib/identity-screen";

export const Route = createFileRoute("/.lovable/oauth/consent")({
  ssr: false,
  staleTime: 0,
  gcTime: 0,
  head: () => ({
    meta: [
      { title: "Toegang beoordelen · BORVAT" },
      { name: "robots", content: "noindex,nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>) => ({
    authorization_id: validateAuthorizationId(s.authorization_id),
  }),
  beforeLoad: async ({ location }) => {
    const ids = new URLSearchParams(location.searchStr).getAll("authorization_id");
    if (ids.length !== 1) throw Error("authorization_unavailable");
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      const next = internalDestination(location.pathname + location.searchStr);
      throw redirect({ to: "/auth", search: { next } });
    }
    return { account: data.user.id };
  },
  loaderDeps: ({ search }) => ({ request: search.authorization_id }),
  loader: async ({ deps, context }): Promise<ConsentView> => {
    const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(deps.request);
    if (error || !data) throw Error("authorization_unavailable");
    const owner = await sessionOwner(supabase.auth, context.account);
    // Supabase may return an issuer-provided result for an existing grant.
    if ("redirect_url" in data) throw redirect({ href: consentDestination(data.redirect_url) });
    return consentDetails(data, deps.request, owner);
  },
  component: Consent,
  errorComponent: Unavailable,
});

function Unavailable() {
  return (
    <div className="mx-auto max-w-md space-y-3 px-4 py-10" role="alert">
      <h1 className="text-xl font-bold">Dit verzoek is niet beschikbaar</h1>
      <p>Start het verzoek opnieuw vanuit de app die je wilt koppelen.</p>
      <Link to="/account" className="font-semibold text-brand underline">
        Naar mijn account
      </Link>
    </div>
  );
}
function Consent() {
  const view = Route.useLoaderData();
  const identity = useVerifiedBuyer();
  const { authorization_id } = Route.useSearch();
  if (identity.phase === "loading")
    return (
      <div className="p-6" role="status">
        Account controleren…
      </div>
    );
  if (view.account !== identity.id || view.request !== authorization_id) return <Unavailable />;
  return <Prompt key={view.request} panel={view} />;
}

const explanations = new Map([
  ["openid", "Je identiteit bevestigen"],
  ["email", "Je e-mailadres delen"],
  ["profile", "Je profielgegevens delen"],
  ["phone", "Je telefoonnummer delen"],
  ["offline_access", "Toegang behouden wanneer je de app niet gebruikt"],
]);
function Prompt({ panel }: { panel: ConsentView }) {
  const active = useRef(false),
    lock = useRef(false);
  const [busy, working] = useState(false);
  const [failed, fail] = useState(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  async function decide(allow: boolean) {
    if (lock.current || !active.current) return;
    lock.current = true;
    working(true);
    try {
      const destination = await authorizeStep(supabase.auth, panel, allow);
      if (active.current) window.location.assign(destination);
    } catch {
      if (active.current) {
        fail(true);
        working(false);
      }
    }
  }
  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <article className="space-y-5 rounded-2xl border border-border bg-card p-5 text-sm sm:p-7">
        <div className="flex items-center gap-2 font-semibold text-brand">
          <ShieldCheck aria-hidden className="size-5" />
          Toegang tot je BORVAT-account
        </div>
        <h1 className="text-2xl font-bold leading-tight [overflow-wrap:anywhere]">
          Wil je <bdi>{panel.client}</bdi> koppelen?
        </h1>
        <p className="leading-relaxed">
          Deze externe app vraagt toegang namens jou. Binnen je accountrol kan een gekoppelde app
          BORVAT-tools gebruiken, bijvoorbeeld om bestellingen te bekijken. Voor verkopers kan dat
          ook betekenen dat een app producten of bestelstatussen wijzigt.
        </p>
        <section aria-label="Gevraagde toegang">
          <h2 className="mb-2 font-bold">De app vraagt</h2>
          <ul className="divide-y divide-border rounded-xl bg-muted px-3">
            {panel.scopes.map((code) => (
              <li key={code} className="flex flex-wrap justify-between gap-2 py-3">
                <span>{explanations.get(code) ?? "Aanvullende toegang"}</span>
                <code className="break-all" dir="ltr">
                  {code}
                </code>
              </li>
            ))}
          </ul>
        </section>
        <p className="text-muted-foreground [overflow-wrap:anywhere]">
          Na je keuze ga je terug naar{" "}
          <bdi dir="ltr" className="font-bold text-foreground">
            {new URL(panel.redirect).host}
          </bdi>
          . Kies alleen voor toestaan als je de app en dit adres herkent.
        </p>
        {failed ? (
          <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-red-900">
            Je keuze kon niet worden bevestigd. Open een nieuw verzoek vanuit de app.
          </div>
        ) : (
          <div className="flex gap-3" aria-busy={busy}>
            <button
              type="button"
              disabled={busy}
              onClick={() => decide(false)}
              className="min-h-12 flex-1 rounded-xl border border-brand bg-white font-bold text-brand hover:bg-muted"
            >
              Weigeren
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => decide(true)}
              className="min-h-12 flex-1 rounded-xl bg-brand font-bold text-brand-foreground hover:opacity-95"
            >
              Toestaan
            </button>
          </div>
        )}
        {busy && <p role="status">Keuze controleren…</p>}
      </article>
    </div>
  );
}
