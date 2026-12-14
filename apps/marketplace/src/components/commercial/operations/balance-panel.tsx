import { useRef, useState } from "react";
import {
  Landmark,
  TriangleAlert,
  CheckCircle2,
  Clock,
  ArrowRight,
  Pause,
  ShieldCheck,
} from "lucide-react";
import { commerceApi } from "../../../lib/commercial/server-adapter";
import { useShopCopy, useShopDate, useShopMoney } from "../shop/i18n";

const titles = {
  extract: "Onvoldoende saldo",
  supplement: "Er ontbreekt nog één cent",
  review: "Saldo aangevuld, tweede controle nodig",
  retry: "De terugbetaling kan opnieuw worden gecontroleerd",
  lookup: "De bevestiging is nog niet verwerkt",
  accounting: "Bevestigd, nog niet geboekt",
  complete: "Terugbetaald en geboekt",
  exception: "Controleer het saldo en de betaalbewijzen.",
};
const guidance = {
  extract:
    "Deze terugbetaling gebruikt alleen het saldo van de betrokken winkel. Lees het volgende testafschrift in.",
  supplement: "Ook bij een klein tekort blijft de terugbetaling geblokkeerd.",
  review: "Controleer beide bijschrijvingen en het bedrag van de creditnota.",
  retry: "Open de bestelling en controleer de oorspronkelijke terugbetaling.",
  lookup: "Controleer alleen het bestaande betaalbewijs bij de openstaande opdrachten.",
  accounting: "De winkel moet de terugbetaling nog boeken.",
  complete: "De bevestiging van de betaaldienst en de boeking komen overeen.",
  exception: "",
};
const action = {
  extract: "Testafschrift inlezen",
  supplement: "Aanvulling inlezen",
  review: "Controle bevestigen",
};
const posting = {
  payout: "Eerdere uitbetaling",
  hold: "Terugbetaling geblokkeerd",
  extract: "Bijschrijving volgens afschrift",
  supplement: "Aanvullende bijschrijving",
  review: "Saldo onafhankelijk gecontroleerd",
  refund: "Terugbetaling afgeschreven",
};
type Entry = {
  kind: keyof typeof posting;
  at: number;
  amountCents: number;
  reference?: string;
  mine?: boolean;
};
type Report = {
  stage: keyof typeof titles;
  revision: string;
  canApply: boolean;
  orderId: string;
  shop: string;
  otherShop: string;
  amountCents: number;
  balanceCents: number;
  deficitCents: number;
  otherBalanceCents: number;
  capturedCents: number;
  refundedCents: number;
  timeline: Entry[];
};
export type BalanceView = Report | { stage: "unavailable" };
type Props = {
  data: BalanceView;
  run: (fn: () => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
  showOrder: (id: string) => void;
};

function Amount({ cents, field }: { cents: number; field?: string }) {
  const money = useShopMoney();
  return (
    <bdi
      dir="ltr"
      data-testid={field}
      data-cents={cents}
      className="font-bold tabular-nums whitespace-nowrap"
    >
      {money(cents)}
    </bdi>
  );
}
function History({ data }: { data: Report }) {
  const copy = useShopCopy(),
    date = useShopDate();
  return (
    <ol className="divide-y divide-border">
      <li className="flex flex-wrap justify-between gap-2 py-2 font-medium">
        <span>{copy("Ontvangen betaling")}</span>
        <Amount cents={data.capturedCents} />
      </li>
      {data.timeline.map((e) => {
        const Icon = e.kind === "hold" ? Pause : e.kind === "review" ? ShieldCheck : null;
        const at = new Date(e.at);
        return (
          <li
            key={e.kind}
            data-testid={"balance-event-" + e.kind}
            className="flex flex-wrap items-baseline justify-between gap-1 py-2"
          >
            <div>
              <p className="font-medium">{copy(posting[e.kind])}</p>
              <div className="text-xs text-muted-foreground">
                {e.reference && (
                  <>
                    <bdi>{e.reference}</bdi>
                    {" · "}
                  </>
                )}
                <time dateTime={at.toISOString()}>{date.format(at)}</time>
              </div>
            </div>
            {Icon ? (
              <Icon size={16} aria-hidden className="text-primary" />
            ) : (
              <Amount cents={e.amountCents} />
            )}
          </li>
        );
      })}
    </ol>
  );
}
function Acknowledge({ data, apply }: { data: Report; apply: () => void }) {
  const copy = useShopCopy(),
    [checked, setChecked] = useState(false);
  const { stage, canApply } = data;
  if (stage !== "extract" && stage !== "supplement" && stage !== "review") return null;
  if (!canApply)
    return (
      <p role="status" data-testid="balance-operator" className="font-semibold">
        {copy(
          stage === "review"
            ? "Een andere beheerder moet dit beoordelen."
            : "Dezelfde beheerder moet de aanvulling inlezen.",
        )}
      </p>
    );
  return (
    <>
      {stage === "review" && (
        <label className="flex gap-2 items-start font-medium">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 shrink-0"
            checked={checked}
            data-testid="balance-verify"
            onChange={(e) => setChecked(e.target.checked)}
          />
          {copy("Ik heb de twee bijschrijvingen met de creditnota vergeleken.")}
        </label>
      )}
      <button
        type="button"
        className="brv-cta"
        data-testid="balance-apply"
        disabled={stage === "review" && !checked}
        onClick={apply}
      >
        {copy(action[stage])}
      </button>
    </>
  );
}

export function BalancePanel({ data, run, reload, showOrder }: Props) {
  const copy = useShopCopy(),
    [warning, warn] = useState("");
  const focus = useRef<HTMLHeadingElement>(null);
  if (data.stage === "unavailable")
    return (
      <h2 id="balance-title" tabIndex={-1} className="font-bold text-red-900" role="alert">
        {copy(titles.exception)}
      </h2>
    );
  const { stage, revision } = data;
  const apply = () =>
    void run(async () => {
      warn("");
      try {
        await commerceApi("admin/test-balance", { step: stage, revision });
      } catch (e) {
        warn(e instanceof Error ? e.message : titles.exception);
      }
      await reload();
      requestAnimationFrame(() => focus.current?.focus());
    });
  const problem = data.deficitCents > 0 || stage === "exception",
    done = stage === "complete";
  const Icon = problem ? TriangleAlert : done ? CheckCircle2 : Clock;
  return (
    <section
      data-testid="test-balance"
      data-stage={stage}
      aria-labelledby="balance-title"
      className="min-w-0 space-y-4 rounded-2xl border border-border bg-white p-4 text-sm [overflow-wrap:anywhere] sm:p-6"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="balance-title"
            tabIndex={-1}
            ref={focus}
            className="flex items-center gap-2 text-xl font-bold"
          >
            <Landmark aria-hidden size={21} className="shrink-0 text-primary" />
            {copy("Terugbetaling na uitbetaling")}
          </h2>
          <p className="mt-1 text-muted-foreground">
            {copy("Testrekening per winkel. Er wordt geen geld overgemaakt.")}
          </p>
        </div>
        <button
          className="brv-cta-quiet"
          type="button"
          data-testid="balance-order"
          onClick={() => showOrder(data.orderId)}
        >
          {copy("Naar bestelling")} <ArrowRight aria-hidden size={15} className="rtl:rotate-180" />
        </button>
      </header>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-8">
        <div className="@container min-w-0 space-y-3">
          <div>
            <h3 className="text-base font-bold text-primary">{copy(data.shop)}</h3>
            <bdi className="text-xs text-muted-foreground">{data.orderId}</bdi>
          </div>
          <dl className="grid grid-cols-1 gap-2 @xs:grid-cols-2">
            {(
              [
                ["Bedrag creditnota", data.amountCents, "balance-credit"],
                ["Beschikbaar saldo", data.balanceCents, "balance-free"],
                ["Resterend tekort", data.deficitCents, "balance-gap"],
                ["Terugbetaald door betaaldienst", data.refundedCents, "balance-return"],
              ] as const
            ).map(([label, cents, test]) => (
              <div
                key={test}
                className={
                  "flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-xl p-3 @xs:flex-col @xs:items-start " +
                  (test === "balance-gap" && problem
                    ? "bg-amber-100 text-amber-950"
                    : "bg-slate-50")
                }
              >
                <dt className="text-xs font-medium">{copy(label)}</dt>
                <dd className="text-base sm:text-lg">
                  <Amount cents={cents} field={test} />
                </dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap justify-between gap-1 rounded-xl border border-dashed p-3">
            <span>
              {copy("Afzonderlijk saldo")} · {copy(data.otherShop)}
            </span>
            <Amount cents={data.otherBalanceCents} field="balance-other" />
          </div>
          <div
            role="status"
            className={
              "flex items-start gap-2 rounded-xl p-3 " +
              (problem
                ? "bg-amber-50 text-amber-950"
                : done
                  ? "bg-emerald-50 text-emerald-900"
                  : "bg-blue-50 text-blue-950")
            }
          >
            <Icon aria-hidden size={18} className="shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">{copy(titles[stage])}</p>
              {guidance[stage] && <p className="mt-1">{copy(guidance[stage])}</p>}
            </div>
          </div>
          {warning && (
            <p data-testid="balance-warning" role="alert" className="font-semibold text-red-900">
              {copy(warning)}
            </p>
          )}
        </div>
        <div className="min-w-0 space-y-3" data-testid="balance-statement">
          <History data={data} />
          <p className="flex flex-wrap justify-between gap-1 border-t-2 py-2 font-bold">
            {copy("Beschikbaar saldo")} <Amount cents={data.balanceCents} />
          </p>
          <Acknowledge key={revision} data={data} apply={apply} />
        </div>
      </div>
    </section>
  );
}
