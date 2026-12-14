/** Fixed-source exercise. No external files, live bank calls, money instructions
 * or user-entered amounts. The original statement remains retrievable. */
import { createHash } from "node:crypto";
import { reconcileDay } from "../../../packages/commerce-server/reconciliation.mjs";
import { salesPeriod } from "../../../packages/commerce-server/seller-report.mjs";
import { fail } from "../../../packages/commerce-server/commerce-errors.mjs";
import { day, seedDay } from "./day-seed.mjs";
import { shopBook } from "./day-books.mjs";

const scope = "isolated-day-check-v1";
const digest = (data) =>
  createHash("sha256").update(JSON.stringify(data)).digest("hex");
const bad = () => fail("INVALID_TEST_STATEMENT", 409);
const stale = () => fail("DAY_CHANGED", 409);
const period = salesPeriod(day, day);
const steps = ["provider", "bank", "close"];
const explanations = ["revised-extract", "bank-supplement", "second-review"];
const batch = "LAB-20261025-01";
// The independent exercise bank statement is a fixed input. It is never
// computed from order totals. No seller payout is requested or simulated.
const bank = [
  { id: "LAB-BANK-01", batch, day, currency: "EUR", amountCents: 12878 },
  { id: "LAB-BANK-02", batch, day, currency: "EUR", amountCents: 2 },
];
const transfer = { batch, day, currency: "EUR", amountCents: 12880 };

function sources(lab, token) {
  const shop = shopBook(lab.store, token, period);
  const revised = lab.statement(period);
  // Only the initial external statement export contains the deliberate
  // one-cent errors. Underlying provider postings remain untouched.
  const sales = revised.filter((x) => x.kind === "capture");
  const initial = revised.map((row) => ({
    ...row,
    amountCents:
      row.amountCents + (row === sales[0] ? 1 : row === sales[1] ? -1 : 0),
  }));
  return { shop, initial, revised, transfer, bank };
}
function render(snapshot, n) {
  const { shop, initial, revised, bank, transfer } = snapshot;
  const report = reconcileDay(
    day,
    shop.rows,
    { movements: n ? revised : initial, transfer },
    n >= 2 ? bank : bank.slice(0, 1),
  );
  return {
    ...report,
    documents: shop.summary,
    matched: report.matched && !shop.summary.held && !shop.summary.unresolved,
  };
}
const changes = ({ lines }) =>
  lines
    .filter((x) => !!x.issue)
    .map(({ orderId, receipt, provider, shop }) => ({
      orderId,
      receipt,
      provider,
      shop,
    }));
const schema = `
 CREATE TABLE IF NOT EXISTS day_sources(day TEXT PRIMARY KEY,evidence TEXT NOT NULL,signature TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS day_decisions(
   day TEXT NOT NULL REFERENCES day_sources(day),position INTEGER NOT NULL CHECK(position BETWEEN 1 AND 3),
   actor TEXT NOT NULL REFERENCES users(id),at INTEGER NOT NULL,step TEXT NOT NULL,reason TEXT NOT NULL,
   revision TEXT NOT NULL,reviewed TEXT NOT NULL,signature TEXT NOT NULL,PRIMARY KEY(day,position),UNIQUE(day,revision));
`;
const immutable = ["day_sources", "day_decisions"]
  .flatMap((t) =>
    ["UPDATE", "DELETE"].map(
      (op) =>
        `CREATE TRIGGER IF NOT EXISTS block_${t}_${op} BEFORE ${op} ON ${t}
   BEGIN SELECT RAISE(ABORT,'This exercise is append-only'); END;`,
    ),
  )
  .join("\n");

function record(input, base) {
  const { position, actor, at, step, reason, revision, reviewed } = input;
  return digest({
    scope,
    day,
    base,
    position,
    actor,
    at,
    step,
    reason,
    revision,
    reviewed,
  });
}
function reviewStage(changed, report, n) {
  if (changed) return "changed";
  if (report.documents.held || report.documents.unresolved) return "blocked";
  if (!n && report.mismatches === 2) return "provider";
  if (n === 1 && report.providerMatched && !report.bankMatched) return "bank";
  if (n >= 2 && report.matched) return n === 2 ? "close" : "complete";
  return "blocked";
}
function projection(lab, token, actor) {
  const { db } = lab.store;
  const saved = db.prepare("SELECT * FROM day_sources WHERE day=?").get(day);
  if (!saved) bad();
  const snap = JSON.parse(saved.evidence);
  if (digest(snap) !== saved.signature) bad();
  const trace = db
    .prepare("SELECT * FROM day_decisions WHERE day=? ORDER BY position")
    .all(day);
  const first = trace[0]?.actor;
  const original = render(snap, 0);
  let report = original;
  let revision = digest([scope, saved.signature, 0, original]);
  const history = [];
  for (const [i, r] of trace.entries()) {
    if (
      r.position !== i + 1 ||
      r.step !== steps[i] ||
      r.reason !== explanations[i] ||
      r.revision !== revision ||
      r.signature !== record(r, saved.signature) ||
      (i === 2 ? r.actor === first : r.actor !== first) ||
      (i && r.at < trace[i - 1].at)
    )
      bad();
    report = render(snap, i + 1);
    if (r.reviewed !== digest(report)) bad();
    revision = r.signature;
    history.push({
      step: r.step,
      reason: r.reason,
      at: new Date(r.at).toISOString(),
      independent: i === 2,
      signature: revision,
    });
  }
  const current = sources(lab, token),
    n = trace.length;
  const changed = digest(current) !== saved.signature;
  if (changed) report = { ...render(current, n), matched: false };
  const stage = reviewStage(changed, report, n);
  const allowed =
    steps.includes(stage) &&
    (!first || (stage === "close" ? actor !== first : actor === first));
  const proposal =
    stage === "provider" || stage === "bank" ? render(snap, n + 1) : null;
  const view = {
    scope,
    stage,
    revision,
    allowed,
    history,
    report,
    source: saved.signature,
    opening: {
      differences: changes(original),
      bankDifference: original.bankDifference,
    },
    ...(stage === "provider" && {
      proposal: {
        differences: changes(original).map((x) => ({
          ...x,
          corrected: proposal.lines.find(
            (l) => l.orderId === x.orderId && l.receipt === x.receipt,
          )?.provider,
        })),
      },
    }),
    ...(stage === "bank" && { proposal: { receipt: proposal.receipts[1] } }),
    ...(changed && { previous: render(snap, n) }),
    ...(steps.includes(stage) && { reason: explanations[n] }),
    payable: false,
  };
  return { trace, view, next: proposal ?? report };
}

export function dayReview(lab) {
  const s = lab.store;
  const read = (token) =>
    s.tx(() => {
      const actor = s.require(token, "admin").user;
      return projection(lab, token, actor).view;
    });
  function apply(token, input) {
    return s.tx(() => {
      const actor = s.require(token, "admin").user;
      if (
        !input ||
        Object.keys(input).sort().join() !== "reason,revision,step" ||
        !steps.includes(input.step) ||
        input.reason !== explanations[steps.indexOf(input.step)] ||
        typeof input.revision !== "string" ||
        !/^[a-f0-9]{64}$/.test(input.revision)
      )
        fail("INVALID_DAY_REVIEW", 422);
      const { trace, view, next } = projection(lab, token, actor);
      if (view.stage === "changed" || view.stage === "blocked") stale();
      const old = trace.find((r) => r.revision === input.revision);
      if (
        old &&
        old.actor === actor &&
        old.step === input.step &&
        old.reason === input.reason
      )
        return view;
      if (view.revision !== input.revision || view.stage !== input.step)
        stale();
      if (!view.allowed) fail("INDEPENDENT_REVIEW_REQUIRED", 403);
      if (!next.providerMatched || (trace.length >= 1 && !next.matched))
        stale();
      const r = {
        ...input,
        position: trace.length + 1,
        actor,
        at: s.now(),
        reviewed: digest(next),
      };
      const signature = record(r, view.source);
      s.db
        .prepare("INSERT INTO day_decisions VALUES(?,?,?,?,?,?,?,?,?)")
        .run(
          day,
          r.position,
          actor,
          r.at,
          r.step,
          r.reason,
          r.revision,
          r.reviewed,
          signature,
        );
      s.audit(actor, "test-day-" + r.step, day, { signature });
      const result = projection(lab, token, actor).view;
      if (
        result.revision !== signature ||
        ["blocked", "changed"].includes(result.stage)
      )
        stale();
      return result;
    });
  }
  // A damaged day exercise cannot take the rest of the workbench down.
  function summary(token) {
    s.require(token, "admin");
    try {
      return read(token);
    } catch {
      return { stage: "unavailable" };
    }
  }
  return { scope, read, apply, summary };
}
export async function prepareDay(lab) {
  await seedDay(lab);
  const s = lab.store;
  s.db.exec(schema + immutable);
  const admin = s.createSession("admin").token;
  try {
    const start = sources(lab, admin),
      clean = render(start, 2);
    if (
      !clean.matched ||
      clean.documents.held ||
      clean.documents.unresolved ||
      clean.lines.length !== 6 ||
      clean.documents.orders.length !== 4 ||
      clean.documents.netFee !== 1249 ||
      clean.documents.remaining !== 11731
    )
      bad();
    s.db
      .prepare("INSERT INTO day_sources VALUES(?,?,?)")
      .run(day, JSON.stringify(start), digest(start));
    const review = dayReview(lab);
    if (review.read(admin).stage !== "provider") bad();
    return review;
  } finally {
    s.logout(admin);
  }
}
