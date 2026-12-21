// A shipment read lives only while its originating surface is visible.
// Closing a tab, changing stores or losing connectivity invalidates it even
// if the SDK still completes a request after cancellation.
export function watchShipping<T>(
  read: (signal: AbortSignal) => Promise<T>,
  remaining: (view: T) => number,
  show: (view: T) => void,
  stop: (reason: "expired" | "unavailable") => void,
  failed: (error: unknown) => void,
) {
  const controller = new AbortController();
  let alive = true,
    timer: number | undefined,
    view: T | undefined;
  function discard() {
    alive = false;
    window.clearTimeout(timer);
    controller.abort();
  }
  function close(reason: "expired" | "unavailable") {
    if (!alive) return;
    discard();
    stop(reason);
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
    if (view === undefined) return;
    window.clearTimeout(timer);
    const left = remaining(view);
    if (!(left > 0)) {
      hide();
      return;
    }
    timer = window.setTimeout(update, Math.ceil(left));
  }
  async function load() {
    if (!window.navigator.onLine) {
      unavailable();
      return;
    }
    if (document.visibilityState === "hidden") {
      hide();
      return;
    }
    timer = window.setTimeout(unavailable, 12000);
    try {
      const result = await read(controller.signal);
      if (!alive) return;
      view = result;
      update();
      if (alive) show(result);
    } catch (error) {
      if (!alive) return;
      discard();
      failed(error);
    }
  }
  window.addEventListener("pagehide", hide);
  document.addEventListener("visibilitychange", update);
  window.addEventListener("focus", update);
  window.addEventListener("offline", unavailable);
  void load();
  return () => {
    discard();
    window.removeEventListener("pagehide", hide);
    document.removeEventListener("visibilitychange", update);
    window.removeEventListener("focus", update);
    window.removeEventListener("offline", unavailable);
  };
}
