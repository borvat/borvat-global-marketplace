import { watchShipping } from "./watch-shipping";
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
    function close(reason: DispatchError) {
      setTask(null);
      show({ state: "closed", reason });
    }
    return watchShipping(
      async (signal) => {
        if (!localDispatch()) throw Error("dispatch_unavailable");
        return readDispatch(supabase, { actor, company }, task.selection, signal);
      },
      dispatchRemaining,
      (view) => show({ state: "ready", view }),
      close,
      (error) => close(dispatchError(error)),
    );
  }, [actor, company, task]);
  return { status, read };
}
