import { useState } from "react";
import { CircleAlert, CheckCircle2 } from "lucide-react";
import { commerceApi } from "../../../lib/commercial/server-adapter";
import { useShopCopy, useShopMoney, useShopDate } from "../shop/i18n";
const states = {
  open: "Nog te controleren",
  reviewing: "In onderzoek",
  escalated: "Nader onderzoek nodig",
  verified: "Gecontroleerd bij de betaalprovider",
};
const labels: Record<string, string> = {
  UNKNOWN_ORDER: "Bestelnummer onbekend",
  PAYMENT_AMOUNT_MISMATCH: "Bedrag of valuta wijkt af",
  PAYMENT_REFERENCE_MISMATCH: "Betaalreferentie wijkt af",
  REFERENCE: "Betaalreferentie wijkt af",
  INVALID_PAYMENT_TRANSITION: "Tegenstrijdige betaalstatus",
  PAID_LOCALLY_NOT_AT_PROVIDER: "Tegenstrijdige betaalstatus",
  IDEMPOTENCY_CONFLICT: "Dezelfde gebeurtenis bevat andere gegevens",
  RESERVATION_EXPIRED: "Voorraadreservering verlopen",
  CREDIT_NOT_CONFIRMED: "Ontbrekende creditnota",
  RESERVATION_NOT_CONFIRMED: "De voorraadreservering is nog niet bevestigd.",
  ORDER_CANCELLATION_PENDING:
    "De annulering wordt nog gecontroleerd. Er is geen nieuwe betaling toegestaan.",
};
type Issue = {
  event_id: string;
  order_id: string | null;
  amount: number | null;
  reference: string | null;
  provider: string | null;
  kind: string;
  status: string | null;
  review_state: keyof typeof states;
  at: number;
  reviewer: string | null;
  mine: boolean;
  canClaim: boolean;
};
type LateCase = {
  eventId: string;
  revision: string;
  order: string;
  step: "investigate" | "ready" | "retry" | "blocked" | "confirmed";
  amountCents: number;
  observedAt: number;
  releasedAt?: number;
  canConfirm: boolean;
};
export type ReviewQueue = {
  lateCases?: LateCase[];
  paymentExceptions: Issue[];
  openExceptionCount: number;
  providerConfigured: boolean;
  reviewPage: number;
  reviewPages: number;
};

export function PaymentReviewPanel({
  queue,
  run,
  reload,
}: {
  queue: ReviewQueue;
  run: (fn: () => Promise<unknown>) => Promise<void>;
  reload: (page?: number) => Promise<void>;
}) {
  const copy = useShopCopy(),
    money = useShopMoney(),
    date = useShopDate();
  const { openExceptionCount, paymentExceptions, reviewPage, reviewPages } = queue;
  const act = (issue: Issue, action: "claim" | "escalate" | "verify") =>
    void run(async () => {
      await commerceApi("admin/payment-review", { eventId: issue.event_id, action });
      await reload(reviewPage);
    });
  if (!paymentExceptions.length) return null;
  return (
    <section
      aria-label={copy("Betaalcontrole")}
      data-testid="payment-reviews"
      className="space-y-3 rounded-xl border border-border bg-card p-4 text-sm sm:p-5"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{copy("Betaalcontrole")}</h2>
        <span className="op-state review">
          {copy("Nog te controleren")} · {openExceptionCount}
        </span>
      </header>
      <p>
        {!queue.lateCases?.length && copy("De controle wijzigt geen betaling of voorraad.")}{" "}
        {!queue.providerConfigured &&
          copy(
            "Geen betaalprovider gekoppeld. Hier kun je alleen de controle toewijzen of markeren.",
          )}
      </p>
      <div className="divide-y divide-border">
        {paymentExceptions.map((issue) => {
          const late = queue.lateCases?.find((row) => row.eventId === issue.event_id);
          const resolved = issue.review_state === "verified";
          const status = copy(states[issue.review_state]);
          return (
            <article
              key={issue.event_id}
              data-testid={"issue-" + issue.event_id}
              data-state={issue.review_state}
              className="min-w-0 space-y-3 py-4 [overflow-wrap:anywhere]"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="flex gap-2 font-bold">
                  {resolved ? (
                    <CheckCircle2 className="shrink-0 text-success" size={18} />
                  ) : (
                    <CircleAlert className="shrink-0 text-amber-800" size={18} />
                  )}
                  {copy(
                    late
                      ? resolved
                        ? "Late betaling terugbetaald"
                        : "Late betaling in onderzoek"
                      : (labels[issue.kind] ?? "Betaalcontrole"),
                  )}
                </h3>
                {issue.amount !== null && <bdi className="font-bold">{money(issue.amount)}</bdi>}
              </div>
              <p>
                {status}{" "}
                {issue.reviewer && (
                  <>
                    {" "}
                    · {copy("Behandelaar")} <bdi>{issue.reviewer}</bdi>
                  </>
                )}
              </p>
              <p className="text-xs text-muted-foreground">
                <time dateTime={new Date(issue.at).toISOString()}>
                  {date.format(new Date(issue.at))}
                </time>{" "}
                · <bdi>{issue.order_id}</bdi> · <bdi>{issue.provider}</bdi>
              </p>
              <details>
                <summary className="cursor-pointer font-semibold text-primary">
                  {copy("Referenties")}
                </summary>
                <p dir="ltr" className="mt-1 break-all font-mono text-xs">
                  {issue.event_id} · {issue.kind} · {issue.reference} · {issue.status}
                </p>
              </details>
              {!resolved && (
                <div className="flex flex-wrap gap-3">
                  {issue.canClaim && (
                    <button
                      type="button"
                      className="brv-cta"
                      data-testid="review-claim"
                      onClick={() => act(issue, "claim")}
                    >
                      {copy("Aan mij toewijzen")}
                    </button>
                  )}
                  {issue.mine && issue.review_state !== "escalated" && (
                    <button
                      type="button"
                      className="brv-cta-quiet"
                      data-testid="review-escalate"
                      onClick={() => act(issue, "escalate")}
                    >
                      {copy("Voor nader onderzoek markeren")}
                    </button>
                  )}
                  {issue.mine &&
                    !late &&
                    queue.providerConfigured &&
                    ["PAID_LOCALLY_NOT_AT_PROVIDER", "INVALID_PAYMENT_TRANSITION"].includes(
                      issue.kind,
                    ) && (
                      <button
                        type="button"
                        className="brv-cta"
                        data-testid="review-verify"
                        onClick={() => act(issue, "verify")}
                      >
                        {copy("Opnieuw controleren bij provider")}
                      </button>
                    )}
                </div>
              )}
              {late && (
                <LateNotice
                  data={late}
                  key={late.revision}
                  run={run}
                  reload={() => reload(reviewPage)}
                />
              )}
            </article>
          );
        })}
      </div>
      {reviewPages > 1 && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            className="brv-cta-quiet"
            disabled={reviewPage === 1}
            onClick={() => void run(() => reload(reviewPage - 1))}
          >
            {copy("Vorige")}
          </button>
          <span>
            {copy("Pagina")} {reviewPage} / {reviewPages}
          </span>
          <button
            className="brv-cta-quiet"
            disabled={reviewPage >= reviewPages}
            onClick={() => void run(() => reload(reviewPage + 1))}
          >
            {copy("Volgende")}
          </button>
        </div>
      )}
    </section>
  );
}

function LateNotice({
  data,
  run,
  reload,
}: {
  data: LateCase;
  run: (fn: () => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const copy = useShopCopy(),
    money = useShopMoney(),
    date = useShopDate();
  const [checked, confirm] = useState(false);
  const { eventId, revision, step, canConfirm } = data;
  const done = step === "confirmed";
  const apply = () =>
    void run(async () => {
      if (!checked || !canConfirm) return;
      try {
        await commerceApi("admin/expired-refund", { eventId, revision });
      } finally {
        await reload();
      }
    });
  const status = {
    blocked: "De vrijgave of de betaling kon niet worden gecontroleerd.",
    confirmed: "De betaaldienst heeft de volledige terugbetaling bevestigd.",
    investigate:
      "Wijs de melding aan jezelf toe en markeer die voor nader onderzoek. Een tweede beheerder kan daarna de testbetaling terugbetalen.",
    retry: "De bevestiging ontbreekt. Controleer de oorspronkelijke terugbetaling opnieuw.",
    ready: "",
  }[step];
  return (
    <section
      aria-label={copy("Terugbetaling na annulering")}
      data-testid="late-case"
      data-step={step}
      className={
        "space-y-3 rounded-xl border p-3 sm:p-4 " +
        (done
          ? "border-emerald-200 bg-emerald-50 text-emerald-950"
          : "border-blue-200 bg-blue-50 text-blue-950")
      }
    >
      <div className="flex items-center flex-wrap justify-between gap-2 text-base font-bold">
        <h4>{copy("Terugbetaling na annulering")}</h4>
        <bdi data-testid="late-value">{money(data.amountCents)}</bdi>
      </div>
      <p>
        {copy(
          "Deze testbestelling blijft geannuleerd. De voorraad wordt niet opnieuw gereserveerd.",
        )}
      </p>
      <dl className="divide-y divide-blue-100 rounded-lg bg-white px-3 text-sm">
        {(
          [
            ["Voorraad vrijgegeven", data.releasedAt],
            ["Betaalmelding ontvangen", data.observedAt],
          ] as const
        ).map(([label, stamp]) =>
          stamp ? (
            <div key={label} className="flex flex-wrap justify-between gap-x-2 gap-y-1 py-2">
              <dt>{copy(label)}</dt>
              <dd className="font-semibold">
                <time dateTime={new Date(stamp).toISOString()}>{date.format(new Date(stamp))}</time>
              </dd>
            </div>
          ) : null,
        )}
      </dl>
      {status && (
        <p role="status" className="font-semibold">
          {copy(status)}
        </p>
      )}
      {canConfirm ? (
        <>
          <label className="flex items-start gap-2 font-medium">
            <input
              type="checkbox"
              data-testid="late-check"
              className="mt-0.5 h-5 w-5 shrink-0"
              checked={checked}
              onChange={(e) => confirm(e.currentTarget.checked)}
            />
            {copy("Ik heb het bedrag en de vrijgave van de voorraad gecontroleerd.")}
          </label>
          <button
            type="button"
            className="brv-cta"
            data-testid="late-refund"
            disabled={!checked}
            onClick={apply}
          >
            {copy(step === "retry" ? "Terugbetaling controleren" : "Testbetaling terugbetalen")}
          </button>
        </>
      ) : (
        (step === "ready" || step === "retry") && (
          <p className="font-bold">{copy("Een andere beheerder moet dit beoordelen.")}</p>
        )
      )}
      <p className="text-xs">{copy("Geen echt geld overgemaakt.")}</p>
    </section>
  );
}
