import { useEffect, useMemo, useState } from "react";
import { DataTable, Row, Cell, StatusBadge } from "@/components/demo/shell";
import { formatEur } from "@/lib/format";
import {
  summarizeProfitability,
  UNPROVEN_LABEL,
  type CostCategory,
  type ProfitabilityLedgerEntry,
} from "@/lib/profitability/domain";
import { fetchOwnProfitabilityEntries } from "@/lib/profitability/repository";

const CATEGORY_LABELS: Record<CostCategory | "revenue" | "vat_treatment", string> = {
  revenue: "Revenue",
  cogs: "COGS",
  commission: "Commission",
  shipping: "Shipping",
  returns_refunds: "Returns/refunds",
  ad_spend: "Ad spend",
  vat: "VAT",
  vat_treatment: "VAT treatment",
};

function money(cents: number | null): string {
  return cents === null ? UNPROVEN_LABEL : formatEur(cents);
}

/**
 * Seller profitability: server-owned ledger only. A missing cost category
 * is shown as غير مثبت and blocks net profit/margin; it is never treated
 * as zero. Only an explicit confirmed-zero ledger entry counts as zero.
 */
export function ProfitabilityDashboard() {
  const [days, setDays] = useState(90);
  const [groupBy, setGroupBy] = useState<"product" | "reel">("product");
  const [state, setState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [entries, setEntries] = useState<ProfitabilityLedgerEntry[]>([]);

  useEffect(() => {
    let cancelled = false;
    setState("loading");
    const to = new Date();
    const from = new Date(to.getTime() - days * 24 * 60 * 60 * 1000);
    fetchOwnProfitabilityEntries({ fromIso: from.toISOString(), toIso: to.toISOString() })
      .then((result) => {
        if (cancelled) return;
        setEntries(result.entries);
        setState(result.state);
      })
      .catch(() => {
        if (!cancelled) setState("unavailable");
      });
    return () => {
      cancelled = true;
    };
  }, [days]);

  const summaries = useMemo(() => summarizeProfitability(entries, groupBy), [entries, groupBy]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-[13px]">
        {[30, 90, 365].map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setDays(value)}
            className={`rounded-full border px-3 py-1 ${days === value ? "bg-foreground text-background" : ""}`}
          >
            Last {value} days
          </button>
        ))}
        {(["product", "reel"] as const).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setGroupBy(value)}
            className={`rounded-full border px-3 py-1 capitalize ${groupBy === value ? "bg-foreground text-background" : ""}`}
          >
            By {value}
          </button>
        ))}
        <span className="ml-auto text-muted-foreground">
          Server ledger only · costs must match every order · missing costs are {UNPROVEN_LABEL},
          never zero
        </span>
      </div>

      {state === "loading" ? (
        <p className="text-[13px] text-muted-foreground">Loading profitability ledger…</p>
      ) : state === "unavailable" || summaries.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">
          Profitability is {UNPROVEN_LABEL}: no server ledger entries are available for this period
          yet.
        </p>
      ) : (
        <DataTable
          columns={[
            "Period",
            groupBy === "reel" ? "Product / Reel" : "Product",
            "Revenue",
            "COGS",
            "Commission",
            "Shipping",
            "Returns",
            "Ads",
            "VAT",
            "Net profit",
            "Margin",
            "Status",
          ]}
          minWidth={1180}
        >
          {summaries.map((summary) => (
            <Row key={summary.key}>
              <Cell className="text-[12px]">{summary.period}</Cell>
              <Cell className="text-[12px]">
                {summary.productId}
                {groupBy === "reel" ? ` / ${summary.reelId ?? "no reel"}` : ""}
                <div className="text-muted-foreground">
                  VAT: {summary.vatTreatments.join(", ") || UNPROVEN_LABEL} · Orders matched{" "}
                  {summary.fullyMatchedOrderCount}/{summary.orderCount}
                </div>
              </Cell>
              <Cell className="tabular-nums">{money(summary.revenueCents)}</Cell>
              <Cell className="tabular-nums">{money(summary.costsCents.cogs)}</Cell>
              <Cell className="tabular-nums">{money(summary.costsCents.commission)}</Cell>
              <Cell className="tabular-nums">{money(summary.costsCents.shipping)}</Cell>
              <Cell className="tabular-nums">{money(summary.costsCents.returns_refunds)}</Cell>
              <Cell className="tabular-nums">{money(summary.costsCents.ad_spend)}</Cell>
              <Cell className="tabular-nums">{money(summary.costsCents.vat)}</Cell>
              <Cell className="tabular-nums font-medium">{money(summary.netProfitCents)}</Cell>
              <Cell className="tabular-nums">
                {summary.marginRatio === null
                  ? UNPROVEN_LABEL
                  : `${(summary.marginRatio * 100).toFixed(1)}%`}
              </Cell>
              <Cell>
                {summary.complete ? (
                  <StatusBadge tone="good">Complete</StatusBadge>
                ) : (
                  <span className="text-[12px]">
                    <StatusBadge tone="warn">{UNPROVEN_LABEL}</StatusBadge>{" "}
                    {summary.missingCategories.map((c) => CATEGORY_LABELS[c]).join(", ")}
                  </span>
                )}
              </Cell>
            </Row>
          ))}
        </DataTable>
      )}
    </div>
  );
}
