/** A single tab of the synthetic buyer or operator app. The cookie stays HttpOnly.
 * The label is an extra precondition, never an identity. No browser storage.
 * A retired tab stays closed until a full navigation discards all drafts.
 */
export const workspaceField = "x-borvat-test-workspace";

export function createWorkspaceView() {
  let label: string | null = null;
  let closed = false;
  let generation = 0;
  let channel: BroadcastChannel | undefined;
  const listeners = new Set<() => void>();
  const retire = () => {
    closed = true;
    label = null;
    generation++;
    listeners.forEach((f) => f());
    return false;
  };

  function request() {
    const started = generation;
    const headers: Record<string, string> = label ? { [workspaceField]: label } : {};
    return {
      headers,
      closed,
      accept(path: string, result: Response, error?: string) {
        if (closed || started !== generation) return false;
        if (error === "STALE_TEST_WORKSPACE") return retire();
        if (!result.ok || !["session", "login", "logout"].includes(path)) return true;
        const next = result.headers.get(workspaceField);
        if (path === "session" && label && label !== next) return retire();
        if (next !== null && !/^[a-f0-9]{64}$/.test(next)) return retire();
        if (path === "login" || path === "logout") {
          generation++;
          if (label || next) channel?.postMessage("refresh");
        }
        label = next;
        return true;
      },
    };
  }

  return {
    request,
    isClosed: () => closed,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    observe(check: () => Promise<unknown>) {
      let checking = false;
      let again = false;
      const refresh = async () => {
        if (!label || closed) return;
        if (checking) {
          again = true;
          return;
        }
        checking = true;
        try {
          await check();
        } catch {
          // A lost connection proves no account change. Every later API
          // operation still carries the original server precondition.
        } finally {
          checking = false;
          if (again) {
            again = false;
            void refresh();
          }
        }
      };
      const visible = () => {
        if (document.visibilityState === "visible") void refresh();
      };
      try {
        channel = new BroadcastChannel("borvat-test-workspace-v1");
        channel.onmessage = ({ data }) => {
          if (data === "refresh") void refresh();
        };
      } catch {
        // Some private browsers disallow BroadcastChannel.
      }
      window.addEventListener("focus", visible);
      window.addEventListener("pageshow", visible);
      document.addEventListener("visibilitychange", visible);
      return () => {
        channel?.close();
        channel = undefined;
        window.removeEventListener("focus", visible);
        window.removeEventListener("pageshow", visible);
        document.removeEventListener("visibilitychange", visible);
      };
    },
  };
}

// Never keep any server-side, cross-request operator state.
export const workspaceView = typeof window === "undefined" ? null : createWorkspaceView();
