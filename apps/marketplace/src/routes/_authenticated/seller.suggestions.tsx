import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useVerifiedBuyer } from "@/hooks/use-verified-buyer";
import { Button } from "@/components/ui/button";
import { formatEur } from "@/lib/format";
import { decideDraft, sellerDrafts, type SellerDraft } from "@/lib/catalog/seller-suggestions";
import { validCopy } from "@/lib/catalog/seller-fields";

export const Route = createFileRoute("/_authenticated/seller/suggestions")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Voorstellen beoordelen — BORVAT" }, { name: "robots", content: "noindex" }],
  }),
  component: SuggestionsPage,
});
const date = new Intl.DateTimeFormat("nl-NL", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Amsterdam",
});
const percent = (n: number | null) =>
  n === null
    ? "—"
    : new Intl.NumberFormat("nl-NL", { style: "percent", maximumFractionDigits: 2 }).format(
        n / 10000,
      );
function SuggestionsPage() {
  const actor = useVerifiedBuyer();
  return (
    <section className="container mx-auto max-w-3xl space-y-4 px-4 py-6" lang="nl">
      <Link className="text-sm font-bold text-brand underline" to="/seller/products">
        Mijn producten
      </Link>
      <h1 className="text-2xl font-bold">Voorstellen beoordelen</h1>
      <p>
        Vergelijk de huidige en de voorgestelde waarde. Bevestig een wijziging pas na controle.
        Tijden zijn in de tijdzone van Amsterdam.
      </p>
      {actor.id ? (
        <Inbox key={actor.id} seller={actor.id} />
      ) : (
        <p role="status">
          {actor.phase === "loading"
            ? "Account controleren…"
            : "Je account kon niet worden gecontroleerd."}
        </p>
      )}
    </section>
  );
}
function Inbox({ seller }: { seller: string }) {
  const [page, setPage] = useState(0);
  const [revision, refresh] = useState(0);
  const [message, setMessage] = useState("");
  const q = useQuery({
    queryKey: ["seller-proposals", seller, page, revision],
    queryFn: () => sellerDrafts(supabase, seller, page),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const reload = () => refresh((n) => n + 1);
  return (
    <>
      {message && (
        <p role="status" className="rounded-lg bg-muted p-3">
          {message}
        </p>
      )}
      {q.isPending ? (
        <p role="status">Voorstellen ophalen…</p>
      ) : q.isError ? (
        <div role="alert" data-testid="proposal-error">
          Voorstellen konden niet worden gecontroleerd.{" "}
          <Button variant="outline" onClick={reload}>
            Opnieuw laden
          </Button>
        </div>
      ) : !q.data.rows.length ? (
        <p>Geen openstaande voorstellen op deze pagina.</p>
      ) : (
        q.data.rows.map((row) => (
          <Proposal
            key={row.id}
            row={row}
            done={(text) => {
              setMessage(text);
              reload();
            }}
          />
        ))
      )}
      {(page > 0 || q.data?.more) && (
        <nav aria-label="Pagina’s met voorstellen" className="flex flex-wrap items-center gap-3">
          <Button disabled={!page} variant="outline" onClick={() => setPage(page - 1)}>
            Vorige
          </Button>
          <span>Pagina {page + 1}</span>
          <Button disabled={!q.data?.more} variant="outline" onClick={() => setPage(page + 1)}>
            Volgende
          </Button>
        </nav>
      )}
    </>
  );
}

function Proposal({ row, done }: { row: SellerDraft; done: (message: string) => void }) {
  const [choice, choose] = useState<boolean | null>(null);
  const [feedback, edit] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const lock = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const action = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (choice !== null) action.current?.focus();
  }, [choice]);
  async function send() {
    if (choice === null || lock.current) return;
    if (feedback.trim() && !validCopy(feedback.trim(), "note")) {
      setError("Geef alleen feedback over dit voorstel, zonder contactgegevens of links.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await decideDraft(supabase, row.seller, row, choice, feedback.trim());
      done(choice ? "Je wijziging is bevestigd." : "Voorstel afgewezen.");
    } catch {
      setUncertain(true);
      setError(
        "Geen bevestiging ontvangen. Controleer het artikel en laad de lijst opnieuw voordat je verdergaat.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const kind = {
    price: "Prijs",
    title: "Titel",
    description: "Beschrijving",
    outdated: "Te controleren",
  }[row.kind];
  return (
    <article
      data-testid={"proposal-" + row.id}
      className="space-y-4 rounded-2xl border border-border bg-card p-4 text-sm [overflow-wrap:anywhere] sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
        <strong>{kind}</strong>
        <time dateTime={row.created}>{date.format(new Date(row.created))}</time>
      </div>
      <h2 tabIndex={-1} ref={heading} className="text-lg font-bold">
        {row.title || "Artikel niet beschikbaar"}
      </h2>
      {row.kind === "outdated" ? (
        <p className="rounded-lg bg-muted p-3">
          Het artikel, de versie of de berekening kon niet worden bevestigd. Vraag een nieuw
          voorstel aan.
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {([false, true] as const).map((after) => {
              const key = after ? "after" : "before";
              return (
                <div key={key} className="rounded-xl bg-muted p-3">
                  <h3 className="mb-1 font-semibold text-muted-foreground">
                    {after ? "Voorgesteld" : "Huidig"}
                  </h3>
                  {row.kind === "price" ? (
                    <>
                      <p className="text-lg font-extrabold">{formatEur(row[key].priceCents)}</p>
                      <p>Geschatte winst {formatEur(row[key].profitCents)}</p>
                      <p>Marge {percent(row[key].marginBps)}</p>
                    </>
                  ) : (
                    <p className="whitespace-pre-line">{row[key] || "Leeg"}</p>
                  )}
                </div>
              );
            })}
          </div>
          {row.kind === "price" && <Assumptions row={row} />}
          {row.note && <p className="text-muted-foreground">{row.note}</p>}
        </>
      )}
      {choice === null ? (
        <div className="flex flex-wrap justify-end gap-3">
          <Button data-testid={"reject-" + row.id} variant="outline" onClick={() => choose(false)}>
            Afwijzen
          </Button>
          {row.kind !== "outdated" && (
            <Button data-testid={"accept-" + row.id} onClick={() => choose(true)}>
              Wijziging bekijken
            </Button>
          )}
        </div>
      ) : (
        <div data-testid="decision" className="space-y-3 rounded-xl border border-border p-3">
          <h3 tabIndex={-1} ref={action} className="font-bold">
            {choice ? "Dit voorstel toepassen op dit artikel?" : "Dit voorstel afwijzen?"}
          </h3>
          {choice && (
            <p>
              Ook een zichtbaar artikel kan direct wijzigen. Controleer de huidige en voorgestelde
              waarde hierboven.
            </p>
          )}
          <label className="block">
            Feedback (optioneel)
            <textarea
              maxLength={500}
              value={feedback}
              rows={2}
              disabled={busy}
              onChange={(e) => edit(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-border bg-background p-2"
            />
          </label>
          {error && (
            <p data-testid="decision-error" role="alert">
              {error}
              {uncertain && (
                <Button variant="link" onClick={() => done("")}>
                  Opnieuw laden
                </Button>
              )}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-3">
            <Button
              data-testid="decision-back"
              disabled={busy}
              variant="outline"
              onClick={() => {
                choose(null);
                if (uncertain) done("");
                setError("");
                heading.current?.focus();
              }}
            >
              Terug
            </Button>
            <Button data-testid="decision-confirm" disabled={busy || uncertain} onClick={send}>
              {busy ? "Controleren…" : choice ? "Ja, toepassen" : "Ja, afwijzen"}
            </Button>
          </div>
        </div>
      )}
    </article>
  );
}
function Assumptions({ row }: { row: Extract<SellerDraft, { kind: "price" }> }) {
  const c = row.scenario;
  return (
    <details>
      <summary
        data-testid={"assumptions-" + row.id}
        className="cursor-pointer font-bold text-brand underline"
      >
        Kosten en aannames per verkoopeenheid
      </summary>
      <dl className="my-3 divide-y divide-border">
        {[
          ["Inkoop", formatEur(c.purchaseCents)],
          ["Verzending en verpakking", formatEur(c.shippingCents)],
          ["Opslag", formatEur(c.storageCents)],
          ["Verwachte retourkosten", formatEur(c.returnsCents)],
          ["Overige kosten", formatEur(c.otherCents)],
          ["Btw", percent(c.vatBps)],
          [
            c.feeBase === "gross"
              ? "Commissie over prijs incl. btw"
              : "Commissie over prijs excl. btw",
            percent(c.feeBps),
          ],
          ["Gewenste marge", percent(c.targetBps)],
        ].map(([label, v]) => (
          <div key={label} className="flex flex-wrap justify-between gap-2 py-2">
            <dt>{label}</dt>
            <dd className="font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      <p>
        De marge is berekend op de prijs excl. btw. Netto-omzet en marge zijn naar beneden afgerond,
        commissie naar boven. De uitbetaling wordt apart berekend.
      </p>
    </details>
  );
}
