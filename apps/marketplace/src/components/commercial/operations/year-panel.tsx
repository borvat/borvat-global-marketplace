import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronDown, FileDown, CheckCircle2, MinusCircle } from "lucide-react";
import { commerceApi } from "../../../lib/commercial/server-adapter";
import { yearJson, type YearCard, type YearSummary } from "../../../lib/commercial/year-review";
import { useShopCopy, useShopMoney } from "../shop/i18n";

export type { YearCard };
const other = {
  unchecked: "Andere uitzonderingen zijn niet beoordeeld.",
  "none-assumed": "Dit voorbeeld gaat uit van geen andere uitzondering.",
  "separate-example":
    "Hier geldt een aparte voorbeelduitzondering. De twee grenswaarden veranderen niet.",
};

function Threshold({ title, met }: { title: string; met: boolean }) {
  const copy = useShopCopy(),
    Icon = met ? CheckCircle2 : MinusCircle;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-slate-200 py-1.5">
      <dt>{copy(title)}</dt>
      <dd
        className={
          "inline-flex items-center gap-1 text-xs font-bold " +
          (met ? "text-emerald-800" : "text-amber-900")
        }
      >
        <Icon aria-hidden size={15} />
        {copy(met ? "Voldaan" : "Niet voldaan")}
      </dd>
    </div>
  );
}

function Figures({ summary: s, corrected }: { summary: YearSummary; corrected: boolean }) {
  const copy = useShopCopy(),
    money = useShopMoney();
  const result =
    s.goodsThresholdMet === null
      ? "Geen verkopen dit jaar"
      : s.goodsThresholdMet
        ? "Aan beide voorwaarden voldaan"
        : "Niet aan beide voorwaarden voldaan";
  return (
    <section
      data-testid={corrected ? "year-second" : "year-first"}
      data-threshold={String(s.goodsThresholdMet)}
      className={
        "min-w-0 rounded-xl border p-4 " +
        (corrected ? "border-blue-200 bg-blue-50" : "border-slate-200 bg-white")
      }
    >
      <h3 className="mb-3 text-sm font-bold">
        {copy(corrected ? "Na correctie" : "Oorspronkelijk overzicht")}
      </h3>
      <dl className="flex flex-wrap gap-x-8 gap-y-1.5">
        <div>
          <dt className="text-xs text-slate-600">{copy("Jaarbedrag")}</dt>
          <dd className="text-xl font-extrabold tabular-nums">
            <bdi>{money(s.amountCents)}</bdi>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-600">{copy("Aantal verkopen")}</dt>
          <dd className="text-xl font-extrabold tabular-nums">{s.sales}</dd>
        </div>
      </dl>
      <h4 className="mt-3 mb-1 text-xs font-semibold text-slate-600">
        {copy("Grenswaarden voor uitsluiting")}
      </h4>
      <dl>
        <Threshold title="Minder dan 30 verkopen" met={s.countBelow30} />
        <Threshold title="Maximaal € 2.000" met={s.amountAtMost2000} />
      </dl>
      <div className="mt-2 font-bold">{copy(result)}</div>
    </section>
  );
}

function FileActions({ card, busy }: { card: YearCard; busy: boolean }) {
  const copy = useShopCopy();
  const [state, set] = useState<"idle" | "waiting" | "error" | 1 | 2>("idle");
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  async function save(entry: YearCard["original"]) {
    set("waiting");
    try {
      const { edition, digest } = entry;
      const file = await commerceApi<unknown>("year-check", {
        seller: card.seller,
        edition,
        digest,
      });
      const body = await yearJson(card, edition, file);
      if (!active.current) return;
      const url = URL.createObjectURL(new Blob([body], { type: "application/json;charset=utf-8" }));
      const link = document.createElement("a");
      try {
        link.href = url;
        link.download =
          ["BORVAT-TEST", card.seller, card.year, "v" + edition, digest.slice(0, 10)].join("-") +
          ".json";
        document.body.append(link);
        link.click();
        set(edition);
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    } catch {
      if (active.current) set("error");
    }
  }
  const editions = card.correction ? [card.original, card.correction] : [card.original];
  return (
    <div className="mt-3 border-t pt-3">
      <p>
        {copy("Alleen gegevens van de gekozen testverkoper.")}{" "}
        {card.correction &&
          copy("Het tweede bestand vervangt het eerste. Tel ze niet bij elkaar op.")}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {editions.map((item) => (
          <button
            key={item.digest}
            disabled={busy || state === "waiting"}
            type="button"
            data-testid={"year-file-" + item.edition}
            onClick={() => void save(item)}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-start text-sm font-semibold text-blue-900 hover:bg-blue-100 disabled:opacity-55"
          >
            <FileDown size={17} className="shrink-0" aria-hidden />
            {copy(item.edition === 1 ? "Eerste bestand" : "Gecorrigeerd bestand")} · JSON
          </button>
        ))}
      </div>
      {state === "error" ? (
        <p className="mt-2" role="alert">
          {copy("Het voorbeeld is gewijzigd of niet meer beschikbaar. Vernieuw het overzicht.")}
        </p>
      ) : (
        <p role="status">
          {typeof state === "number" && (
            <>
              {copy("Bestand klaargemaakt")} ·{" "}
              <bdi>
                {card.seller} v{state}
              </bdi>
            </>
          )}
        </p>
      )}
    </div>
  );
}

export function YearPanel({ rows, busy }: { rows: YearCard[]; busy: boolean }) {
  const copy = useShopCopy(),
    money = useShopMoney();
  const [selected, select] = useState(rows[0]?.seller);
  const card = rows.find((row) => row.seller === selected) ?? rows[0];
  if (!card) return null;
  const { seller, original, correction } = card;
  const before = original.summary;
  const after = correction?.summary;
  const delta = after ? after.amountCents - before.amountCents : 0;
  return (
    <details data-testid="year-panel" className="op-panel op-sales">
      <summary data-testid="year-open">
        <CalendarDays size={20} aria-hidden />
        {copy("Jaaroverzicht van testverkopen")} · {card.year}
        <ChevronDown size={18} aria-hidden />
      </summary>
      <p className="mt-2">
        {copy(
          "Rekenvoorbeeld voor goederen. Geen aangifte of belastingadvies. Er wordt niets verstuurd.",
        )}
      </p>
      <div className="my-4 flex flex-wrap items-end gap-x-6 gap-y-3">
        <label className="min-w-0">
          {copy("Testverkoper")}
          {rows.length === 1 ? (
            <bdi data-testid="year-owner">{seller}</bdi>
          ) : (
            <select
              value={seller}
              disabled={busy}
              data-testid="year-seller"
              onChange={(e) => select(e.target.value)}
            >
              {rows.map((row) => (
                <option key={row.seller} value={row.seller}>
                  {row.seller}
                </option>
              ))}
            </select>
          )}
        </label>
        <div className="pb-1.5 text-sm">
          {copy("Verkooppunten samen")} · <strong>{card.outlets}</strong>
        </div>
      </div>
      <div data-testid="year-detail" data-seller={seller} aria-live="polite">
        <div className={"grid gap-3 " + (after ? "lg:grid-cols-2" : "max-w-xl")}>
          <Figures summary={before} corrected={false} />
          {after && <Figures summary={after} corrected />}
        </div>
        {after && (
          <div className="my-2 text-sm" data-testid="year-delta">
            {copy("Wijziging in jaarbedrag")} ·{" "}
            <strong>
              <bdi>
                {delta > 0 ? "+" : ""}
                {money(delta)}
              </bdi>
            </strong>
          </div>
        )}
        <p className="mt-2" data-testid="year-other">
          {copy(other[before.otherExclusion])}
        </p>
      </div>
      <details className="mt-3 max-w-2xl" key={seller}>
        <summary
          className="cursor-pointer py-2 font-semibold text-blue-800"
          data-testid="year-quarters"
        >
          {copy("Per kwartaal")} · Europe/Amsterdam
        </summary>
        <ul data-testid="year-split">
          {before.quarters.map((old, i) => {
            const next = after?.quarters[i];
            const changed =
              next && (next.sales !== old.sales || next.amountCents !== old.amountCents);
            return (
              <li
                key={old.quarter}
                className={
                  "flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t p-2 text-sm tabular-nums " +
                  (changed ? "bg-blue-50" : "")
                }
              >
                <span>
                  {copy("Kwartaal")} {old.quarter}
                </span>
                <span>
                  {copy("Aantal verkopen")} · {old.sales}
                  {changed && next.sales !== old.sales && <> → {next.sales}</>}
                </span>
                <strong>
                  <bdi>
                    {money(old.amountCents)}
                    {changed && <> → {money(next.amountCents)}</>}
                  </bdi>
                </strong>
              </li>
            );
          })}
        </ul>
      </details>
      <FileActions
        key={original.digest + "/" + (correction?.digest ?? "")}
        card={card}
        busy={busy}
      />
    </details>
  );
}
