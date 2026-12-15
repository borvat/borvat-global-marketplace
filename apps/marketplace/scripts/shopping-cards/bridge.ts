// Small MCP Apps view transport. The opening handshake contains public
// capabilities only. Later requests are pinned to this parent and origin.
const revision = "2026-01-26";
export type Capabilities = {
  serverTools?: object;
  openLinks?: object;
  updateModelContext?: object;
};
type Hooks = {
  result: (value: unknown) => void;
  error: () => void;
  theme: (v: unknown) => void;
  close: () => void;
};
type Pending = { resolve: (value: unknown) => void; reject: () => void; timeout: number };
export function bridge(hooks: Hooks) {
  const target = window.parent;
  const pending = new Map<number, Pending>();
  let serial = 0,
    stopped = false,
    origin: string | undefined,
    ready = false;
  let lastHeight = 0,
    lastWidth = 0;
  const send = (payload: object) => {
    if (!stopped && target !== window)
      target.postMessage(
        { jsonrpc: "2.0", ...payload },
        origin && origin !== "null" ? origin : "*",
      );
  };
  function request(method: string, params: object): Promise<unknown> {
    if (stopped || (!ready && method !== "ui/initialize")) return Promise.reject();
    const id = ++serial;
    return new Promise((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        pending.delete(id);
        reject();
      }, 8000);
      pending.set(id, { resolve, reject, timeout });
      send({ id, method, params });
    });
  }
  function notifySize() {
    if (!ready || stopped) return;
    const height = Math.ceil(document.body.getBoundingClientRect().height);
    const width = Math.ceil(document.documentElement.clientWidth);
    if (height === lastHeight && width === lastWidth) return;
    lastHeight = height;
    lastWidth = width;
    send({ method: "ui/notifications/size-changed", params: { height, width } });
  }
  const observer = new ResizeObserver(notifySize);
  function close() {
    stopped = true;
    observer.disconnect();
    window.removeEventListener("message", receive);
    for (const p of pending.values()) {
      window.clearTimeout(p.timeout);
      p.reject();
    }
    pending.clear();
    hooks.close();
  }
  function receive(e: MessageEvent) {
    if (
      e.source !== target ||
      target === window ||
      stopped ||
      (origin !== undefined && e.origin !== origin)
    )
      return;
    const m = e.data;
    if (!m || typeof m !== "object" || m.jsonrpc !== "2.0") return;
    if (m.method === undefined && pending.has(m.id)) {
      if (origin === undefined) origin = e.origin;
      const wait = pending.get(m.id)!;
      pending.delete(m.id);
      window.clearTimeout(wait.timeout);
      if (m.error || !m.result || typeof m.result !== "object") wait.reject();
      else wait.resolve(m.result);
      return;
    }
    if (!ready || typeof m.method !== "string") return;
    if (m.id !== undefined) {
      if (m.method === "ui/resource-teardown") {
        send({ id: m.id, result: {} });
        close();
      } else if (m.method === "ping") send({ id: m.id, result: {} });
      else send({ id: m.id, error: { code: -32601, message: "Method not found" } });
      return;
    }
    if (m.method === "ui/notifications/tool-result") hooks.result(m.params);
    if (m.method === "ui/notifications/tool-cancelled") hooks.error();
    if (m.method === "ui/notifications/host-context-changed") hooks.theme(m.params?.theme);
  }
  async function start() {
    window.addEventListener("message", receive);
    const data = (await request("ui/initialize", {
      protocolVersion: revision,
      appInfo: { name: "borvat-selection", version: "0.2.0" },
      appCapabilities: { availableDisplayModes: ["inline"] },
    })) as {
      protocolVersion: string;
      hostCapabilities: Capabilities;
      hostContext?: { theme: unknown };
    };
    if (data.protocolVersion !== revision || !data.hostCapabilities)
      throw Error("MCP_APP_UNAVAILABLE");
    ready = true;
    hooks.theme(data.hostContext?.theme);
    send({ method: "ui/notifications/initialized", params: {} });
    observer.observe(document.body);
    return data.hostCapabilities;
  }
  return { start, request };
}
