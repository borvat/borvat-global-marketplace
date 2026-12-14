import { useRef, useState } from "react";
import {
  Check,
  Download,
  Landmark,
  ArrowRight,
  ClipboardList,
  CalendarDays,
  FileCheck2,
  AlertCircle,
} from "lucide-react";
import { commerceApi } from "../../../lib/commercial/server-adapter";
import { useShopCopy, useShopDate, useShopMoney, useShopLanguage } from "../shop/i18n";

const headings = {
  provider: "Twee afwijkingen bij hetzelfde totaal",
  bank: "De bank heeft nog niet alles bijgeschreven",
  close: "Beide opgaven komen overeen",
  complete: "Dag gecontroleerd",
  changed: "De gegevens zijn veranderd. Controleer de oorspronkelijke stukken opnieuw.",
  blocked: "De dag blijft open. Controleer de ontbrekende of afwijkende bewijsstukken.",
};
const buttons = {
  provider: "Gecorrigeerde opgave aanvaarden",
  bank: "Bijschrijving koppelen",
  close: "Controle afronden",
};
type Step = keyof typeof buttons;
type Change = {
  orderId: string;
  receipt: string;
  provider: number;
  shop: number;
  corrected?: number;
};
type Line = {
  orderId: string;
  receipt: string;
  kind: "capture" | "refund";
  at: string;
  shop: number;
  provider: number;
  issue: string | null;
  difference: number;
  feeDifference: number;
};
type Fees = { grossFee: number; reversed: number; netFee: number; remaining: number };
type Order = Partial<Fees> & {
  id: string;
  country: string;
  seller: string;
  matched: boolean;
  invoice?: number;
  credit?: number;
};
type Receipt = { id: string; amountCents: number };
type Total = { captured: number; refunded: number; fees: number; net: number };
type Report = {
  day: string;
  hours: number;
  lines: Line[];
  transfer: { batch: string; amountCents: number };
  receipts: Receipt[];
  provider: Total;
  shop: Total;
  received: number;
  bankDifference: number;
  providerDifference: number;
  documents: Fees & { orders: Order[]; held: number; unresolved: number };
};
type Data = {
  revision: string;
  stage: keyof typeof headings;
  reason?: string;
  allowed: boolean;
  report: Report;
  opening: { differences: Change[]; bankDifference: number };
  proposal?: { differences?: Change[]; receipt?: Receipt };
  history: { step: Step; at: string; signature: string }[];
};
export type DayView = Data | { stage: "unavailable" };
type Props = {
  data: DayView;
  run: (fn: () => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
  showOrder: (id: string) => void;
};
const summary = "cursor-pointer py-2 font-semibold text-primary";
const sub = "text-xs text-muted-foreground";
function Currency({ value, delta = false }: { value: number; delta?: boolean }) {
  const money = useShopMoney();
  return (
    <bdi dir="ltr" data-cents={value} className="whitespace-nowrap font-bold tabular-nums">
      {delta && value > 0 ? "+" : ""}
      {money(value)}
    </bdi>
  );
}
function Pair({
  label,
  value,
  delta = false,
  accent = "",
}: {
  label: string;
  value: number;
  delta?: boolean;
  accent?: string;
}) {
  const copy = useShopCopy();
  return (
    <div className={"flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-1 " + accent}>
      <dt>{copy(label)}</dt>
      <dd>
        <Currency value={value} delta={delta} />
      </dd>
    </div>
  );
}
function Process({ data }: { data: Data }) {
  const copy = useShopCopy();
  const labels = ["Betaaldienst", "Bankafschrift", "Tweede controle"];
  return (
    <ol className="grid gap-1 sm:grid-cols-3" data-testid="day-steps">
      {labels.map((key, i) => {
        const done = i < data.history.length,
          active = i === data.history.length && data.reason;
        return (
          <li
            key={key}
            aria-current={active ? "step" : undefined}
            className={
              "flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold " +
              (done
                ? "bg-emerald-50 text-emerald-900"
                : active
                  ? "bg-primary text-white"
                  : "bg-surface")
            }
          >
            {done ? (
              <>
                <Check size={16} aria-hidden />
                <span className="sr-only">{copy("Bewijsstukken gecontroleerd")} · </span>
              </>
            ) : (
              <span aria-hidden>{i + 1}</span>
            )}
            {copy(key)}
          </li>
        );
      })}
    </ol>
  );
}
function Corrections({ data }: { data: Data }) {
  const copy = useShopCopy();
  const rows = data.proposal?.differences ?? data.opening.differences;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {rows.map((x) => (
        <div
          data-testid="day-change"
          className="min-w-0 rounded-xl border border-border bg-white p-3"
          key={x.orderId + x.receipt}
        >
          <p className={sub}>
            <strong>{data.report.documents.orders.find((o) => o.id === x.orderId)?.country}</strong>{" "}
            ·{" "}
            <bdi dir="ltr">
              {x.orderId.slice(-10)} / {x.receipt}
            </bdi>
          </p>
          <dl className="mt-2">
            <Pair label="Winkelbedrag" value={x.shop} />
            <Pair label="Eerste opgave" value={x.provider} />
            <Pair
              accent="text-amber-950"
              label="Verschil per regel"
              delta
              value={x.provider - x.shop}
            />
            {x.corrected != null && (
              <Pair
                accent="border-t border-border pt-1 text-emerald-900"
                label="Correctie betaaldienst"
                value={x.corrected}
              />
            )}
          </dl>
        </div>
      ))}
      {rows.length === 0 && <p>{copy("Bewijsstukken gecontroleerd")}</p>}
    </div>
  );
}
function Bank({ data }: { data: Data }) {
  const copy = useShopCopy();
  const { transfer, receipts, bankDifference } = data.report;
  const extra = data.proposal?.receipt;
  return (
    <div className="rounded-xl border border-border bg-white px-3 py-2">
      <p className={"flex items-center gap-2 " + sub}>
        <Landmark size={16} aria-hidden />
        <bdi>{transfer.batch}</bdi>
      </p>
      <dl className="mt-1">
        <Pair label="Overboeking" value={transfer.amountCents} />
        {receipts.map((r) => (
          <Pair key={r.id} label={r.id} value={r.amountCents} />
        ))}
        <Pair
          accent="mt-1 border-t border-border"
          label="Verschil met de overboeking"
          delta
          value={bankDifference}
        />
      </dl>
      {extra && (
        <div
          data-testid="day-supplement"
          className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface p-3"
        >
          <div>
            <strong>{copy("Aanvullende bijschrijving")}</strong>
            <p className={sub}>
              <bdi dir="ltr">{extra.id}</bdi>
            </p>
          </div>
          <Currency delta value={extra.amountCents} />
        </div>
      )}
    </div>
  );
}
function OrderLink({ order, open }: { order: Order; open: Props["showOrder"] }) {
  return (
    <button
      type="button"
      className="inline-flex min-h-10 items-center gap-1 text-start font-bold text-primary underline underline-offset-2"
      onClick={() => open(order.id)}
      title={order.id}
    >
      <bdi dir="ltr">
        {order.country} · {order.id.slice(-10)}
      </bdi>
      <ArrowRight aria-hidden size={15} className="shrink-0 rtl:rotate-180" />
    </button>
  );
}

function Records({ data, showOrder }: { data: Data; showOrder: Props["showOrder"] }) {
  const copy = useShopCopy(),
    language = useShopLanguage(),
    date = useShopDate();
  const { documents, lines, shop } = data.report;
  const clock = new Intl.DateTimeFormat(language, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Amsterdam",
    timeZoneName: "shortOffset",
    hourCycle: "h23",
  });
  return (
    <div className="divide-y divide-border">
      <details data-testid="day-movements" className="py-1">
        <summary className={summary}>
          {copy("Betalingen en terugbetalingen")} · {lines.length}
        </summary>
        <p className={sub}>
          {copy(
            "Alle tijdstippen volgen de klok in Amsterdam. Bij de overgang naar wintertijd komt hetzelfde uur twee keer voor.",
          )}
        </p>
        <ul className="divide-y divide-border">
          {lines
            .slice()
            .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
            .map((x, i) => {
              const order = documents.orders.find((o) => o.id === x.orderId);
              return (
                <li
                  key={i}
                  data-testid="day-line"
                  className="grid items-start gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] sm:gap-5"
                >
                  <div>
                    <p className="font-semibold">
                      {copy(x.kind === "capture" ? "Betaling ontvangen" : "Terugbetaling")}
                    </p>
                    {order && <OrderLink order={order} open={showOrder} />}
                    <div className={sub}>
                      <time dateTime={x.at} dir="auto">
                        {clock.format(new Date(x.at))}
                      </time>{" "}
                      · <bdi dir="ltr">{x.receipt}</bdi>
                    </div>
                  </div>
                  <div className="min-w-0">
                    <dl>
                      <Pair label="Winkelbedrag" value={x.shop} />
                      <Pair label="Betaaldienst" value={x.provider} />
                      {x.issue && (
                        <Pair
                          label="Verschil per regel"
                          delta
                          value={x.difference}
                          accent="font-bold text-amber-950"
                        />
                      )}
                      {x.feeDifference !== 0 && (
                        <Pair
                          label="Testkosten betaaldienst · € 0,25 per betaling"
                          value={x.feeDifference}
                          delta
                        />
                      )}
                    </dl>
                    {x.issue && (
                      <p className="flex items-center gap-1 text-xs font-semibold text-amber-950">
                        <AlertCircle aria-hidden size={14} />
                        {copy("Afwijkend bewijsstuk")}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
        </ul>
      </details>
      <details data-testid="day-documents" className="py-1">
        <summary className={summary}>{copy("Kosten en bewijsstukken")}</summary>
        <div className="grid gap-4 md:grid-cols-2">
          <dl className="self-start rounded-xl bg-surface p-3">
            <Pair label="Ontvangen van kopers" value={shop.captured} />
            <Pair label="Terugbetaald aan kopers" value={-shop.refunded} />
            <Pair label="Testkosten betaaldienst · € 0,25 per betaling" value={-shop.fees} />
            <Pair
              label="Nettobedrag winkel"
              value={shop.net}
              accent="mt-1 border-t border-border font-bold"
            />
          </dl>
          {data.stage !== "bank" && <Bank data={data} />}
        </div>
        <h4 className="mt-5 font-bold">{copy("Overzicht winkels")}</h4>
        <p className={sub}>
          {copy(
            "Deze verdeling is een rekenvoorbeeld. De commissie staat los van de kosten van de betaaldienst.",
          )}
        </p>
        <dl className="mt-2 mb-4 rounded-xl border border-border p-3">
          <Pair label="Voorbeeldcommissie op artikelen" value={documents.grossFee} />
          <Pair label="Teruggeboekte commissie" value={-documents.reversed} />
          <Pair
            label="Resterende commissie"
            value={documents.netFee}
            accent="border-t border-border"
          />
          <Pair label="Resterend bedrag van de winkels" value={documents.remaining} />
        </dl>
        <ul className="grid gap-2 sm:grid-cols-2">
          {documents.orders.map((o) => (
            <li key={o.id} className="rounded-xl bg-surface px-3 pb-3" data-testid="day-order">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <OrderLink order={o} open={showOrder} />
                <bdi dir="ltr" className={sub}>
                  {o.seller}
                </bdi>
              </div>
              {o.matched ? (
                <dl>
                  <Pair label="Winkelbedrag" value={o.invoice ?? 0} />
                  <Pair label="Terugbetaald aan kopers" value={o.credit ?? 0} />
                  <Pair label="Resterende commissie" value={o.netFee ?? 0} />
                </dl>
              ) : (
                <p>{copy("Nog te beoordelen")}</p>
              )}
            </li>
          ))}
        </ul>
      </details>
      <details data-testid="day-timeline" className="py-1">
        <summary className={summary}>
          {copy("Controleverloop")} · {data.history.length}
        </summary>
        {data.stage !== "provider" && <Corrections data={data} />}
        <dl className="my-2">
          <Pair
            label="Verschil op het eerste bankafschrift"
            value={data.opening.bankDifference}
            delta
          />
        </dl>
        <ol className="divide-y divide-border">
          {data.history.map((h) => (
            <li
              key={h.signature}
              className="flex flex-wrap items-center justify-between gap-2 py-2"
              data-testid="day-event"
            >
              <strong>{copy("test-day-" + h.step)}</strong>
              <time dateTime={h.at} className={sub}>
                {date.format(new Date(h.at))}
              </time>
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}
function Consent({ data, submit }: { data: Data; submit: () => void }) {
  const copy = useShopCopy();
  const [checked, setChecked] = useState(false);
  const stage = data.stage;
  if (stage !== "close" && stage !== "provider" && stage !== "bank") return null;
  if (!data.allowed)
    return stage === "bank" ? (
      <p className="font-bold">
        {copy("Laat de beheerder die de eerste opgave controleerde ook het bankstuk beoordelen.")}
      </p>
    ) : null;
  return (
    <div className="space-y-2">
      <label className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
        <input
          type="checkbox"
          data-testid="day-consent"
          className="size-5 shrink-0"
          checked={checked}
          onChange={(e) => setChecked(e.currentTarget.checked)}
        />
        {copy("Ik heb de bedragen en de bijbehorende stukken gecontroleerd.")}
      </label>
      <button
        type="button"
        className="brv-cta"
        data-testid="day-approve"
        disabled={!checked}
        onClick={submit}
      >
        {copy(buttons[stage])}
      </button>
    </div>
  );
}
function download(data: Data) {
  const blob = new Blob([JSON.stringify(data, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  try {
    link.href = url;
    link.download = "BORVAT-" + data.report.day + "-" + data.stage + ".json";
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
function Overview({ data }: { data: Data }) {
  const copy = useShopCopy();
  const r = data.report;
  const amounts = [
    ["Nettobedrag winkel", r.shop.net],
    ["Bedrag volgens betaaldienst", r.provider.net],
    ["Bedrag op de bank", r.received],
  ] as const;
  return (
    <dl className="grid gap-2 sm:grid-cols-3">
      {amounts.map(([key, amount], i) => (
        <div key={key} className="rounded-xl bg-surface px-3 py-3">
          <dt className={sub}>{copy(key)}</dt>
          <dd className="text-lg" data-testid={"day-metric-" + i}>
            <Currency value={amount} />
          </dd>
          {i > 0 && (
            <>
              <dt className={sub}>
                {copy(i === 1 ? "Verschil met de winkel" : "Verschil met de overboeking")}
              </dt>
              <dd data-testid={"day-gap-" + i} className="text-sm">
                <Currency delta value={i === 1 ? r.providerDifference : r.bankDifference} />
              </dd>
            </>
          )}
        </div>
      ))}
    </dl>
  );
}
export function DayPanel({ data, run, reload, showOrder }: Props) {
  const copy = useShopCopy(),
    language = useShopLanguage();
  const [error, setError] = useState("");
  const focus = useRef<HTMLHeadingElement>(null);
  if (data.stage === "unavailable") return <p role="alert">{copy(headings.blocked)}</p>;
  const { stage, report, revision } = data;
  const change = () =>
    void run(async () => {
      setError("");
      try {
        await commerceApi("admin/day-check", { step: stage, reason: data.reason, revision });
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Controleer het dagoverzicht en probeer opnieuw.",
        );
      } finally {
        await reload();
        requestAnimationFrame(() => {
          focus.current?.focus();
          focus.current?.scrollIntoView({ block: "center" });
        });
      }
    });
  const save = () =>
    void run(async () => {
      setError("");
      const current = await commerceApi<Data>("admin/day-check");
      if (current.revision !== revision || current.stage !== stage) {
        setError("Het overzicht is gewijzigd. Bekijk de nieuwste gegevens voordat je verdergaat.");
        await reload();
        return;
      }
      download(current);
    });
  const date = new Intl.DateTimeFormat(language, {
    dateStyle: "long",
    timeZone: "Europe/Amsterdam",
  }).format(new Date(report.day + "T12:00:00Z"));
  return (
    <section
      aria-label={copy("Dagcontrole")}
      data-testid="day-check"
      data-stage={stage}
      className="space-y-4 rounded-2xl border border-border bg-white p-4 text-sm sm:p-6 [overflow-wrap:anywhere]"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold">
            <ClipboardList size={22} aria-hidden className="shrink-0 text-primary" />
            {copy("Dagcontrole")}
          </h2>
          <p className={"mt-1 " + sub}>
            {copy("Testdag met vier bestellingen. Er wordt geen geld overgemaakt.")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-medium">
          <CalendarDays size={16} aria-hidden />
          <time dateTime={report.day}>{date}</time>
          <bdi dir="ltr" className={sub}>
            Amsterdam · {report.hours} h
          </bdi>
        </div>
      </header>
      <Process data={data} />
      <Overview data={data} />
      <div
        className={
          "space-y-3 rounded-xl border px-3 py-4 sm:px-5 " +
          (stage === "complete" || stage === "close"
            ? "border-emerald-200 bg-emerald-50"
            : "border-amber-200 bg-amber-50")
        }
      >
        {error && (
          <p className="font-semibold text-red-900" role="alert">
            {copy(error)}
          </p>
        )}
        <h3 className="flex items-start gap-2 text-base font-bold" ref={focus} tabIndex={-1}>
          {stage === "close" || stage === "complete" ? (
            <FileCheck2 size={20} className="shrink-0 text-emerald-800" aria-hidden />
          ) : (
            <AlertCircle size={20} className="shrink-0 text-amber-900" aria-hidden />
          )}
          {copy(headings[stage])}
        </h3>
        {stage === "provider" && (
          <>
            <p>
              {copy(
                "De ene betaling is een cent te hoog en de andere een cent te laag. Vergelijk de eerste opgave met de gecorrigeerde opgave van de betaaldienst.",
              )}
            </p>
            <Corrections data={data} />
          </>
        )}
        {stage === "bank" && (
          <>
            <p>
              {copy("Controleer de aanvullende bijschrijving met hetzelfde overboekingsnummer.")}
            </p>
            <Bank data={data} />
          </>
        )}
        {stage === "close" && (
          <p>
            {copy(
              "De winkel, de betaaldienst en de bank moeten overeenkomen. Alleen een andere beheerder kan de controle afronden.",
            )}
          </p>
        )}
        {stage === "complete" && (
          <p>
            <bdi dir="ltr">{report.transfer.batch}</bdi> ·{" "}
            <Currency value={report.transfer.amountCents} />
          </p>
        )}
        <Consent data={data} key={revision + error} submit={change} />
      </div>
      <Records data={data} showOrder={showOrder} />
      <button type="button" className="brv-cta-quiet" data-testid="day-snapshot" onClick={save}>
        <Download aria-hidden size={16} className="shrink-0" />
        {copy("Bewaar dagoverzicht (.json)")}
      </button>
    </section>
  );
}
