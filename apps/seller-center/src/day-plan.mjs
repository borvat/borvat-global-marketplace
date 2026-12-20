/** A list of links derived from one synthetic workspace.
 * No generated action, AI call, commercial score or new workflow authority. */
import { shopDay } from "../../../packages/markets/settlement.mjs";
import {
  available,
  ensure,
  experimentStart,
  holdDeadline,
  missingSteps,
  queue,
  requested,
  returnBacklog,
  statement,
  who,
  whole,
} from "./workflows.mjs";
import { flaggedReturns } from "./return-checks.mjs";

const minute = 60000;
export const lastMoment = experimentStart + 90 * 86400000;
export function viewAt(s, at) {
  ensure(whole(at, s.at, lastMoment), "clock");
  return at === s.at ? s : { ...s, at };
}

/** Amsterdam calendar turns occur on minute boundaries in this exercise.
 * A fractional-minute hold or handover deadline needs its own wake-up. */
export function nextRefresh(s) {
  if (s.at >= lastMoment) return null;
  let next = Math.min(lastMoment, (Math.floor(s.at / minute) + 1) * minute);
  function consider(at) {
    if (at > s.at && at < next) next = at;
  }
  for (const o of queue(s)) consider(o.cutoff);
  for (const m of s.messages) if (m.state === "waitingSeller") consider(m.due);
  for (const r of s.returns)
    if (r.status === "open") consider(holdDeadline(r.openedAt));
  return next;
}
export function timeLeft(deadline, at) {
  return deadline === null
    ? null
    : Math.max(0, Math.ceil((deadline - at) / 1000));
}
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const earliest = (rows, field) =>
  [...rows].sort((a, b) => a[field] - b[field] || byId(a, b));
export function dayPlan(s, summary = statement(s)) {
  const owner = who(s.shop);
  ensure(
    owner.company === s.company &&
      owner.seller === s.seller &&
      summary.seller === s.seller &&
      summary.company === s.company &&
      summary.asOf === s.at,
    "scope",
  );
  for (const [rows, kind] of [
    [s.orders, "BV"],
    [s.messages, "QS"],
    [s.returns, "RT"],
  ]) {
    const keys = new Set();
    for (const row of rows) {
      ensure(
        typeof row.id === "string" &&
          row.id.startsWith(kind + "-" + owner.tag + "-") &&
          !keys.has(row.id),
        "scope",
      );
      keys.add(row.id);
    }
  }
  const tasks = [];
  const add = (kind, icon, label, rows, extra = {}) => {
    if (rows.length)
      tasks.push({ kind, icon, label, count: rows.length, ...extra });
  };
  const today = shopDay(s.at);
  const active = earliest(queue(s), "cutoff");
  const due = active.filter((o) => shopDay(o.cutoff) <= today);
  const replies = earliest(
    s.messages.filter((m) => m.state === "waitingSeller"),
    "due",
  );
  const reminders = [];
  const deadlines = (kind, icon, label, rows, field) => {
    if (!rows.length) return;
    const at = rows[0][field];
    ensure(whole(at, 1, Number.MAX_SAFE_INTEGER), "clock");
    const task = {
      kind,
      icon,
      label,
      count: rows.length,
      ref: rows[0].id,
      at,
      late: rows.filter((r) => r[field] <= s.at).length,
    };
    (shopDay(at) <= today ? tasks : reminders).push(task);
  };
  deadlines(
    "orders",
    "orders",
    due.length
      ? due[0].cutoff <= s.at
        ? "throughToday"
        : "readyToday"
      : "openOrders",
    due.length ? due : active,
    "cutoff",
  );
  deadlines("support", "support", "pendingResponse", replies, "due");
  // Equal deadlines retain order handover before a message. Reordering source
  // arrays never trades a deadline for a higher amount or larger shop.
  tasks.sort((a, b) => a.at - b.at);
  const incomplete = earliest(
    s.returns.filter((r) => r.status === "received" && !r.decision),
    "receivedAt",
  );
  const checks = earliest(
    s.returns.filter((r) => returnBacklog(s, r).length),
    "receivedAt",
  );
  add(
    "inspection",
    "returns",
    incomplete[0]?.inspected ? "decision" : "inspection",
    incomplete,
    { ref: incomplete[0]?.id },
  );
  add("pendingChecks", "products", "pendingChecks", checks, {
    ref: checks[0]?.id,
  });
  if (summary.blocked || summary.shortfallCents) {
    const review = summary.claims.filter((c) => c.status === "review");
    tasks.push({
      kind: "finance",
      icon: "finance",
      label: summary.blocked ? "needsAttention" : "carry",
      count: Math.max(1, review.length),
    });
  }
  const documents = earliest(requested(s), "createdAt");
  add("invoices", "invoices", "newRequests", documents, {
    ref: documents[0]?.id,
  });
  if (s.preferences.warnings) {
    const low = s.products
      .filter((p) => p.state === "live")
      .map((p) => ({ id: p.sku, free: available(s, p) }))
      .filter((p) => p.free <= 5);
    const [first] = earliest(low, "free");
    add("products", "products", "lowStock", low, {
      ref: first?.id,
      free: first?.free,
    });
  }
  tasks.push(...reminders.sort((a, b) => a.at - b.at));
  add(
    "register",
    "register",
    "remainingSteps",
    missingSteps.filter((k) => !s.registration.includes(k)),
  );
  return {
    first: tasks[0] ?? null,
    tasks,
    active: active.length,
    due: due.length,
    cutoff: active[0]?.cutoff ?? null,
    alerts: flaggedReturns(s).size,
  };
}
