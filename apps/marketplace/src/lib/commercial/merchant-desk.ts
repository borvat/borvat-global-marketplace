import { z } from "zod";
import {
  deliveryWeek,
  holdDeadline,
  nextWednesday,
  shopDay,
} from "../../../../../packages/markets/settlement.mjs";

const cents = z.number().int().safe().nonnegative();
const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/);
const instant = z.number().int().min(0).max(253339228800000);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const task = z
  .object({
    order: id,
    at: z.string().datetime(),
    kind: z.enum(["dispatch", "documents", "check", "credit", "reply", "return", "delay"]),
  })
  .strict();
const packet = z
  .object({
    name: z.string().min(1).max(160),
    tasks: z.array(task),
    summary: z
      .object({
        schema: z.literal("borvat.test-settlement.v1"),
        seller: id,
        company: id,
        currency: z.literal("EUR"),
        simulation: z.literal(true),
        basis: z.literal("customer-delivery"),
        asOf: instant,
        date: day,
        timeZone: z.literal("Europe/Amsterdam"),
        next: day,
        pending: cents,
        review: cents,
        blocked: z.boolean(),
        awaiting: cents,
        awaitingCents: cents,
        grossCents: cents,
        feeCents: cents,
        accruedCents: cents,
        paidCents: cents,
        creditedCents: cents,
        restoredCents: cents,
        heldCents: cents,
        expiredCents: cents,
        shortfallCents: cents,
        upcomingCents: cents.nullable(),
        laterCents: cents.nullable(),
        deliveries: z.array(
          z
            .object({
              order: id,
              parcel: id,
              grossCents: cents,
              feeCents: cents,
              receivedAt: instant.nullable(),
              reportedAt: instant.optional(),
              method: z.enum(["home", "ready", "collection"]).optional(),
              correctedFrom: instant.optional(),
              receiptReview: z.literal(true).optional(),
              awaitingEvidence: z.literal(true).optional(),
              state: z.enum(["matched", "review", "pending", "unreceivedRefund"]),
              due: day.nullable(),
            })
            .strict(),
        ),
        weeks: z.array(
          z
            .object({
              from: day,
              through: day,
              due: day,
              count: cents,
              parcels: cents,
              grossCents: cents,
              feeCents: cents,
              remainingCents: cents,
              offsetCents: cents,
            })
            .strict(),
        ),
        claims: z.array(
          z
            .object({
              order: id,
              id,
              openedAt: instant.nullable(),
              amountCents: cents,
              deadline: instant.nullable(),
              status: z.enum([
                "open",
                "transit",
                "dispute",
                "received",
                "credited",
                "released",
                "review",
                "unlinkedRefund",
                "unreceivedRefund",
              ]),
              feeRestoredCents: cents.optional(),
            })
            .strict(),
        ),
        transfers: z.array(z.object({ at: instant, reference: id, amountCents: cents }).strict()),
      })
      .strict(),
  })
  .strict();
export type DeskData = z.infer<typeof packet>;
export type DeskTask = DeskData["tasks"][number];
export type SettlementSummary = DeskData["summary"];
export type ShopSection =
  | "simulator"
  | "overview"
  | "orders"
  | "picking"
  | "products"
  | "delivery"
  | "payments"
  | "invoices";
export function readDesk(data: unknown, seller: string): DeskData {
  const checked = packet.parse(data);
  const s = checked.summary;
  const guard = (ok: boolean) => {
    if (!ok) throw Error("INVALID_MERCHANT_DESK");
  };
  guard(s.seller === seller && s.next === nextWednesday(s.asOf) && s.date === shopDay(s.asOf));
  const parcels = new Set<string>();
  const orders = new Map<string, { gross: number; fee: number; awaiting: boolean }>();
  const weeks = new Map<
    string,
    {
      orders: Set<string>;
      gross: number;
      fee: number;
      count: number;
      from: string;
      through: string;
    }
  >();
  const states = new Map<string, SettlementSummary["deliveries"][number]["state"]>();
  const reviews = new Set<string>();
  const voids = new Map<string, number>();
  let gross = 0,
    fee = 0,
    held = 0,
    credit = 0,
    reversed = 0,
    expired = 0,
    paid = 0,
    waiting = 0,
    awaiting = 0;
  for (const p of s.deliveries) {
    guard(!parcels.has(p.parcel) && p.grossCents > 0 && p.grossCents >= p.feeCents);
    const physical = p.method === "home" || p.method === "collection";
    if (p.method) guard(physical === (p.receivedAt !== null));
    if (p.correctedFrom !== undefined) guard(physical && p.correctedFrom <= s.asOf);
    if (p.awaitingEvidence) guard(!p.method && p.receivedAt === null);
    if (p.receiptReview) guard(physical);
    if (p.receiptReview || p.state === "review") reviews.add(p.order);
    guard(
      p.reportedAt === undefined ||
        (p.receivedAt !== null && p.reportedAt >= p.receivedAt && p.reportedAt <= s.asOf),
    );
    parcels.add(p.parcel);
    const balance = orders.get(p.order) ?? { gross: 0, fee: 0, awaiting: false };
    balance.gross += p.grossCents;
    balance.fee += p.feeCents;
    balance.awaiting ||= p.receivedAt === null;
    guard(Number.isSafeInteger(balance.gross) && Number.isSafeInteger(balance.fee));
    orders.set(p.order, balance);
    guard(!states.has(p.order) || states.get(p.order) === p.state);
    states.set(p.order, p.state);
    if (p.state === "unreceivedRefund") {
      guard(p.due === null && p.receivedAt === null);
      voids.set(p.order, (voids.get(p.order) ?? 0) + p.grossCents);
      continue;
    }
    if (p.receivedAt === null) {
      guard(p.due === null);
      waiting++;
      awaiting += p.grossCents - p.feeCents;
      continue;
    }
    const { due, from, through } = deliveryWeek(p.receivedAt);
    guard(p.due === due && p.receivedAt <= s.asOf);
    if (p.state !== "matched") continue;
    const w = weeks.get(due) ?? {
      orders: new Set<string>(),
      gross: 0,
      fee: 0,
      count: 0,
      from,
      through,
    };
    gross += p.grossCents;
    fee += p.feeCents;
    w.gross += p.grossCents;
    w.fee += p.feeCents;
    w.orders.add(p.order);
    w.count++;
    weeks.set(due, w);
  }
  guard(
    s.pending === [...states.values()].filter((v) => v === "pending").length &&
      s.review === reviews.size &&
      waiting === s.awaiting &&
      awaiting === s.awaitingCents &&
      gross === s.grossCents &&
      fee === s.feeCents,
  );
  guard(checked.tasks.every((t) => orders.has(t.order)));
  const seen = new Set<string>();
  for (const c of s.claims) {
    const balance = orders.get(c.order);
    if (!balance) throw Error("INVALID_MERCHANT_DESK");
    guard(!seen.has(c.id));
    seen.add(c.id);
    guard(
      c.openedAt === null
        ? c.deadline === null &&
            ["received", "credited", "unlinkedRefund", "unreceivedRefund"].includes(c.status)
        : c.openedAt <= s.asOf && holdDeadline(c.openedAt) === c.deadline,
    );
    guard(c.amountCents > 0 && (c.status === "credited" || c.feeRestoredCents === undefined));
    // The total for the shop can still add up when a single order has
    // been overdrawn. An expired hold uses no part of its original sale.
    if (c.status !== "released") {
      balance.gross -= c.amountCents;
      balance.fee -= c.feeRestoredCents ?? 0;
      guard(balance.gross >= 0 && balance.fee >= 0);
    }
    if (c.status === "unreceivedRefund") {
      guard(voids.has(c.order));
      voids.set(c.order, (voids.get(c.order) ?? 0) - c.amountCents);
    } else if (c.status === "unlinkedRefund") {
      guard(states.get(c.order) === "review");
    } else if (c.status === "credited") {
      guard(
        states.get(c.order) === "matched" &&
          !balance.awaiting &&
          c.feeRestoredCents !== undefined &&
          c.feeRestoredCents <= c.amountCents,
      );
      credit += c.amountCents;
      reversed += c.feeRestoredCents ?? 0;
    } else if (c.status === "released") {
      guard(c.deadline !== null && c.deadline <= s.asOf);
      expired += c.amountCents;
    } else {
      guard(c.status !== "open" || (c.deadline !== null && c.deadline > s.asOf));
      held += c.amountCents;
    }
  }
  for (const p of s.transfers) {
    guard(!seen.has(p.reference) && p.at <= s.asOf && p.amountCents > 0);
    seen.add(p.reference);
    paid += p.amountCents;
  }
  guard(
    [...voids.values()].every((value) => value === 0) &&
      s.heldCents === held &&
      s.paidCents === paid &&
      s.creditedCents === credit &&
      s.restoredCents === reversed &&
      s.expiredCents === expired &&
      s.accruedCents === gross - fee,
  );
  let next = 0,
    later = 0,
    debits = paid + held + (credit - reversed),
    previous = "";
  guard(Number.isSafeInteger(debits));
  for (const w of s.weeks) {
    const b = weeks.get(w.due);
    if (!b) throw Error("INVALID_MERCHANT_DESK");
    guard(
      w.due > previous &&
        w.from === b.from &&
        w.through === b.through &&
        w.grossCents === b.gross &&
        w.feeCents === b.fee &&
        w.count === b.orders.size &&
        w.parcels === b.count,
    );
    const applied = Math.min(debits, b.gross - b.fee);
    guard(applied === w.offsetCents && w.remainingCents === b.gross - b.fee - applied);
    debits -= applied;
    if (w.due <= s.next) next += w.remainingCents;
    else later += w.remainingCents;
    weeks.delete(w.due);
    previous = w.due;
  }
  guard(
    weeks.size === 0 &&
      s.shortfallCents === debits &&
      s.blocked === (s.review > 0 || s.claims.some((c) => c.status === "review")),
  );
  guard(
    s.blocked
      ? s.upcomingCents === null && s.laterCents === null
      : s.upcomingCents === next && s.laterCents === later,
  );
  return checked;
}

export function isHeld(status: SettlementSummary["claims"][number]["status"]) {
  return ["open", "transit", "dispute", "received", "review"].includes(status);
}

// Machine-readable audit trail in cents. No customer data or free-form cells.
export function merchantCSV(s: SettlementSummary) {
  const rows: (string | number | null)[][] = [
    [
      "BORVAT_TEST_EUR",
      "shop",
      "company",
      "order",
      "reference",
      "timestamp_utc",
      "due_day",
      "state",
      "gross_cents",
      "fee_cents",
      "held_cents",
      "credited_cents",
      "restored_fee_cents",
      "paid_cents",
      "hold_deadline_utc",
      "claim_amount_cents",
      "customer_receipt_amsterdam",
      "late_report_utc",
    ],
  ];
  const iso = (ms: number | null) => (ms === null ? "" : new Date(ms).toISOString());
  for (const p of s.deliveries)
    rows.push([
      "delivery",
      s.seller,
      s.company,
      p.order,
      p.parcel,
      iso(p.receivedAt),
      p.receiptReview ? "" : p.due,
      p.receiptReview
        ? "receipt_review"
        : p.awaitingEvidence
          ? "waiting_for_scan"
          : p.method === "ready"
            ? "at_pickup_point"
            : p.receivedAt === null && p.state !== "unreceivedRefund"
              ? "awaiting"
              : p.state,
      p.grossCents,
      p.feeCents,
      0,
      0,
      0,
      0,
      "",
      0,
      p.receivedAt === null ? "" : shopDay(p.receivedAt),
      iso(p.reportedAt ?? null),
    ]);
  for (const c of s.claims)
    rows.push([
      "claim",
      s.seller,
      s.company,
      c.order,
      c.id,
      iso(c.openedAt),
      "",
      c.status,
      0,
      0,
      isHeld(c.status) ? c.amountCents : 0,
      c.status === "credited" ? c.amountCents : 0,
      c.feeRestoredCents ?? 0,
      0,
      iso(c.deadline),
      c.amountCents,
      "",
      "",
    ]);
  for (const p of s.transfers)
    rows.push([
      "transfer",
      s.seller,
      s.company,
      "",
      p.reference,
      iso(p.at),
      "",
      "observed",
      0,
      0,
      0,
      0,
      0,
      p.amountCents,
      "",
      0,
      "",
      "",
    ]);
  return rows.map((r) => r.join(",")).join("\r\n") + "\r\n";
}
