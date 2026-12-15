import { useSyncExternalStore } from "react";
import type { CommercialDemoAdapter } from "../../../lib/commercial/demo-adapter";
import type { StudioDraft } from "../../../lib/commercial/studio";

type All = ReadonlyMap<string, StudioDraft>;
const none: All = new Map();
const initial = () => none;
// Tab-only memory. Redrawing, changing language or visiting a product must
// not change the intention. Never copy the choices to URLs or Web Storage.
function createStore() {
  let data = none;
  const listeners = new Set<() => void>();
  function publish(next: All) {
    data = next;
    for (const notify of listeners) notify();
  }
  return {
    get: () => data,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    set(key: string, draft: StudioDraft) {
      const next = new Map(data);
      if (Object.keys(draft).length) next.set(key, draft);
      else next.delete(key);
      publish(next);
    },
    clear: () => publish(none),
  };
}
const drafts = new WeakMap<CommercialDemoAdapter, ReturnType<typeof createStore>>();
export function useStudioDrafts(adapter: CommercialDemoAdapter) {
  let store = drafts.get(adapter);
  if (!store) {
    store = createStore();
    drafts.set(adapter, store);
  }
  const selections = useSyncExternalStore(store.subscribe, store.get, initial);
  return { selections, set: store.set, clear: store.clear };
}
