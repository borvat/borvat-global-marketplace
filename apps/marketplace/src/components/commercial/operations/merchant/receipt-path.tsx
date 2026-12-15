import { useState, type RefObject } from "react";
import {
  CalendarCheck2,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Clock3,
  PackageCheck,
  ScanLine,
} from "lucide-react";
import { deliveryWeek } from "../../../../../../../packages/markets/settlement.mjs";
import type { SettlementSummary } from "../../../../lib/commercial/merchant-desk";
import type { receiptCases } from "../../../../lib/commercial/receipt-cases";
import type { PayoutExample } from "../../../../lib/commercial/payout-example";
import { useMerchant } from "./format";

type Row = SettlementSummary["deliveries"][number];
type Props = {
  s: SettlementSummary;
  showOrder: (id: string) => void;
  comparison?: PayoutExample["comparison"];
};

function Comparison({ example }: { example: NonNullable<Props["comparison"]> }) {
  const { t, date, money } = useMerchant();
  return (
    <aside className="md-what-if" data-testid="proof-example">
      <div>
        <strong>{t("altQuestion")}</strong>
        <small>{t("altNote")}</small>
      </div>
      <div>
        <time dateTime={example.next}>{date(example.next)}</time>
        <bdi data-testid="proof-alt-current" data-cents={example.upcomingCents}>
          {money(example.upcomingCents)}
        </bdi>
      </div>
      <div>
        <time data-testid="proof-alt-due" dateTime={example.due}>
          {date(example.due)}
        </time>
        <bdi data-testid="proof-alt-later" data-cents={example.laterCents}>
          {money(example.laterCents)}
        </bdi>
      </div>
      {example.shortfallCents > 0 && (
        <div>
          <span>{t("deficit")}</span>
          <bdi>{money(example.shortfallCents)}</bdi>
        </div>
      )}
    </aside>
  );
}

function Proof({ s, showOrder, comparison, row: p }: Props & { row: Row }) {
  const { t, time, date, money } = useMerchant();
  const week = p.receivedAt === null ? null : deliveryWeek(p.receivedAt);
  const net = p.grossCents - p.feeCents;
  const paused = s.blocked || p.state === "review";
  return (
    <article className="md-proof" data-testid="proof-route">
      <header>
        <div>
          <small>{t("shipment")}</small>
          <bdi dir="ltr">{p.parcel}</bdi>
        </div>
        <div>
          <small>{t("afterFee")}</small>
          <bdi data-testid="proof-effect" data-cents={net}>
            {money(net)}
          </bdi>
        </div>
      </header>
      {p.receivedAt !== null && week && p.due ? (
        <ol className="md-proof-track">
          <li>
            <PackageCheck aria-hidden size={21} />
            <small>{t(p.method === "collection" ? "proofPoint" : "proofHome")}</small>
            <time data-testid="proof-received" dateTime={new Date(p.receivedAt).toISOString()}>
              {time(p.receivedAt)}
            </time>
          </li>
          <li>
            <CalendarDays aria-hidden size={21} />
            <small>{t("weekEnd")}</small>
            <time data-testid="proof-week-end" dateTime={week.through}>
              {date(week.through, true)}
            </time>
          </li>
          <li data-paused={paused}>
            <CalendarCheck2 aria-hidden size={21} />
            <small>{t("secondWed")}</small>
            {paused ? (
              <span>{t("review")}</span>
            ) : p.state !== "matched" ? (
              <span>{t("pending")}</span>
            ) : (
              <time data-testid="proof-due" dateTime={p.due}>
                {date(p.due, true)}
              </time>
            )}
          </li>
        </ol>
      ) : (
        <p className="md-scan">
          <ScanLine aria-hidden size={19} />
          {t(p.awaitingEvidence ? "proofWait" : "proofReady")} · {t("notDue")}
        </p>
      )}
      {p.receiptReview && (
        <p className="md-proof-warning" data-testid="proof-paused">
          {t("receiptCheck")} {t("merchantPause")}
        </p>
      )}
      {p.correctedFrom !== undefined && (
        <p className="md-proof-info" data-testid="proof-corrected">
          <strong>{t("corrected")}</strong> · {t("initial")}{" "}
          <time dateTime={new Date(p.correctedFrom).toISOString()}>{time(p.correctedFrom)}</time>
        </p>
      )}
      {p.reportedAt !== undefined && (
        <div className="md-proof-report">
          <Clock3 size={17} aria-hidden />
          <p>
            <strong>
              {t("reportedLate")} ·{" "}
              <time data-testid="proof-report" dateTime={new Date(p.reportedAt).toISOString()}>
                {time(p.reportedAt)}
              </time>
            </strong>
            {!p.receiptReview && p.correctedFrom === undefined && <small>{t("proofLate")}</small>}
          </p>
        </div>
      )}
      {!paused && comparison?.parcel === p.parcel && <Comparison example={comparison} />}
      <footer>
        <small>{t("zone")}</small>
        <button
          type="button"
          className="md-link"
          data-testid="proof-open"
          onClick={() => showOrder(p.order)}
        >
          {t("openOrder")} <bdi dir="ltr">#{p.order.slice(-8).toUpperCase()}</bdi>
          <ChevronRight aria-hidden size={16} />
        </button>
      </footer>
    </article>
  );
}

export function ReceiptPath({
  panel,
  cases,
  ...props
}: Props & {
  panel: RefObject<HTMLDetailsElement | null>;
  cases: ReturnType<typeof receiptCases>;
}) {
  const { t } = useMerchant();
  const [limit, more] = useState(3);
  const { rows } = cases;
  if (!rows.length) return null;
  return (
    <details ref={panel} className="md-proof-box" data-testid="proof-panel">
      <summary data-testid="proof-toggle">
        <span className="md-heading">
          <CalendarCheck2 size={21} aria-hidden />
          {t(cases.label)}
        </span>
        <span>
          {t("parcels")} · {rows.length}
        </span>
        <ChevronDown aria-hidden size={18} />
      </summary>
      {rows.slice(0, limit).map(({ row }) => (
        <Proof key={row.parcel} row={row} {...props} />
      ))}
      {rows.length > limit && (
        <button className="md-link" type="button" onClick={() => more(limit + 5)}>
          {t("more")} ({rows.length - limit})
        </button>
      )}
    </details>
  );
}
