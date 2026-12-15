import { useState, useEffect } from "react";
import type { BuyerCountry, MarketLanguage } from "../../../../../../packages/markets/index.mjs";
import type { DeliveryWindow } from "../../../../../../packages/markets/delivery-calendar.mjs";
import type { MethodRule } from "../../../../../../packages/markets/delivery-rates.mjs";

// Use relative working days during SSR. Read the clock only after hydration.
export function useDeliveryClock(active = true) {
  const [clock, setClock] = useState<number | null>(null);
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      clearTimeout(timer);
      const now = Date.now();
      setClock(now);
      timer = setTimeout(tick, 60_000 - (now % 60_000));
    };
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [active]);
  return clock;
}

export function formattedRange(
  range: Pick<DeliveryWindow, "from" | "to">,
  language: MarketLanguage,
  country: BuyerCountry,
  withYear = false,
) {
  const fmt = new Intl.DateTimeFormat(language + "-" + country, {
    day: "numeric",
    month: "short",
    weekday: "short",
    timeZone: "UTC",
    ...(withYear || range.from.slice(0, 4) !== range.to.slice(0, 4)
      ? { year: "numeric" as const }
      : {}),
  });
  const first = new Date(range.from + "T12:00:00Z");
  const last = new Date(range.to + "T12:00:00Z");
  if (range.from === range.to) return fmt.format(first);
  return fmt.formatRange
    ? fmt.formatRange(first, last)
    : fmt.format(first) + " – " + fmt.format(last);
}

export function workingDays(rule: MethodRule, copy: (key: string) => string) {
  const range =
    rule.minDays === rule.maxDays ? String(rule.minDays) : rule.minDays + "–" + rule.maxDays;
  return range + " " + copy(rule.maxDays === 1 ? "werkdag" : "werkdagen");
}
