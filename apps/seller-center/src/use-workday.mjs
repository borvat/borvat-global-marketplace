import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { companyClock, who } from "./workflows.mjs";
import { lastMoment, nextRefresh, viewAt } from "./day-plan.mjs";

const anchor = (at) => ({ at, start: performance.now() });
const elapsed = (clock) =>
  clock.at + Math.max(0, Math.floor(performance.now() - clock.start));

/** A view of the existing exercise. The elapsed time belongs to this tab.
 * Opening a different company never imports its event time. Sibling shops
 * must see the same issue week even when nobody writes a new event. */
export function useWorkday(stored, shelf) {
  const anchors = useRef(new Map());
  const [clock, setClock] = useState(() =>
    anchor(companyClock(stored.shop, shelf)),
  );
  const [observation, observe] = useState(null);
  const now = useCallback(() => elapsed(clock), [clock]);
  const asOf = Math.min(
    lastMoment,
    Math.max(
      stored.at,
      observation?.clock === clock ? observation.at : clock.at,
    ),
  );
  const s = useMemo(() => viewAt(stored, asOf), [stored, asOf]);
  const boundary = nextRefresh(s);
  useEffect(() => {
    if (boundary === null) return;
    let timer;
    function refresh() {
      clearTimeout(timer);
      const at = now();
      if (at >= boundary) observe({ clock, at });
      else timer = setTimeout(refresh, boundary - at);
    }
    refresh();
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [boundary, clock, now]);

  function switchClock(shop, workspaces, reset = false) {
    anchors.current.set(stored.company, clock);
    const earlier = anchors.current.get(who(shop).company);
    const timestamp = companyClock(shop, workspaces);
    setClock(
      anchor(
        earlier && !reset ? Math.max(timestamp, elapsed(earlier)) : timestamp,
      ),
    );
  }
  return { s, now, switchClock };
}
