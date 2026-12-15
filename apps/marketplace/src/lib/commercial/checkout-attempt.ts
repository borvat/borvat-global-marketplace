import { z } from "zod";

export const receiptId = z
  .string()
  .regex(/^BVT-TEST-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i);
const localId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/);
const attemptKey = "borvat-connected-checkout-v1";
const attemptSchema = z.strictObject({
  key: localId,
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  quoteId: localId.nullable(),
});
export type Attempt = z.infer<typeof attemptSchema>;
const orderedLine = z.object({
  offerId: localId,
  quantity: z.number().int().min(1).max(10),
});
export const savedCartLine = orderedLine.extend({
  previousCents: z.number().int().min(1).max(100_000_000).optional(),
});
export const checkoutResult = z.strictObject({
  order: z
    .strictObject({
      id: receiptId,
      lines: z
        .array(orderedLine)
        .min(1)
        .max(30)
        .refine((lines) => new Set(lines.map((l) => l.offerId)).size === lines.length),
    })
    .nullable(),
});

/** Persist only an opaque retry key, quote ID and digest. Never save the address in this store. */
export function readAttempt() {
  let raw: string | null;
  try {
    raw = sessionStorage.getItem(attemptKey);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    return attemptSchema.parse(JSON.parse(raw));
  } catch {
    throw new Error("Controleer eerst je bestellingen voordat je opnieuw probeert.");
  }
}
export function saveAttempt(attempt: Attempt) {
  try {
    sessionStorage.setItem(attemptKey, JSON.stringify(attemptSchema.parse(attempt)));
    if (readAttempt()?.key !== attempt.key) throw Error();
  } catch {
    throw new Error("Browseropslag is niet beschikbaar. Er is geen testbestelling bevestigd.");
  }
}
export function clearAttempt(key: string) {
  try {
    if (readAttempt()?.key === key) sessionStorage.removeItem(attemptKey);
  } catch {
    /* A positive server receipt takes precedence over optional browser state. */
  }
}
