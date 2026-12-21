import { useEffect, useState } from "react";
// Re-evaluate periods and expiries while open, including after a suspended
// tab returns to the foreground. This clock never assigns or renews a plan.
export function useReportTime(boundaries: Array<string | null>) {
  const [, render] = useState(0);
  const now = Date.now();
  let next = now + 60_000;
  for (const entry of boundaries)
    if (entry) {
      const t = Date.parse(entry);
      if (t > now && t < next) next = t;
    }
  useEffect(() => {
    const update = () => render((r) => r + 1);
    const id = window.setTimeout(update, Math.max(1, next - Date.now() + 1));
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener("visibilitychange", update);
    };
  }, [next]);
  return now;
}
