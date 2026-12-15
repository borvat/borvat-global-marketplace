import { z } from "zod";
import { deliveryWeek } from "../../../../../packages/markets/settlement.mjs";

const key = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/);
const instant = z.number().int().positive().max(253339228800000);
const receipt = z
  .object({
    scan: z.number().int().positive().safe(),
    order: key,
    parcel: z.string().regex(/^TEST-[A-F0-9]{14}$/),
    seller: key,
    company: key,
    before: instant,
    after: instant,
    reported: instant,
    previousDue: z.string(),
    proposedDue: z.string(),
  })
  .strict();
const reviews = z.object({ items: z.array(receipt).max(50), more: z.boolean() }).strict();

export type ReceiptReview = z.infer<typeof receipt>;
export function receiptQueue(
  data: unknown,
  shops: {
    asOf: number;
    rows: { seller: string; company: string; statement: { upcomingCents: number | null } | null }[];
  },
) {
  const validated = reviews.safeParse(data);
  if (!validated.success) return null;
  const seen = new Set<string>();
  let last = 0;
  for (const item of validated.data.items) {
    const row = shops.rows.find((s) => s.seller === item.seller && s.company === item.company);
    if (
      !row?.statement ||
      row.statement.upcomingCents !== null ||
      item.scan <= last ||
      seen.has(item.parcel) ||
      item.before === item.after ||
      Math.max(item.before, item.after) > item.reported ||
      item.reported > shops.asOf ||
      deliveryWeek(item.before).due !== item.previousDue ||
      deliveryWeek(item.after).due !== item.proposedDue
    )
      return null;
    seen.add(item.parcel);
    last = item.scan;
  }
  return validated.data;
}
