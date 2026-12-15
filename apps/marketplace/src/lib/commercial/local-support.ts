import { z } from "zod";
import {
  advance,
  isReferral,
  topics,
  type Participant,
  type CaseInput,
  type SupportCase,
} from "../../../../../packages/markets/support.mjs";
import { LANGUAGES } from "../../../../../packages/markets/index.mjs";
import type { DemoOrder, DemoSnapshot } from "./demo-adapter";

type LocalHistory = SupportCase & { legacyCount?: number };

export function postLocalCase(
  snapshot: DemoSnapshot,
  orderId: string,
  offerId: string,
  role: Participant,
  input: CaseInput,
  at: string,
): SupportCase[] {
  const order = snapshot.orders.find((o) => o.id === orderId);
  const line = order?.lines.find((l) => l.offerId === offerId);
  const cases = snapshot.cases ?? [];
  const current: LocalHistory | undefined = cases.find(
    (t) => t.orderId === orderId && t.offerId === offerId,
  );
  if (role === "seller" && !current?.events.some(isReferral))
    throw new Error("Controleer het laatste bericht en probeer opnieuw.");
  const result = advance(current, role, input, at);
  if ("error" in result && result.error === "WRITE_NEW_MESSAGE")
    throw new Error("Schrijf een nieuw bericht voor deze ontvanger.");
  if (!order?.checkout || !line || "error" in result)
    throw new Error("Controleer het laatste bericht en probeer opnieuw.");
  if (result.replay) return cases;
  return [
    {
      ...result.thread,
      orderId,
      offerId,
      sellerId: line.sellerId,
      ...(current?.legacyCount && { legacyCount: current.legacyCount }),
    },
    ...cases.filter((t) => t !== current),
  ];
}

const savedCase = z.object({
  orderId: z.string().max(160),
  offerId: z.string().max(160),
  sellerId: z.string().max(160),
  topic: z.enum(topics),
  version: z.number().int().positive().max(44).optional(),
  legacyCount: z.number().int().positive().max(44).optional(),
  events: z
    .array(
      z.object({
        role: z.enum(["buyer", "seller", "admin"]),
        at: z.iso.datetime(),
        action: z.enum([
          "open",
          "consult",
          "reply",
          "close",
          "escalate",
          "accept",
          "decline",
          "appeal",
          "confirm",
          "revise",
        ]),
        language: z.enum(LANGUAGES),
        message: z.string().max(750),
      }),
    )
    .min(1)
    .max(44),
});

/** Only replay valid histories. The stored state, due date and user-supplied extras are never authoritative. */
export function readCases(raw: unknown, orders: DemoOrder[]): SupportCase[] {
  const cases: SupportCase[] = [];
  if (!Array.isArray(raw)) return cases;
  const index = new Map(orders.map((o) => [o.id, o]));
  for (const value of raw) {
    const read = savedCase.safeParse(value);
    if (!read.success) continue;
    const { orderId, offerId, sellerId, topic, events } = read.data;
    const order = index.get(orderId);
    if (
      !order?.checkout ||
      !order.lines.some((l) => l.offerId === offerId && l.sellerId === sellerId) ||
      cases.some((c) => c.orderId === orderId && c.offerId === offerId)
    )
      continue;
    // Reconstruct the original, versionless browser histories without
    // creating referrals. Active submissions always use platform-first rules.
    const legacyCount =
      read.data.version === undefined ? events.length : (read.data.legacyCount ?? 0);
    if (legacyCount > events.length || events.slice(0, legacyCount).some(isReferral)) continue;
    let thread: LocalHistory | undefined;
    for (const [version, e] of events.entries()) {
      const legacy = version < legacyCount;
      if (
        legacy &&
        thread &&
        ((e.role === "admin" && ["reply", "escalate"].includes(e.action)) ||
          (e.role === "seller" && e.action === "reply" && thread.state !== "waitingSeller"))
      ) {
        thread = undefined;
        break;
      }
      if (
        legacy &&
        thread?.state === "waitingBuyer" &&
        e.role === "seller" &&
        e.action === "escalate"
      )
        thread.state = "waitingSeller";
      const step = advance(
        thread,
        e.role,
        { version, action: e.action, language: e.language, message: e.message, topic },
        e.at,
      );
      if ("error" in step || step.replay) {
        thread = undefined;
        break;
      }
      thread = { ...step.thread, orderId, offerId, sellerId, ...(legacyCount && { legacyCount }) };
      if (legacy && (e.action === "open" || e.action === "reply")) {
        if (version + 1 === legacyCount) thread.state = "waitingPlatform";
        else thread.state = e.role === "seller" ? "waitingBuyer" : "waitingSeller";
      }
    }
    if (thread) cases.push(thread);
  }
  return cases;
}
