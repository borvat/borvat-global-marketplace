import { entityNames } from "@/lib/intake-entities";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronLeft, ChevronRight, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { controlStyle, inputStyle } from "@/components/intake-language";
import { reviewerSource } from "@/hooks/useSellerApplication";
import { useVerifiedBuyer } from "@/hooks/use-verified-buyer";
import {
  reviewQueue,
  inspectApplication,
  recordReview,
  reviewStates,
  actionsFor,
  reasonOK,
  needsReason,
  completeRegistration,
  type ReviewRow,
  type ReviewPacket,
  type ReviewState,
  type ReviewAction,
} from "@/lib/seller-review";

const legalForms: Record<string, string> = entityNames((nl) => nl);
const statuses: Record<ReviewState, string> = {
  submitted: "Ingediend",
  under_review: "In beoordeling",
  information_required: "Aanvulling gevraagd",
  approved: "Goedgekeurd",
  rejected: "Afgewezen",
  suspended: "Opgeschort",
};
const choices: Record<ReviewAction, string> = {
  start_review: "Beoordeling starten",
  request_information: "Aanvulling vragen",
  reject: "Afwijzen",
  approve: "Goedkeuren",
  suspend: "Opschorten",
  reinstate: "Herstellen",
};
const legends: Record<string, string> = {
  ...statuses,
  draft: "Concept",
  created: "Aangemaakt",
  updated: "Bijgewerkt",
  review_started: "Beoordeling gestart",
  reopened: "Heropend",
  reinstated: "Hersteld",
  verified: "Geverifieerd",
  unverified: "Nog niet geverifieerd",
  seller: "Verkoper",
  platform_admin: "Beheerder",
  seller_verification_reviewer: "Beoordelaar",
  system: "Systeem",
};
const stamp = new Intl.DateTimeFormat("nl-NL", {
  timeZone: "Europe/Amsterdam",
  dateStyle: "medium",
  timeStyle: "short",
});
const show = (d: string) => stamp.format(new Date(d));
const box = "min-w-0 rounded-2xl border bg-card p-5 shadow-sm";
const queryDefaults = {
  gcTime: 0,
  retry: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
};
export function SellerApplicationsPanel() {
  const actor = useVerifiedBuyer();
  if (!actor.id)
    return (
      <p role="status" className="p-6">
        {actor.phase === "loading"
          ? "Toegang controleren…"
          : "Je account kon niet worden gecontroleerd."}
      </p>
    );
  return (
    <div
      lang="nl"
      className="mx-auto max-w-5xl space-y-5 px-4 py-8 text-sm leading-relaxed [overflow-wrap:anywhere]"
    >
      <header className="space-y-2">
        <p className="flex items-center gap-2 font-semibold text-brand">
          <ShieldCheck aria-hidden size={18} />
          Onafhankelijke beoordeling
        </p>
        <h1 className="text-3xl font-extrabold tracking-tight">Verkopersaanvragen</h1>
        <p>Een bevestigd besluit wijzigt de aanvraag. Je mag jouw eigen bedrijf niet beoordelen.</p>
      </header>
      <Queue key={actor.id} actor={actor.id} />
    </div>
  );
}
function Queue({ actor }: { actor: string }) {
  const [status, filter] = useState<ReviewState>("submitted");
  const [page, go] = useState(0);
  const [revision, refresh] = useState(0);
  const [selected, open] = useState<ReviewRow | null>(null);
  const [result, notice] = useState("");
  const q = useQuery({
    ...queryDefaults,
    queryKey: ["review-queue", actor, status, page, revision],
    enabled: !selected,
    queryFn: () => reviewQueue(reviewerSource, actor, status, page),
  });
  function close(message = "") {
    open(null);
    notice(message);
    refresh((v) => v + 1);
  }
  if (selected) return <Detail actor={actor} row={selected} close={close} />;
  const list = q.data;
  return (
    <>
      {result && (
        <p role="status" className="rounded-xl bg-accent px-4 py-3 font-semibold">
          {result}
        </p>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="min-w-0 font-semibold">
          Status
          <select
            className={inputStyle}
            value={status}
            onChange={(e) => {
              notice("");
              go(0);
              filter(e.target.value as ReviewState);
            }}
          >
            {reviewStates.map((s) => (
              <option key={s} value={s}>
                {statuses[s]}
              </option>
            ))}
          </select>
        </label>
        <Button
          className={controlStyle}
          variant="outline"
          type="button"
          disabled={q.isFetching}
          onClick={() => {
            notice("");
            refresh((v) => v + 1);
          }}
        >
          <RefreshCw aria-hidden />
          Lijst vernieuwen
        </Button>
      </div>
      {q.isError ? (
        <p role="alert">
          De lijst kon niet worden bevestigd. Controleer je toegang of vernieuw de lijst.
        </p>
      ) : !list ? (
        <p role="status">Aanvragen laden…</p>
      ) : list.rows.length ? (
        <ul className="space-y-3">
          {list.rows.map((r) => (
            <li
              key={r.application_id}
              className={
                box + " grid items-center gap-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto]"
              }
            >
              <div className="min-w-0">
                <h2 className="text-base font-bold">
                  {r.legal_name ?? r.company_name ?? "Bedrijf onbekend"}
                </h2>
                <p>
                  {[
                    r.registration_country,
                    r.store_name ?? r.company_name,
                    r.application_id.slice(0, 8),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div>
                <p className="font-semibold">{statuses[r.status]}</p>
                <p className="text-muted-foreground">Bijgewerkt op {show(r.updated_at)}</p>
              </div>
              <Button
                className={controlStyle}
                type="button"
                variant="outline"
                onClick={() => open(r)}
              >
                Aanvraag bekijken
                <span className="sr-only">
                  {" "}
                  van {r.legal_name ?? r.company_name} · {r.application_id.slice(0, 8)}
                </span>
                <ChevronRight aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p role="status">Geen aanvragen met deze status op deze pagina.</p>
      )}
      <nav aria-label="Pagina’s" className="flex flex-wrap items-center justify-between gap-2">
        <Button
          className={controlStyle}
          type="button"
          variant="outline"
          disabled={!page || q.isFetching}
          onClick={() => {
            notice("");
            go((v) => v - 1);
          }}
        >
          <ChevronLeft aria-hidden />
          Vorige
        </Button>
        <strong>Pagina {page + 1}</strong>
        <Button
          className={controlStyle}
          type="button"
          variant="outline"
          disabled={!list?.more || q.isFetching}
          onClick={() => {
            notice("");
            go((v) => v + 1);
          }}
        >
          Volgende
          <ChevronRight aria-hidden />
        </Button>
      </nav>
    </>
  );
}

type Close = (message?: string) => void;
function Detail({ actor, row, close }: { actor: string; row: ReviewRow; close: Close }) {
  const q = useQuery({
    ...queryDefaults,
    queryKey: ["review-details", actor, row.company_id, row.application_id, row.updated_at],
    queryFn: () => inspectApplication(reviewerSource, actor, row),
  });
  if (q.isError)
    return (
      <div className="space-y-3">
        <p role="alert">
          Dit dossier is gewijzigd of niet beschikbaar voor jouw account. Zonder actuele gegevens
          kun je geen besluit nemen.
        </p>
        <Back close={close} />
      </div>
    );
  if (!q.data) return <p role="status">Dossier controleren…</p>;
  return <Decision packet={q.data} close={close} />;
}
function Back({ close, disabled = false }: { close: Close; disabled?: boolean }) {
  return (
    <Button
      className={controlStyle}
      type="button"
      variant="outline"
      disabled={disabled}
      onClick={() => close()}
    >
      <ArrowLeft aria-hidden />
      Terug naar de lijst
    </Button>
  );
}
function Decision({ packet: p, close }: { packet: ReviewPacket; close: Close }) {
  const [action, choose] = useState<ReviewAction | null>(null);
  const [reason, write] = useState("");
  const [confirmed, confirm] = useState(false);
  const [mode, setMode] = useState<"idle" | "busy" | "unknown">("idle");
  const lock = useRef(false);
  const a = p.facts;
  const options = actionsFor(p.status);
  const complete = completeRegistration(p);
  const positive = (k: ReviewAction) => k === "approve" || k === "reinstate";
  const ready = !!action && reasonOK(action, reason) && confirmed && mode === "idle";
  async function commit() {
    if (!action || !ready || lock.current) return;
    lock.current = true;
    setMode("busy");
    try {
      const ack = await recordReview(reviewerSource, p, action, reason, confirmed);
      close(
        "Besluit vastgelegd voor " +
          (p.legal_name ?? p.company_name) +
          " · " +
          statuses[ack.status] +
          " · " +
          ack.event_id.slice(0, 8),
      );
    } catch {
      setMode("unknown");
      confirm(false);
    }
  }
  return (
    <div className="space-y-5">
      <Back close={close} disabled={mode === "busy"} />
      <div className="rounded-2xl bg-accent px-5 py-4">
        <p className="font-bold text-brand">
          {statuses[p.status]} · {p.registration_country}
        </p>
        <h2 className="text-xl font-bold">{p.legal_name ?? p.company_name}</h2>
        <p>
          {p.store_name ?? p.company_name} · {p.application_id}
        </p>
        <p>
          Ingediend op {show(p.submitted_at)} · Bijgewerkt op {show(p.updated_at)} (Amsterdam)
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <section className={box + " space-y-3"}>
          <h3 className="text-lg font-bold">Inschrijving</h3>
          <p>
            {[
              a.legal_entity_type ? (legalForms[a.legal_entity_type] ?? "Anders") : null,
              a.address_line1,
              a.address_line2,
              a.postal_code,
              a.city,
              a.region,
              a.address_country,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <ul className="divide-y border-y">
            {a.identifiers.map((i) => (
              <li key={i.id} className="py-2">
                <div className="flex flex-wrap justify-between gap-2">
                  <strong>
                    {i.type === "vat"
                      ? "Btw"
                      : i.type === "kvk"
                        ? "KVK"
                        : i.country === "FR"
                          ? "SIREN"
                          : i.country === "BE"
                            ? "KBO / BCE"
                            : "Handelsregister"}{" "}
                    · {i.country}
                  </strong>
                  <span>{legends[i.verification_status]}</span>
                </div>
                <p className="font-mono">{i.display_value}</p>
              </li>
            ))}
          </ul>
          <p>
            Een geldig formaat is geen bewijs van inschrijving. Controleer de bedrijfsgegevens via
            de bevoegde registers.
          </p>
          {!complete && (
            <p role="status" className="font-semibold">
              Gegevens ontbreken of zijn tegenstrijdig. Een positief besluit is geblokkeerd.
            </p>
          )}
        </section>
        <section className={box + " space-y-3"}>
          <h3 className="text-lg font-bold">Verkoopplan</h3>
          <p>{p.intended_categories.join(" · ")}</p>
          <p>Verwachte bestellingen per maand · {p.expected_monthly_orders ?? "Onbekend"}</p>
          <p className="whitespace-pre-line">{p.business_summary}</p>
          {p.seller_note && (
            <div className="border-t pt-2">
              <strong>Toelichting van de verkoper</strong>
              <p className="whitespace-pre-line">{p.seller_note}</p>
            </div>
          )}
        </section>
      </div>
      <section className={box + " space-y-4"}>
        <h3 className="text-lg font-bold">Besluit</h3>
        {mode === "unknown" ? (
          <p role="alert">
            Geen betrouwbare bevestiging. Open het dossier opnieuw vanuit de lijst. Het besluit
            wordt niet automatisch herhaald.
          </p>
        ) : !options.length ? (
          <p>Voor deze status is geen besluit beschikbaar.</p>
        ) : !action ? (
          <div className="flex flex-wrap gap-2">
            {options.map((k) => (
              <Button
                className={controlStyle}
                type="button"
                variant="outline"
                key={k}
                disabled={positive(k) && !complete}
                onClick={() => {
                  choose(k);
                  write("");
                  confirm(false);
                }}
              >
                {choices[k]}
              </Button>
            ))}
          </div>
        ) : (
          <fieldset disabled={mode === "busy"} className="min-w-0 space-y-4">
            <legend className="font-bold">
              {choices[action]} · {p.legal_name ?? p.company_name}
            </legend>
            {needsReason(action) && (
              <label className="block font-semibold">
                Reden voor de verkoper
                <textarea
                  className={inputStyle}
                  rows={3}
                  value={reason}
                  onChange={(e) => {
                    write(e.target.value);
                    confirm(false);
                  }}
                  maxLength={500}
                  required
                />
                <span className="mt-1 block font-normal">
                  Gebruik geen contactgegevens. Maximaal 500 tekens.
                </span>
                {reason.trim() && !reasonOK(action, reason) && (
                  <span role="alert">Controleer de tekst en verwijder contactgegevens.</span>
                )}
              </label>
            )}
            <label className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                className="size-5 shrink-0"
                checked={confirmed}
                onChange={(e) => confirm(e.target.checked)}
              />
              <span>
                {positive(action)
                  ? "Ik heb de registers en bewijsstukken onafhankelijk gecontroleerd en bevestig dit besluit."
                  : "Ik heb het dossier gecontroleerd en bevestig dit besluit."}
              </span>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="button" className={controlStyle} disabled={!ready} onClick={commit}>
                {mode === "busy" ? "Besluit controleren…" : "Besluit vastleggen"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className={controlStyle}
                onClick={() => choose(null)}
              >
                Annuleren
              </Button>
            </div>
          </fieldset>
        )}
      </section>
      <details className={box}>
        <summary className="cursor-pointer rounded-lg py-3 font-semibold">
          Geschiedenis van de aanvraag
        </summary>
        <ol className="divide-y">
          {p.history.map((e, i) => (
            <li className="py-3" key={i}>
              <p>
                <strong>{legends[e.event_type] ?? "Wijziging"}</strong> ·{" "}
                {legends[e.actor_role] ?? "Medewerker"} · {show(e.occurred_at)}
              </p>
              {e.reason && <p>{e.reason}</p>}
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}
