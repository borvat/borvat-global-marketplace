import { useCallback, useEffect, useRef, useState } from "react";
import { commerceApi } from "../../../lib/commercial/server-adapter";
import { CONNECTED_TEST_COMMERCE } from "../../../lib/commercial/runtime-mode";

type Counts = { orders: number; questions: number };

// A count is a prompt to continue an open conversation. Reading a reply
// does not acknowledge it, notify anyone or write a record about the buyer.
export function useBuyerAnswers(active: boolean, path: string) {
  const enabled = CONNECTED_TEST_COMMERCE && active && path !== "/workbench";
  const [counts, update] = useState<Counts | null>(null);
  const version = useRef(0);
  const refresh = useCallback(async () => {
    if (!enabled) return;
    const token = ++version.current;
    try {
      const data = await commerceApi<Counts>("answers");
      if (token !== version.current) return;
      if (![data?.orders, data?.questions].every((n) => Number.isSafeInteger(n) && n >= 0))
        throw new Error();
      update((prior) =>
        prior?.orders === data.orders && prior.questions === data.questions
          ? prior
          : { orders: data.orders, questions: data.questions },
      );
    } catch {
      // A failed read is not a new message or a claim that the inbox is empty.
      if (token === version.current) update(null);
    }
  }, [enabled]);
  const clear = useCallback(() => {
    ++version.current;
  }, []);
  useEffect(() => {
    if (!enabled) {
      update(null);
      return;
    }
    const visible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    visible();
    window.addEventListener("focus", visible);
    document.addEventListener("visibilitychange", visible);
    const timer = window.setInterval(visible, 30000);
    return () => {
      clear();
      window.clearInterval(timer);
      window.removeEventListener("focus", visible);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [enabled, refresh, clear, path]);
  const current = enabled ? counts : null;
  return { counts: current, total: current ? current.orders + current.questions : 0, refresh };
}
