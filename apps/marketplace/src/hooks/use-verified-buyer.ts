import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";

type BuyerState =
  | { phase: "ready"; id: string }
  | { phase: "signedOut" | "loading" | "unavailable"; id: null };
const pending: BuyerState = { phase: "loading", id: null };
let buyer: BuyerState = pending;
const listeners = new Set<() => void>();
let release: (() => void) | undefined;
const publish = (next: BuyerState) => {
  buyer = next;
  for (const notify of listeners) notify();
};
function watch() {
  let revision = 0;
  let timeout: number | undefined;
  // Supabase auth callbacks run under its session lock. Verify outside the
  // callback, and invalidate any previous account's requests immediately.
  function verify(expected?: string) {
    const current = ++revision;
    window.clearTimeout(timeout);
    if (!expected || expected !== buyer.id) publish(pending);
    timeout = window.setTimeout(async () => {
      try {
        const { data, error } = await supabase.auth.getUser();
        if (current !== revision) return;
        if (!error && data.user && (!expected || expected === data.user.id)) {
          publish({ phase: "ready", id: data.user.id });
        } else {
          publish({
            phase:
              !expected && (!error || error.name === "AuthSessionMissingError")
                ? "signedOut"
                : "unavailable",
            id: null,
          });
        }
      } catch {
        if (current === revision) publish({ phase: "unavailable", id: null });
      }
    }, 0);
  }
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    if (session?.user.id) verify(session.user.id);
    else {
      ++revision;
      window.clearTimeout(timeout);
      publish({ phase: "signedOut", id: null });
    }
  });
  verify();
  return () => {
    ++revision;
    window.clearTimeout(timeout);
    data.subscription.unsubscribe();
    buyer = pending;
  };
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  if (listeners.size === 1) release = watch();
  return () => {
    listeners.delete(fn);
    if (!listeners.size) {
      release?.();
      release = undefined;
    }
  };
}
export function useVerifiedBuyer() {
  return useSyncExternalStore(
    subscribe,
    () => buyer,
    () => pending,
  );
}
export const basketChange = "borvat:shopping-list-changed";
export function announceBasketChange() {
  window.dispatchEvent(new Event(basketChange));
}
