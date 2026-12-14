import { useSyncExternalStore } from "react";
import { CONNECTED_TEST_COMMERCE } from "../../../lib/commercial/runtime-mode";
import {
  readLists,
  saveList,
  serializeLists,
  type ShoppingList,
} from "../../../lib/commercial/shopping-lists";

type State = {
  status: "loading" | "ready" | "unavailable" | "invalid";
  lists: ShoppingList[];
  raw: string | null;
};
const empty: State = { status: "loading", lists: [], raw: null };
const unavailable: State = { status: "unavailable", lists: [], raw: null };
const key = "borvat." + (CONNECTED_TEST_COMMERCE ? "connected" : "isolated") + ".lists.v1";
const stale = "Je lijstjes zijn gewijzigd. Controleer de nieuwe versie.";
const blocked = "Je lijstjes konden niet worden opgeslagen. Controleer je browseropslag.";
const updates = new Set<() => void>();
const refresh = () => updates.forEach((listener) => listener());
const boot = () => empty;
const skip = () => () => {};
let last = empty;
function read(): State {
  try {
    const raw = localStorage.getItem(key);
    if (last.status !== "loading" && raw === last.raw) return last;
    const lists = readLists(raw);
    last = lists ? { status: "ready", lists, raw } : { status: "invalid", lists: [], raw };
    return last;
  } catch {
    return unavailable;
  }
}
function subscribe(fn: () => void) {
  updates.add(fn);
  const other = (e: StorageEvent) => {
    if (e.key === null || e.key === key) fn();
  };
  window.addEventListener("storage", other);
  return () => {
    updates.delete(fn);
    window.removeEventListener("storage", other);
  };
}
function transact(action: () => void) {
  // Serialize list changes within this origin on browsers supporting Web Locks.
  // Otherwise retain the same revision check immediately before a single write.
  return navigator.locks?.request
    ? navigator.locks.request(key, action)
    : Promise.resolve().then(action);
}
function write(lists: ShoppingList[]) {
  const raw = serializeLists(lists);
  try {
    if (raw === null) localStorage.removeItem(key);
    else localStorage.setItem(key, raw);
    if (read().raw !== raw) throw Error();
  } catch {
    throw Error(blocked);
  }
}
export function useShoppingLists(enabled: boolean) {
  const version = useSyncExternalStore(enabled ? subscribe : skip, enabled ? read : boot, boot);
  const { status, lists } = version;
  async function apply(action: () => void, previous?: ShoppingList, clear = false) {
    try {
      await transact(() => {
        if (!enabled || (status !== "ready" && !(clear && status === "invalid")))
          throw Error(blocked);
        const live = read();
        if (live !== version) throw Error(stale);
        if (previous && previous !== live.lists.find((l) => l.id === previous.id))
          throw Error(stale);
        action();
      });
    } finally {
      refresh();
    }
  }
  return {
    status,
    lists,
    clear: () => apply(() => write([]), undefined, true),
    remove: (value: ShoppingList) =>
      apply(() => write(lists.filter((l) => l.id !== value.id)), value),
    save: (next: ShoppingList, previous?: ShoppingList) =>
      apply(() => {
        if (
          previous
            ? previous.id !== next.id || previous.country !== next.country
            : lists.some((l) => l.id === next.id)
        )
          throw Error(stale);
        write(saveList(lists, next));
      }, previous),
    withCurrent: (value: ShoppingList, action: () => void) => apply(action, value),
  };
}
