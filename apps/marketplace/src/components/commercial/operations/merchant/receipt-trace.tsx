import { useId, useState } from "react";
import { CalendarClock, ChevronRight, Search, X } from "lucide-react";
import type { SettlementSummary } from "../../../../lib/commercial/merchant-desk";
import { useShopText } from "../../shop/i18n";
import { useMerchant } from "./format";

type Props = { s: SettlementSummary; showOrder?: (id: string) => void };
export function ReceiptTrace({ s, order, showOrder }: { order: string } & Props) {
  const { t, time, date, money } = useMerchant();
  const receipts = s.deliveries.filter((r) => r.order === order);
  const claims = s.claims.filter((c) => c.order === order);
  if (!receipts.length) return null;
  return (
    <section className="md-layout md-trace" data-testid="receipt-trace">
      <article className="md-paper">
        <div className="md-spread">
          <h3 className="md-heading">
            <CalendarClock size={19} aria-hidden />
            {t("receiptTrace")}
          </h3>
          <bdi>#{order}</bdi>
        </div>
        {receipts.map((p) => (
          <div className="md-trace-line" key={p.parcel} data-testid="trace-parcel">
            <div>
              <small>{t("shipment")}</small>
              <bdi>{p.parcel}</bdi>
            </div>
            <div>
              <small>{t("recent")}</small>
              {p.receivedAt === null ? (
                t(p.state === "unreceivedRefund" ? "unreceivedRefund" : "waiting")
              ) : (
                <time dateTime={new Date(p.receivedAt).toISOString()}>{time(p.receivedAt)}</time>
              )}
              {p.reportedAt !== undefined && (
                <small>
                  {t("reportedLate")} ·{" "}
                  <time
                    data-testid="trace-reported"
                    dateTime={new Date(p.reportedAt).toISOString()}
                  >
                    {time(p.reportedAt)}
                  </time>
                </small>
              )}
              {p.receiptReview && <small>{t("receiptCheck")}</small>}
              {p.correctedFrom !== undefined && (
                <small>
                  {t("corrected")} · {t("initial")} {time(p.correctedFrom)}
                </small>
              )}
              {p.awaitingEvidence && <small>{t("proofWait")}</small>}
              {p.method === "ready" && p.state !== "unreceivedRefund" && (
                <small>{t("proofReady")}</small>
              )}
            </div>
            <div>
              <small>{t("weekDue")}</small>
              {s.blocked || p.state === "review" ? (
                t("review")
              ) : !p.due ? (
                "—"
              ) : p.state !== "matched" ? (
                t("pending")
              ) : (
                <time data-testid="trace-due" dateTime={p.due}>
                  {date(p.due, true)}
                </time>
              )}
            </div>
            <div>
              <small>{t("afterFee")}</small>
              <bdi>{money(p.grossCents - p.feeCents)}</bdi>
            </div>
          </div>
        ))}
        {claims.map((c) => (
          <p className="md-scan" key={c.id}>
            <bdi>{c.id}</bdi> · {t(c.status)} · <bdi>{money(c.amountCents)}</bdi>
          </p>
        ))}
        <p className="md-muted">
          {t(
            receipts.every((r) => r.receivedAt === null && r.state !== "unreceivedRefund")
              ? "notDue"
              : "offsetHelp",
          )}
        </p>
        {showOrder && (
          <button
            type="button"
            className="md-link"
            data-testid="trace-open"
            onClick={() => showOrder(order)}
          >
            {t("openOrder")}
            <ChevronRight size={17} aria-hidden />
          </button>
        )}
      </article>
    </section>
  );
}

export function TraceSearch({ s, showOrder }: Props) {
  const inputId = useId();
  const [query, search] = useState(""),
    [count, limit] = useState(3);
  const { t } = useMerchant(),
    text = useShopText();
  const q = query.trim().replace(/^#/, "").toLowerCase();
  const matches = (id: string) => id.toLowerCase().includes(q);
  const ids = new Set<string>();
  if (q) {
    for (const r of s.deliveries) if (matches(r.parcel) || matches(r.order)) ids.add(r.order);
    for (const c of s.claims) if (matches(c.id)) ids.add(c.order);
  }
  return (
    <div className="md-trace-search">
      <label htmlFor={inputId} className="md-trace-label">
        {t("traceSearch")}
      </label>
      <div className="md-stock-search">
        <div className="md-trace-input">
          <Search aria-hidden size={19} />
          <input
            id={inputId}
            data-testid="trace-search"
            autoComplete="off"
            type="search"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              limit(3);
            }}
            placeholder={t("traceNumber")}
          />
        </div>
        {query && (
          <button
            type="button"
            className="md-outline"
            onClick={() => search("")}
            data-testid="trace-clear"
          >
            <X size={15} aria-hidden />
            {t("clearSearch")}
          </button>
        )}
      </div>
      {q && <p role="status">{ids.size ? t("orders") + " · " + ids.size : text.noResults}</p>}
      {Array.from(ids)
        .slice(0, count)
        .map((id) => (
          <ReceiptTrace key={id} s={s} order={id} showOrder={showOrder} />
        ))}
      {ids.size > count && (
        <button type="button" className="md-link" onClick={() => limit(count + 5)}>
          {t("more")} ({ids.size - count})
        </button>
      )}
    </div>
  );
}
