import { useCallback, useEffect, useState } from "react";
import { CONNECTED_TEST_COMMERCE } from "../../../lib/commercial/runtime-mode";

const scope = CONNECTED_TEST_COMMERCE ? "connected" : "isolated";
const favoritesKey = "borvat." + scope + ".saved.v1";
const recentKey = "borvat." + scope + ".recent.v1";
type Preferences = { ready: boolean; saved: string[]; recent: string[]; temporary: boolean };
const empty: Preferences = { ready: false, saved: [], recent: [], temporary: false };
function readIds(value: string | null, limit: number) {
  try {
    const data: unknown = JSON.parse(value ?? "[]");
    if (Array.isArray(data))
      return [
        ...new Set<string>(
          data.filter((id) => typeof id === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(id)),
        ),
      ].slice(0, limit);
  } catch {
    /* Invalid optional preferences do not affect checkout. */
  }
  return [];
}

const tab = new WeakMap<object, Preferences>();
/** Product IDs only. Neither personal details nor prices belong to these preferences. */
export function useShopPreferences(owner: object, productId: string | null) {
  const [prefs, setPrefs] = useState<Preferences>(empty);
  useEffect(() => {
    function read() {
      let next: Preferences;
      try {
        next = {
          ready: true,
          saved: readIds(localStorage.getItem(favoritesKey), 500),
          recent: readIds(sessionStorage.getItem(recentKey), 12),
          temporary: false,
        };
      } catch {
        next = { ...(tab.get(owner) ?? empty), ready: true, temporary: true };
      }
      if (tab.get(owner)?.temporary) next = tab.get(owner)!;
      tab.set(owner, next);
      setPrefs(next);
    }
    const sync = (e: StorageEvent) => {
      if (e.key === favoritesKey || e.key === null) read();
    };
    read();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [owner]);
  const update = useCallback(
    (key: "saved" | "recent", ids: string[]) => {
      const next = { ...(tab.get(owner) ?? empty), [key]: ids };
      try {
        if (key === "saved") localStorage.setItem(favoritesKey, JSON.stringify(ids));
        else sessionStorage.setItem(recentKey, JSON.stringify(ids));
      } catch {
        next.temporary = true;
      }
      tab.set(owner, next);
      setPrefs(next);
    },
    [owner],
  );
  useEffect(() => {
    if (!productId || !prefs.ready || prefs.recent[0] === productId) return;
    update("recent", [productId, ...prefs.recent.filter((id) => id !== productId)].slice(0, 12));
  }, [productId, prefs.ready, prefs.recent, update]);
  return {
    ...prefs,
    clearHistory: () => update("recent", []),
    toggleSaved: (id: string) => {
      const current = tab.get(owner)?.saved ?? [];
      update(
        "saved",
        current.includes(id)
          ? current.filter((saved) => saved !== id)
          : [id, ...current].slice(0, 500),
      );
    },
  };
}
