import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { localDispatch } from "@/lib/shipping/dispatch-profile";
import {
  readDispatch,
  dispatchError,
  dispatchRemaining,
  type Dispatch,
  type DispatchError,
  type DispatchSelection,
} from "@/lib/shipping/dispatch";

type Action = { selection?: DispatchSelection };
type Status =
  | { state: "reading" }
  | { state: "closed"; reason: DispatchError }
  | { state: "ready"; view: Dispatch };
// No query cache, URL state, history, storage or optimistic updates. The
// previous validated projection exists only for the next scoped check.
export function useDispatch(actor: string, company: string) {
  const [task, setTask] = useState<Action | null>({});
  const [status, show] = useState<Status>({ state: "reading" });
  function read(selection?: DispatchSelection) {
    show({ state: "reading" });
    setTask({ selection });
  }
  useEffect(() => {
    if (!task) return;
    const controller = new AbortController();
    let alive = true,
      timer: number | undefined,
      view: Dispatch | undefined;
    function close(reason: DispatchError) {
      if (!alive) return;
      alive = false;
      window.clearTimeout(timer);
      controller.abort();
      setTask(null);
      show({ state: "closed", reason });
    }
    function hide() {
      close("expired");
    }
    function unavailable() {
      close("unavailable");
    }
    function update() {
      if (!alive) return;
      if (document.visibilityState === "hidden") {
        hide();
        return;
      }
      if (!view) return;
      window.clearTimeout(timer);
      const left = dispatchRemaining(view);
      if (!(left > 0)) {
        hide();
        return;
      }
      timer = window.setTimeout(update, Math.ceil(left));
    }
    async function load() {
      if (!localDispatch() || !window.navigator.onLine) {
        unavailable();
        return;
      }
      if (document.visibilityState === "hidden") {
        hide();
        return;
      }
      timer = window.setTimeout(unavailable, 12000);
      try {
        const result = await readDispatch(
          supabase,
          { actor, company },
          task?.selection,
          controller.signal,
        );
        if (!alive) return;
        view = result;
        update();
        if (alive) show({ state: "ready", view });
      } catch (error) {
        close(dispatchError(error));
      }
    }
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("focus", update);
    window.addEventListener("offline", unavailable);
    void load();
    return () => {
      alive = false;
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("focus", update);
      window.removeEventListener("offline", unavailable);
    };
  }, [actor, company, task]);
  return { status, read };
}
