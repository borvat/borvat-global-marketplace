import { deliveryWeek } from "../../../../../packages/markets/settlement.mjs";
import type { SettlementSummary } from "./merchant-desk";

type Row = SettlementSummary["deliveries"][number];

function priority(r: Row) {
  if (r.receiptReview) return 1;
  if (r.awaitingEvidence) return 2;
  if (r.correctedFrom !== undefined) return 3;
  if (r.reportedAt !== undefined && r.due !== deliveryWeek(r.reportedAt).due) return 4;
  if (r.method === "ready" && r.state !== "unreceivedRefund") return 5;
  return 0;
}

export function receiptCases(s: SettlementSummary) {
  const rows = s.deliveries
    .map((row) => ({ row, rank: priority(row) }))
    .filter((x) => x.rank)
    .sort((a, b) => a.rank - b.rank);
  const check = !rows.length || rows[0].rank <= 2 || rows[0].rank === 5 || s.blocked;
  return { rows, label: check ? ("checkDates" as const) : ("whyWeek" as const) };
}
