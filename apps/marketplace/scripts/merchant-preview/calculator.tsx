import { useState } from "react";
import { CalendarCheck2, Coins, Info, RotateCcw, SlidersHorizontal, Truck } from "lucide-react";
import { PayoutHero } from "../../src/components/commercial/operations/merchant/desk";
import { useMerchant } from "../../src/components/commercial/operations/merchant/format";
import { words } from "./words";
import type { Exercise, Scenario, Example } from "./model";

const statuses: Scenario[] = [
  "noTicket",
  "open",
  "credited",
  "day19",
  "day20",
  "transit",
  "dispute",
  "review",
];
const asCents = (v: string) => {
  const m = /^(\d{1,5})(?:[,.](\d{1,2}))?$/.exec(
    v
      .trim()
      .replace(/[٠-٩]/g, (n) => String(n.charCodeAt(0) - 1632))
      .replace("٫", ","),
  );
  if (!m) return 0;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
};
const toField = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
type Props = {
  model: Example;
  config: Exercise;
  change: (v: Exercise) => void;
  reset: () => void;
  details: () => void;
};
export function Calculator({ model, config, change, reset, details }: Props) {
  const { language, money, t, time, date } = useMerchant(),
    w = words(language);
  const {
    data: { summary: s },
    week,
    createdAt,
    arrival,
    openedAt,
    deadline,
    priorWednesday,
  } = model;
  const [raw, set] = useState({
    price: toField(config.price),
    count: String(config.count),
    claim: toField(config.claim),
    date: config.date,
  });
  const [collect, choose] = useState(config.collected);
  const [mode, select] = useState<Scenario>(config.status);
  function parse(fields: typeof raw, collected: boolean, status: Scenario): Exercise | null {
    const count = Number(fields.count),
      price = asCents(fields.price),
      claim = asCents(fields.claim);
    const day = fields.date;
    if (
      !Number.isInteger(count) ||
      count < 1 ||
      count > 100 ||
      !price ||
      !claim ||
      !/^20\d\d-\d\d-\d\d$/.test(day) ||
      !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0, 10) !== day
    )
      return null;
    return { date: day, count, price, claim, collected, status };
  }
  function update(delta: Partial<typeof raw>, collected = collect, status = mode) {
    const fields = { ...raw, ...delta };
    set(fields);
    choose(collected);
    select(status);
    const v = parse(fields, collected, status);
    if (v) change(v);
  }
  const valid = parse(raw, collect, mode);
  const note =
    mode === "noTicket"
      ? "base"
      : mode === "credited"
        ? "done"
        : mode === "day20"
          ? "released"
          : mode === "review"
            ? "verify"
            : mode === "dispute" || mode === "transit"
              ? "protected"
              : "held";
  const isLate = ["day19", "day20", "transit", "dispute", "review"].includes(mode);
  const total = config.count * config.price;
  const shortcuts = [
    { name: "sunday", date: "2026-12-06" },
    { name: "monday", date: "2026-12-07" },
    { name: "atPoint", date: "" },
  ] as const;
  return (
    <div className="md-layout pv-lab">
      <div className="md-paper pv-fields">
        <div className="md-spread">
          <h2 className="md-heading">
            <SlidersHorizontal size={19} aria-hidden />
            {w("try")}
          </h2>
          <button type="button" className="md-link" data-testid="calc-reset" onClick={reset}>
            <RotateCcw size={15} aria-hidden />
            {w("reset")}
          </button>
        </div>
        <p className="md-muted">{w("start")}</p>
        <div className="pv-step">
          <label htmlFor="hand">
            <span className="pv-number">1</span>
            {w("handover")}
          </label>
          <div className="pv-segments">
            {shortcuts.map((c) => (
              <button
                type="button"
                key={c.name}
                data-testid={"choose-" + c.name}
                onClick={() => update({ date: c.date || config.date }, !!c.date)}
                aria-pressed={c.date ? collect && c.date === raw.date : !collect}
              >
                {w(c.name)}
              </button>
            ))}
          </div>
          <div className="pv-date">
            <div aria-hidden="true">
              <span>
                {collect && raw.date && Number.isFinite(Date.parse(raw.date))
                  ? date(raw.date, true)
                  : w("receipt")}
              </span>
              <CalendarCheck2 size={18} />
            </div>
            <input
              data-testid="receipt-date"
              type="date"
              id="hand"
              min="2000-01-01"
              max="2099-12-31"
              dir="ltr"
              value={collect ? raw.date : ""}
              onChange={(e) => update({ date: e.currentTarget.value }, true)}
            />
          </div>
          <small>{collect ? w("confirm") : w("wait")}</small>
        </div>
        <div className="pv-step">
          <p className="pv-label">
            <span className="pv-number">2</span>
            {w("units")}
          </p>
          <div className="pv-values">
            <label>
              {w("units")}
              <input
                type="number"
                dir="ltr"
                data-testid="count"
                min="1"
                max="100"
                step="1"
                inputMode="numeric"
                value={raw.count}
                onChange={(e) => update({ count: e.target.value })}
              />
            </label>
            <span>×</span>
            <label>
              {w("price")} (€)
              <input
                type="text"
                dir="ltr"
                data-testid="unit-price"
                inputMode="decimal"
                maxLength={8}
                value={raw.price}
                onChange={(e) => update({ price: e.target.value })}
              />
            </label>
            <span>=</span>
            <span className="pv-subtotal">
              {w("total")}
              <bdi data-testid="calc-total">{valid ? money(total) : "—"}</bdi>
            </span>
          </div>
        </div>
        <div className="pv-step">
          <label htmlFor="scenario">
            <span className="pv-number">3</span>
            {w("return")}
          </label>
          <select
            id="scenario"
            data-testid="scenario"
            value={mode}
            onChange={(e) =>
              update(
                e.target.value === "noTicket" ? { claim: toField(config.claim) } : {},
                collect,
                e.target.value as Scenario,
              )
            }
          >
            {statuses.map((key) => (
              <option key={key} value={key}>
                {w(key)}
              </option>
            ))}
          </select>
          {mode !== "noTicket" && (
            <label className="pv-claim">
              {w("old")} (€)
              <input
                type="text"
                dir="ltr"
                inputMode="decimal"
                data-testid="old-amount"
                value={raw.claim}
                maxLength={8}
                onChange={(e) => update({ claim: e.target.value })}
              />
            </label>
          )}
        </div>
        {!valid && <p role="alert">{w("missing")}</p>}
      </div>
      {valid && (
        <div className="pv-result" aria-live="polite">
          <PayoutHero s={s} details={details} />
          <div className="md-paper pv-sheet">
            <h2 className="md-heading">
              <CalendarCheck2 aria-hidden size={19} />
              {t("method")}
            </h2>
            <dl className="md-totals">
              <div>
                <dt>{w("ordered")}</dt>
                <dd>{date(createdAt)}</dd>
              </div>
              <div>
                <dt>{t("recent")}</dt>
                <dd data-testid="calc-received">{arrival ? date(arrival) : w("atPoint")}</dd>
              </div>
              {arrival !== null && (
                <>
                  <div>
                    <dt>{t("period")}</dt>
                    <dd data-testid="calc-week">{date(week.through)}</dd>
                  </div>
                  <div>
                    <dt>{w("original")}</dt>
                    <dd data-testid="calc-due">{date(week.due, true)}</dd>
                  </div>
                </>
              )}
              {mode !== "noTicket" && (
                <div>
                  <dt>{t("opened")}</dt>
                  <dd>{date(openedAt)}</dd>
                </div>
              )}
              {(mode === "open" || mode === "day19") && (
                <div>
                  <dt>{t("release")}</dt>
                  <dd data-testid="calc-expiry">{time(deadline)}</dd>
                </div>
              )}
              {!!priorWednesday && (
                <div>
                  <dt>
                    {t("paid")} · {date(week.due)}
                  </dt>
                  <dd data-testid="calc-paid">
                    <bdi>{money(priorWednesday)}</bdi>
                  </dd>
                </div>
              )}
              {s.shortfallCents > 0 && (
                <div className="md-warning">
                  <dt>{t("deficit")}</dt>
                  <dd data-testid="calc-shortfall">
                    <bdi>{money(s.shortfallCents)}</bdi>
                  </dd>
                </div>
              )}
              <div>
                <dt>
                  {t(
                    mode === "credited" ? "creditSum" : mode === "day20" ? "released" : "reserved",
                  )}
                </dt>
                <dd data-testid="calc-effect">
                  <bdi>{money(s.heldCents + s.creditedCents + s.expiredCents)}</bdi>
                </dd>
              </div>
            </dl>
            <div className={"pv-info" + (isLate ? " is-late" : "")}>
              {arrival === null ? (
                <Truck size={20} aria-hidden />
              ) : mode === "day20" ? (
                <Coins size={20} aria-hidden />
              ) : (
                <Info size={20} aria-hidden />
              )}
              <p>
                {arrival === null ? w("wait") + " " : ""}
                {w(note)}
              </p>
            </div>
            <p className="md-muted">
              {w("asOf")} · {time(s.asOf)} · {w("demoTime")}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
