import { useState } from "react";
import { CalendarCheck2, Coins, Info, RotateCcw, SlidersHorizontal, Truck } from "lucide-react";
import { PayoutHero } from "../desk";
import { useMerchant } from "../format";
import { words } from "./words";
import type {
  Exercise,
  Scenario,
  PayoutExample,
} from "../../../../../lib/commercial/payout-example";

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
const digits = (v: string) => v.trim().replace(/[٠-٩۰-۹]/g, (n) => String(n.charCodeAt(0) & 15));
function orderCount(input: string) {
  const v = digits(input);
  return /^\d{1,3}$/.test(v) ? Number(v) : 0;
}
const asCents = (v: string) => {
  const m = /^(\d{1,5})(?:[,.](\d{1,2}))?$/.exec(digits(v).replace("٫", ","));
  if (!m) return 0;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
};
const toField = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
type Props = {
  model: PayoutExample;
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
    previous,
    followingMonday,
    nextWeek,
  } = model;
  const [raw, set] = useState({
    price: toField(config.price),
    count: String(config.count),
    claim: toField(config.claim),
    date: config.date,
    deferred: config.deferred,
  });
  const [collect, choose] = useState(config.collected);
  const [mode, select] = useState<Scenario>(config.status);
  function parse(fields: typeof raw, collected: boolean, status: Scenario): Exercise | null {
    const count = orderCount(fields.count),
      price = asCents(fields.price),
      claim = asCents(fields.claim) || (status === "noTicket" ? config.claim : 0);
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
    return {
      date: day,
      count,
      price,
      claim,
      collected,
      status,
      deferred: collected ? Math.max(0, Math.min(count - 1, fields.deferred)) : 0,
    };
  }
  function update(delta: Partial<typeof raw>, collected = collect, status = mode) {
    const fields = { ...raw, ...delta };
    const count = orderCount(fields.count);
    if (!collected) fields.deferred = 0;
    else if (count > 0 && count <= 100 && fields.deferred >= count) fields.deferred = count - 1;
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
  const split = !!config.deferred;
  const next = s.weeks.find((g) => g.due === nextWeek.due);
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
                type="text"
                dir="ltr"
                data-testid="count"
                aria-invalid={orderCount(raw.count) < 1 || orderCount(raw.count) > 100}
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
          {collect && config.count > 1 && valid && (
            <div className="pv-split">
              <button
                type="button"
                className="md-link"
                data-testid="split-orders"
                aria-expanded={split}
                onClick={() => update({ deferred: split ? 0 : Math.floor(config.count / 2) })}
              >
                {w(split ? "together" : "split")}
              </button>
              {split && (
                <label>
                  <span>
                    {w("defer")} · {date(followingMonday)}
                  </span>
                  <bdi dir="ltr">
                    {config.deferred} / {config.count}
                  </bdi>
                  <input
                    type="range"
                    min="1"
                    max={config.count - 1}
                    data-testid="split-count"
                    value={config.deferred}
                    onChange={(e) => update({ deferred: Number(e.target.value) })}
                  />
                </label>
              )}
            </div>
          )}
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
                <dt>
                  {t("recent")}
                  {split && (
                    <bdi dir="ltr" className="pv-share" data-testid="calc-first-count">
                      {config.count - config.deferred} / {config.count}
                    </bdi>
                  )}
                </dt>
                <dd data-testid="calc-received">
                  {arrival ? <time dateTime={config.date}>{date(arrival)}</time> : w("atPoint")}
                </dd>
              </div>
              {arrival !== null && (
                <>
                  <div>
                    <dt>{t("period")}</dt>
                    <dd data-testid="calc-week">{date(week.through)}</dd>
                  </div>
                  <div>
                    <dt>{w("original")}</dt>
                    <dd data-testid="calc-due">
                      <time dateTime={week.due}>{date(week.due, true)}</time>
                    </dd>
                  </div>
                </>
              )}
              {split && (
                <>
                  <div>
                    <dt>
                      {w("second")}
                      <bdi dir="ltr" className="pv-share" data-testid="calc-second-count">
                        {config.deferred} / {config.count}
                      </bdi>
                    </dt>
                    <dd data-testid="calc-second-received">
                      <time dateTime={nextWeek.from}>{date(followingMonday)}</time>
                    </dd>
                  </div>
                  <div>
                    <dt>{w("original")}</dt>
                    <dd data-testid="calc-next-due">
                      <time dateTime={nextWeek.due}>{date(nextWeek.due, true)}</time>
                    </dd>
                  </div>
                  {!isLate && next && (
                    <div>
                      <dt>{t("afterThis")}</dt>
                      <dd data-testid="calc-later">
                        <bdi>{money(next.remainingCents)}</bdi>
                      </dd>
                    </div>
                  )}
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
              {previous.map((p) => (
                <div key={p.at}>
                  <dt>
                    {t("paid")} · {date(p.at)}
                  </dt>
                  <dd data-testid="calc-paid">
                    <bdi>{money(p.amountCents)}</bdi>
                  </dd>
                </div>
              ))}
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
                {split && " " + w("splitHelp")}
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
