import { CalendarCheck2, ChevronDown, ChevronRight, Truck } from "lucide-react";
import { useMerchant } from "./format";
import type { SettlementSummary } from "../../../../lib/commercial/merchant-desk";
import { commerceApi, type ServerOrder } from "../../../../lib/commercial/server-adapter";
type Brief = Pick<
  SettlementSummary,
  "next" | "upcomingCents" | "heldCents" | "awaitingCents" | "shortfallCents" | "pending"
> & {
  claims: Pick<SettlementSummary["claims"][number], "id" | "order" | "status" | "amountCents">[];
};
export type ShopReview = {
  asOf: number;
  simulation: true;
  rows: { name: string; seller: string; company: string; statement: Brief | null }[];
};
export function OperatorReview({ data, show }: { data: ShopReview; show: (id: string) => void }) {
  const { t, date, time, money } = useMerchant();
  return (
    <div className="md-layout">
      <details className="md-paper md-operator" data-testid="operator-review">
        <summary className="md-spread">
          <span className="md-heading">
            <CalendarCheck2 size={20} aria-hidden />
            {t("forecastByShop")}
            <span>{data.rows.length}</span>
          </span>
          <span>{t("test")}</span>
          <ChevronDown size={18} aria-hidden />
        </summary>
        <p className="md-muted">{t("forecastHelp")}</p>
        {data.rows.map(({ seller, name, company, statement: s }) => (
          <article key={seller} data-testid={"operator-shop-" + seller}>
            <div className="md-workshop-line">
              <div>
                <bdi>{name}</bdi>
                <small>
                  <bdi>{company}</bdi>
                </small>
              </div>
              {s ? (
                <>
                  <div>
                    <small>{t("waiting")}</small>
                    <bdi>{money(s.awaitingCents)}</bdi>
                  </div>
                  <div>
                    <small>{t("reserved")}</small>
                    <bdi>{money(s.heldCents)}</bdi>
                  </div>
                  <div>
                    <small>
                      {t("forecast")} · {date(s.next)}
                    </small>
                    <bdi className="md-op-amount">
                      {s.upcomingCents === null ? t("review") : money(s.upcomingCents)}
                    </bdi>
                  </div>
                </>
              ) : (
                <span role="alert">{t("unavailable")}</span>
              )}
            </div>
            {s && s.shortfallCents > 0 && (
              <p className="md-muted">
                {t("deficit")} · <bdi>{money(s.shortfallCents)}</bdi>
              </p>
            )}
            {s && s.pending > 0 && (
              <p className="md-muted">
                {t("pending")} · {s.pending}
              </p>
            )}
            {s?.claims.map((c) => (
              <button
                type="button"
                className="md-link"
                key={c.id}
                data-testid={"return-evidence-" + seller}
                data-stage={c.status}
                onClick={() => show(c.order)}
              >
                <bdi>#{c.order.slice(-8).toUpperCase()}</bdi> · {t(c.status)} ·{" "}
                <bdi>{money(c.amountCents)}</bdi>
                <ChevronRight size={16} aria-hidden />
              </button>
            ))}
          </article>
        ))}
        <p className="md-muted">
          {t("asOf")} · {time(data.asOf)}
        </p>
      </details>
    </div>
  );
}
export function ReturnHandIn({
  part,
  order,
  admin,
  run,
  reload,
}: {
  part: ServerOrder["portions"][number];
  order: string;
  admin: boolean;
  run: (work: () => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const { t, time } = useMerchant();
  const scan = part.testReturnScan;
  if (!scan || !part.returnNotice || part.returnReview || part.references.return) return null;
  if (scan.at !== null)
    return (
      <div className="md-layout">
        <div
          className="md-handin"
          data-testid="return-scan-proof"
          data-source={scan.source ?? "manual"}
        >
          <div className="md-heading">
            <Truck size={19} aria-hidden />
            {t(scan.source === "carrier" ? "testHandIn" : "testManualHandIn")}
          </div>
          <dl>
            <div>
              <dt>{t("carrierScan")}</dt>
              <dd>
                <time dateTime={new Date(scan.at).toISOString()}>{time(scan.at)}</time>
              </dd>
            </div>
            {scan.reportedAt !== undefined && (
              <div>
                <dt>{t("carrierReported")}</dt>
                <dd>
                  <time dateTime={new Date(scan.reportedAt).toISOString()}>
                    {time(scan.reportedAt)}
                  </time>
                </dd>
              </div>
            )}
          </dl>
          {scan.review && <p data-testid="return-scan-review">{t("handInCheck")}</p>}
        </div>
      </div>
    );
  if (scan.blocked === "carrier")
    return (
      <div className="md-layout">
        <p className="md-scan">{t("handInPending")}</p>
      </div>
    );
  if (!admin) return null;
  if (scan.blocked)
    return (
      <div className="md-layout">
        <p className="md-scan">{t(scan.blocked === "review" ? "handInClosed" : "handInUnits")}</p>
      </div>
    );
  async function confirm() {
    if (!scan) return;
    try {
      await commerceApi("orders/" + order + "/test-return-scan", {
        sellerId: part.sellerId,
        round: scan.round,
      });
    } finally {
      await reload();
    }
  }
  return (
    <div className="md-layout">
      <div className="md-scan">
        <button
          type="button"
          data-testid="return-scan"
          className="md-outline"
          onClick={() => void run(confirm)}
        >
          <Truck size={17} aria-hidden />
          {t("handoff")}
        </button>
        <small>{t("transitNote")}</small>
      </div>
    </div>
  );
}
