import { useState } from "react";

export const STATUS_OPTIONS = ["", "draft", "active", "inactive", "archived"] as const;
export type StatusFilter = (typeof STATUS_OPTIONS)[number];

export function useCursorStack() {
  const [stack, setStack] = useState<Array<{ created_at: string; id: string } | null>>([null]);
  const current = stack[stack.length - 1];
  const push = (c: { created_at: string; id: string }) => setStack((s) => [...s, c]);
  const back = () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
  const reset = () => setStack([null]);
  return { current, push, back, reset, canBack: stack.length > 1 };
}

export function fmtDate(iso: string) {
  try {
    return new Date(iso).toISOString().slice(0, 10);
  } catch {
    return iso;
  }
}

export function friendlyError(err: unknown): string {
  const msg = (err as { message?: string } | null)?.message ?? "";
  if (msg.includes("not_authenticated")) return "Session expired. Please sign in again.";
  if (msg.includes("not_platform_admin") || msg.includes("insufficient_privilege"))
    return "Access denied.";
  if (msg.includes("search_too_long")) return "Search must be 100 characters or fewer.";
  if (msg.includes("invalid_status_filter")) return "Invalid status filter.";
  if (msg.includes("invalid_cursor")) return "Invalid pagination cursor.";
  return "Read failed.";
}
