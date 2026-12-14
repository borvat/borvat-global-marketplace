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
              state: z.enum(["matched", "review", "pending"]),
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
              status: z.enum(["open", "transit", "received", "credited", "released", "review"]),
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
export type ShopSection = "overview" | "orders" | "products" | "delivery" | "payments" | "invoices";
export function readDesk(data: unknown, seller: string): DeskData {
  const checked = packet.parse(data);
  const s = checked.summary;
  const guard = (ok: boolean) => {
    if (!ok) throw Error("INVALID_MERCHANT_DESK");
  };
  guard(s.seller === seller && s.next === nextWednesday(s.asOf) && s.date === shopDay(s.asOf));
  const parcels = new Set<string>(),
    orders = new Set<string>();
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
    guard(!parcels.has(p.parcel) && p.grossCents >= p.feeCents);
    parcels.add(p.parcel);
    orders.add(p.order);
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
    waiting === s.awaiting &&
      awaiting === s.awaitingCents &&
      gross === s.grossCents &&
      fee === s.feeCents,
  );
  guard(checked.tasks.every((t) => orders.has(t.order)));
  const seen = new Set<string>();
  for (const c of s.claims) {
    guard(orders.has(c.order) && !seen.has(c.id));
    seen.add(c.id);
    guard(
      c.openedAt === null
        ? c.deadline === null && ["received", "credited"].includes(c.status)
        : c.openedAt <= s.asOf && holdDeadline(c.openedAt) === c.deadline,
    );
    if (c.status === "credited") {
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
    guard(!seen.has(p.reference) && p.at <= s.asOf);
    seen.add(p.reference);
    paid += p.amountCents;
  }
  guard(
    s.heldCents === held &&
      s.paidCents === paid &&
      s.creditedCents === credit &&
      s.restoredCents === reversed &&
      s.expiredCents === expired &&
      s.accruedCents === gross - fee,
  );
  let next = 0,
    later = 0,
    debits = paid + held + credit - reversed,
    previous = "";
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
      p.due,
      p.receivedAt === null ? "awaiting" : p.state,
      p.grossCents,
      p.feeCents,
      0,
      0,
      0,
      0,
      "",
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
      ["released", "credited"].includes(c.status) ? 0 : c.amountCents,
      c.status === "credited" ? c.amountCents : 0,
      c.feeRestoredCents ?? 0,
      0,
      iso(c.deadline),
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
    ]);
  return rows.map((r) => r.join(",")).join("\r\n") + "\r\n";
}
