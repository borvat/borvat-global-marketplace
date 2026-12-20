import { iso } from "zod";

// Datetimes from timestamptz must identify an instant independently of the
// viewer's time zone. Date.parse alone normalizes impossible calendar dates.
const timestamp = iso.datetime({ offset: true });
export function evidenceTime(value: unknown): number {
  return typeof value === "string" && timestamp.safeParse(value).success ? Date.parse(value) : NaN;
}
export function filled(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
export function whole(value: unknown, min = 0): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min;
}
