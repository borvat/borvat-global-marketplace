import { useRef, useState } from "react";
import { TraceSearch } from "./receipt-trace";
import { receiptCases } from "../../../../lib/commercial/receipt-cases";
import { ReceiptPath } from "./receipt-path";
import type { PayoutExample } from "../../../../lib/commercial/payout-example";
import {
  ArrowRight,
  CalendarCheck2,
  Calculator,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Clock3,
  Download,
  FileText,
  Hourglass,
  Inbox,
  Layers3,
  LayoutDashboard,
  LifeBuoy,
  MessageSquare,
  Package,
  PackageCheck,
  PackageOpen,
  RotateCcw,
  Truck,
  Wallet,
} from "lucide-react";
import {
  merchantCSV,
  isHeld,
  type DeskData,
  type SettlementSummary,
  type ShopSection,
} from "../../../../lib/commercial/merchant-desk";
import { useMerchant, type MerchantWord } from "./format";
import {
  explainHolds,
  weeklyCSV,
  type HoldImpact,
} from "../../../../../../../packages/markets/hold-impact.mjs";

const icons = {
  dispatch: PackageOpen,
  return: RotateCcw,
  reply: MessageSquare,
  check: LifeBuoy,
  credit: Wallet,
  documents: FileText,
  delay: Truck,
};
const paths = {
  simulator: Calculator,
  overview: LayoutDashboard,
  orders: Inbox,
  picking: PackageCheck,
  products: Layers3,
  delivery: Truck,
  payments: Wallet,
  invoices: FileText,
};
export function MerchantNav({
  current,
  select,
  sections,
}: {
  current: ShopSection;
  select: (section: ShopSection) => void;
  sections: ShopSection[];
}) {
  const { t } = useMerchant();
  return (
    <nav className="md-nav" aria-label={t("title")}>
      {sections.map((key) => {
        const Icon = paths[key];
        return (
          <button
            type="button"
            key={key}
            data-testid={"desk-nav-" + key}
            aria-current={current === key ? "page" : undefined}
            onClick={() => select(key)}
          >
            <Icon size={18} aria-hidden />
            {t(key)}
          </button>
        );
      })}
    </nav>
  );
}
type OnOrder = (id: string) => void;
type PanelProps = { s: SettlementSummary; showOrder: OnOrder };
const shortId = (id: string) => id.slice(-8).toUpperCase();
export function PayoutHero({
  s,
  details,
  proof,
}: {
  s: SettlementSummary;
  details?: () => void;
  proof?: { show: () => void; label: MerchantWord };
}) {
  const { t, money, date } = useMerchant();
  const awaitingOnly =
    s.awaiting > 0 &&
    s.grossCents - s.feeCents === s.paidCents &&
    !s.weeks.some((w) => w.remainingCents > 0) &&
    !s.weeks.some((w) => w.due === s.next);
  return (
    <section className="md-hero" data-testid="merchant-payout">
      <div className="md-kicker">
        <CalendarCheck2 size={19} aria-hidden />
        {t("forecast")}
      </div>
      <div className="md-amount" data-testid="payout-next">
        <bdi>{s.upcomingCents === null ? t("review") : money(s.upcomingCents)}</bdi>
      </div>
      <p data-testid="payout-day">
        {s.blocked ? t("blockedNote") : awaitingOnly ? t("waiting") : date(s.next, true)}
      </p>
      {details && (
        <button type="button" onClick={details} className="md-contrast" data-testid="payout-open">
          {t("breakdown")}
          <ArrowRight size={17} aria-hidden />
        </button>
      )}
      {proof && (
        <button type="button" className="md-contrast" data-testid="proof-jump" onClick={proof.show}>
          {t(proof.label)}
          <ChevronDown size={17} aria-hidden />
        </button>
      )}
    </section>
  );
}
export function Claims({ s, showOrder }: { s: SettlementSummary; showOrder?: OnOrder }) {
  const { t, money, time } = useMerchant();
  const [count, setCount] = useState(4);
  return (
    <section className="md-paper" data-testid="desk-claims">
      <h3 className="md-heading">
        <RotateCcw size={19} aria-hidden />
        {t("hold")}
        <span>{s.claims.length}</span>
      </h3>
      {!s.claims.length && <p className="md-muted">{t("noClaims")}</p>}
      {s.claims.slice(0, count).map((claim) => (
        <article key={claim.id} className="md-claim">
          <header>
            <span data-state={claim.status}>{t(claim.status)}</span>
            <strong>
              <bdi>{money(claim.amountCents)}</bdi>
            </strong>
          </header>
          {claim.openedAt !== null && (
            <p>
              {t("opened")} · {time(claim.openedAt)}
            </p>
          )}
          {claim.status === "open" && claim.deadline !== null && (
            <p data-testid="claim-release">
              {t("release")} · <strong>{time(claim.deadline)}</strong>
            </p>
          )}
          {showOrder && (
            <button type="button" className="md-link" onClick={() => showOrder(claim.order)}>
              {t("openOrder")} <bdi>#{shortId(claim.order)}</bdi>
              <ChevronRight size={16} aria-hidden />
            </button>
          )}
        </article>
      ))}
      {s.claims.length > count && (
        <button type="button" className="md-link" onClick={() => setCount(count + 10)}>
          {t("more")}
        </button>
      )}
      <p className="md-help">{t("claimRule")}</p>
    </section>
  );
}
type Allocation = { impact: HoldImpact };
function PayoutSum({ s, impact }: { s: SettlementSummary } & Allocation) {
  const { money, t, date } = useMerchant();
  const amounts: [MerchantWord, number][] = [
    ["recent", s.grossCents],
    ["fees", -s.feeCents],
    ["paid", -s.paidCents],
    ["creditSum", -s.creditedCents],
    ["adjusted", s.restoredCents],
    ["reserved", -s.heldCents],
    ["afterThis", -(s.laterCents ?? 0)],
  ];
  return (
    <section className="md-paper">
      <h3 className="md-heading">{t("all")}</h3>
      <dl className="md-totals">
        {amounts
          .filter(([k, v]) => v !== 0 || k === "recent" || k === "reserved")
          .map(([label, amount]) => (
            <div key={label} data-testid={"sum-" + label}>
              <dt>{t(label)}</dt>
              <dd>
                <bdi>{money(amount || 0)}</bdi>
              </dd>
            </div>
          ))}
        {!s.blocked && s.shortfallCents > 0 && (
          <div className="md-warning">
            <dt>{t("deficit")}</dt>
            <dd>
              <bdi>{money(s.shortfallCents)}</bdi>
            </dd>
          </div>
        )}
        <div>
          <dt>{t("forecast")}</dt>
          <dd>
            <bdi>{s.upcomingCents === null ? t("review") : money(s.upcomingCents)}</bdi>
          </dd>
        </div>
      </dl>
      {impact && s.heldCents > 0 && (
        <div className="md-holds" data-testid="hold-impact">
          <h4>{t("holdImpact")}</h4>
          <dl>
            <div className="md-spread" data-testid="impact-next">
              <dt>{date(s.next, true)}</dt>
              <dd>
                <bdi>{money(impact.nextCents)}</bdi>
              </dd>
            </div>
            {impact.laterCents > 0 && (
              <div className="md-spread" data-testid="impact-later">
                <dt>{t("afterThis")}</dt>
                <dd>
                  <bdi>{money(impact.laterCents)}</bdi>
                </dd>
              </div>
            )}
            {impact.uncoveredCents > 0 && (
              <div className="md-spread" data-testid="impact-uncovered">
                <dt>{t("uncovered")}</dt>
                <dd>
                  <bdi>{money(impact.uncoveredCents)}</bdi>
                </dd>
              </div>
            )}
          </dl>
          <p className="md-muted">{t("holdHint")}</p>
        </div>
      )}
      <p className="md-muted">{t("paymentWarning")}</p>
    </section>
  );
}
function Deliveries({
  rows,
  showOrder,
}: {
  rows: SettlementSummary["deliveries"];
  showOrder: OnOrder;
}) {
  const { t, money, date } = useMerchant();
  const [count, setCount] = useState(5);
  return (
    <div className="md-entries">
      {rows.slice(0, count).map((row) => (
        <button type="button" key={row.parcel} onClick={() => showOrder(row.order)}>
          <span>
            <bdi>#{shortId(row.order)}</bdi> ·{" "}
            {row.receivedAt === null
              ? row.state === "unreceivedRefund"
                ? t("unreceivedRefund")
                : t("waiting")
              : date(row.receivedAt)}
            <small>
              <bdi>{row.parcel}</bdi>
              {row.receiptReview && " · " + t("receiptCheck")}
              {row.awaitingEvidence && " · " + t("proofWait")}
              {row.method === "ready" &&
                row.state !== "unreceivedRefund" &&
                " · " + t("proofReady")}
              {row.state !== "matched" && row.state !== "unreceivedRefund"
                ? " · " + t(row.state)
                : ""}
            </small>
          </span>
          <strong>
            <bdi>{money(row.grossCents - row.feeCents)}</bdi>
          </strong>
          <ChevronRight size={16} aria-hidden />
        </button>
      ))}
      {count < rows.length && (
        <button type="button" className="md-link" onClick={() => setCount(count + 10)}>
          {t("more")} ({rows.length - count})
        </button>
      )}
    </div>
  );
}
function download(s: SettlementSummary, weekly = false) {
  const csv = weekly ? weeklyCSV(s) : merchantCSV(s);
  if (!csv) return;
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "BORVAT-TEST-" + (weekly ? "WEEKS-" : "") + s.seller + "-" + s.date + ".csv";
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function ReceiptWeeks({ s, showOrder, impact }: PanelProps & Allocation) {
  const { t, money, date } = useMerchant();
  const offsets = new Map(impact?.weeks.map((w) => [w.due, w]));
  const later = s.deliveries.filter((r) => r.receivedAt === null && r.state !== "unreceivedRefund");
  const pending = s.deliveries.filter((r) => r.receivedAt !== null && r.state !== "matched");
  const grouped = new Map<string, SettlementSummary["deliveries"]>();
  for (const d of s.deliveries) {
    if (!d.due || d.state !== "matched") continue;
    const items = grouped.get(d.due) ?? [];
    items.push(d);
    grouped.set(d.due, items);
  }
  return (
    <section className="md-paper md-weeks" data-testid="desk-weeks">
      <div className="md-spread">
        <h3 className="md-heading">
          <PackageCheck size={19} aria-hidden />
          {t("history")}
        </h3>
        <div className="md-spread">
          {impact && (s.weeks.length > 0 || s.shortfallCents > 0) && (
            <button
              type="button"
              className="md-outline"
              data-testid="desk-weeks-download"
              onClick={() => download(s, true)}
            >
              <Download size={17} aria-hidden />
              {t("weekCSV")}
            </button>
          )}
          <button
            type="button"
            className="md-outline"
            data-testid="desk-download"
            onClick={() => download(s)}
          >
            <Download size={17} aria-hidden />
            {t("download")}
          </button>
        </div>
      </div>
      <p className="md-muted">{t("explain")}</p>
      <TraceSearch s={s} showOrder={showOrder} />
      {!s.weeks.length && <p>{t("empty")}</p>}
      {[...s.weeks].reverse().map((w) => {
        const { heldCents, forecastDay } = offsets.get(w.due) ?? {};
        return (
          <details key={w.due} data-testid={"week-" + w.due}>
            <summary>
              <div>
                <small>{t("week")}</small>
                <strong>
                  {date(w.from)} – {date(w.through)}
                </strong>
                <small>
                  {t("orders")} {w.count} · {t("parcels")} {w.parcels}
                </small>
              </div>
              <div>
                <small>{t("payoutDate")}</small>
                <b>{date(w.due)}</b>
              </div>
              <div>
                <small>{t("net")}</small>
                <bdi>{money(w.grossCents - w.feeCents)}</bdi>
                {!!heldCents && (
                  <small className="md-week-hold">
                    {t("open")} <bdi>{money(heldCents)}</bdi>
                  </small>
                )}
              </div>
              <div>
                <small>{t("left")}</small>
                <bdi>{s.blocked ? t("review") : money(w.remainingCents)}</bdi>
                {forecastDay && forecastDay !== w.due && (
                  <small className="md-week-roll">
                    {t("dueAgain")} <time dateTime={forecastDay}>{date(forecastDay)}</time>
                  </small>
                )}
              </div>
              <ChevronDown size={17} aria-hidden />
            </summary>
            <Deliveries rows={grouped.get(w.due) ?? []} showOrder={showOrder} />
          </details>
        );
      })}
      {!!later.length && (
        <details data-testid="awaiting-delivery">
          <summary>
            <span>
              {t("waiting")} ({later.length})
            </span>
            <bdi>{money(s.awaitingCents)}</bdi>
            <ChevronDown size={17} aria-hidden />
          </summary>
          <p className="md-muted">{t("notDue")}</p>
          <Deliveries rows={later} showOrder={showOrder} />
        </details>
      )}
      {!!pending.length && (
        <details>
          <summary>
            <span>
              {t("pending")} ({pending.length})
            </span>
            <ChevronDown size={17} aria-hidden />
          </summary>
          <Deliveries rows={pending} showOrder={showOrder} />
        </details>
      )}
    </section>
  );
}
export function MerchantFinance({
  s,
  showOrder,
  comparison,
}: PanelProps & { comparison?: PayoutExample["comparison"] }) {
  const { t, time, money } = useMerchant();
  const panel = useRef<HTMLDetailsElement>(null);
  const cases = receiptCases(s);
  const impact = explainHolds(s);
  const show = () => {
    if (!panel.current) return;
    panel.current.open = true;
    panel.current.querySelector("summary")?.focus({ preventScroll: true });
    panel.current.scrollIntoView({ block: "start" });
  };
  return (
    <div className="md-layout" data-testid="merchant-finance">
      <div className="md-duo">
        <div className="md-stack">
          <PayoutHero s={s} proof={cases.rows.length ? { show, label: cases.label } : undefined} />
          <Claims s={s} showOrder={showOrder} />
        </div>
        <PayoutSum s={s} impact={impact} />
      </div>
      <ReceiptPath
        showOrder={showOrder}
        s={s}
        comparison={comparison}
        panel={panel}
        cases={cases}
      />
      <ReceiptWeeks showOrder={showOrder} s={s} impact={impact} />
      {s.transfers.length > 0 && (
        <details className="md-paper md-operator" data-testid="transfer-history">
          <summary className="md-spread">
            <span className="md-heading">
              <Wallet size={19} aria-hidden />
              {t("paid")}
              <span>{s.transfers.length}</span>
            </span>
            <strong>
              <bdi>{money(s.paidCents)}</bdi>
            </strong>
            <ChevronDown size={18} aria-hidden />
          </summary>
          <dl className="md-totals">
            {s.transfers.map((p) => (
              <div key={p.reference}>
                <dt>
                  {time(p.at)} · <bdi>{p.reference}</bdi>
                </dt>
                <dd>
                  <bdi>{money(p.amountCents)}</bdi>
                </dd>
              </div>
            ))}
          </dl>
          <p className="md-muted">{t("test")}</p>
        </details>
      )}
      <span className="md-muted">
        {t("asOf")} · {time(s.asOf)} · <bdi>{s.company}</bdi>
      </span>
    </div>
  );
}
export function MerchantToday({
  data,
  showOrder,
  details,
}: {
  data: DeskData;
  showOrder: OnOrder;
  details: () => void;
}) {
  const { summary: s, tasks } = data;
  const { t, money, date } = useMerchant();
  const [count, setCount] = useState(5);
  const next = s.weeks.find((w) => w.due === s.next);
  return (
    <div className="md-layout" data-testid="merchant-today">
      <div className="md-duo">
        <PayoutHero s={s} details={details} />
        <section className="md-paper md-work">
          <h2 className="md-heading">
            {t("work")}
            <span>{tasks.length}</span>
          </h2>
          {!tasks.length && (
            <p className="md-empty">
              <CircleCheck size={21} aria-hidden />
              {t("workDone")}
            </p>
          )}
          {tasks.slice(0, count).map((task) => {
            const Icon = icons[task.kind];
            return (
              <button
                type="button"
                key={task.order + task.kind}
                data-testid={"desk-task-" + task.kind}
                onClick={() => showOrder(task.order)}
              >
                <span className="md-task-icon" data-kind={task.kind}>
                  <Icon size={20} aria-hidden />
                </span>
                <span>
                  {t(task.kind)}
                  <small>
                    <bdi>#{shortId(task.order)}</bdi>
                  </small>
                </span>
                <ChevronRight size={18} aria-hidden />
              </button>
            );
          })}
          {tasks.length > count && (
            <button type="button" className="md-link" onClick={() => setCount(count + 5)}>
              {t("more")}
            </button>
          )}
        </section>
      </div>
      <div className="md-strip">
        <article>
          <PackageCheck aria-hidden size={21} />
          <span>{t("netReceipts")}</span>
          <bdi>{money(next ? next.grossCents - next.feeCents : 0)}</bdi>
          <small>
            {next ? date(next.from) + " – " + date(next.through) : t("next") + " · " + date(s.next)}
          </small>
        </article>
        <article>
          <Hourglass aria-hidden size={21} />
          <span>{t("reserved")}</span>
          <bdi data-testid="desk-reserved">{money(s.heldCents)}</bdi>
          <small>
            {t("hold")} · {s.claims.filter((c) => isHeld(c.status)).length}
          </small>
        </article>
        <article>
          <Package aria-hidden size={21} />
          <span>{t("waiting")}</span>
          <bdi data-testid="desk-waiting">{money(s.awaitingCents)}</bdi>
          <small>{t("notDue")}</small>
        </article>
      </div>
      <div className="md-duo">
        <Claims s={s} showOrder={showOrder} />
        <section className="md-paper">
          <h3 className="md-heading">
            <Clock3 size={19} aria-hidden />
            {t("method")}
          </h3>
          <p className="md-muted">{t("explain")}</p>
          {next && (
            <ol className="md-path">
              <li>
                <span>{t("recent")}</span>
                <b>
                  {date(next.from)} – {date(next.through)}
                </b>
              </li>
              <li>
                <span>{t("period")}</span>
                <b>{date(next.through)}</b>
              </li>
              <li>
                <span>{t("forecast")}</span>
                <b>{date(next.due, true)}</b>
              </li>
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
