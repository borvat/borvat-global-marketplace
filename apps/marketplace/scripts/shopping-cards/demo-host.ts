// Deliberately tiny, isolated, local-only demonstration host. It cannot
// navigate, authenticate, call a provider or receive a URL from a card.
import { selectionInput, type SelectionInput, type selection } from "./selection";
type Output = ReturnType<typeof selection>;
type Picked = Output["offers"][number];
interface Host {
  input: SelectionInput;
  load: (q: SelectionInput) => Output;
  share: (picked: Picked | null) => void;
  ready: (output: Output) => void;
  fail: () => void;
}

export function bytes(id: "card" | "shop") {
  const block = document.querySelector<HTMLTemplateElement>("#" + id + "-data")!;
  return Uint8Array.from(atob(block.content.textContent!), (c) => c.charCodeAt(0));
}

export function mount(container: HTMLElement, title: string, host: Host) {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.referrerPolicy = "no-referrer";
  frame.title = title;
  let state: "init" | "waiting" | "active" | "closed" = "init";
  let result: Output | null = null;
  const timer = window.setTimeout(failed, 10000);
  function close() {
    state = "closed";
    window.clearTimeout(timer);
    window.removeEventListener("message", receive);
    frame.remove();
  }
  function failed() {
    close();
    host.fail();
  }
  function send(data: object) {
    // The sandboxed recipient has a unique, opaque origin.
    frame.contentWindow?.postMessage({ jsonrpc: "2.0", ...data }, "*");
  }
  function toolResult(q: SelectionInput) {
    result = host.load(q);
    host.share(null);
    host.ready(result);
    const structuredContent = {
      ...result,
      source: "offline-example",
      shopBase: "BORVAT-Kompas.html#",
    };
    return {
      structuredContent,
      content: [{ type: "text", text: JSON.stringify(structuredContent) }],
      isError: false,
    };
  }
  function receive(event: MessageEvent) {
    if (state === "closed" || event.origin !== "null" || event.source !== frame.contentWindow)
      return;
    const m = event.data;
    if (!m || typeof m !== "object" || m.jsonrpc !== "2.0" || typeof m.method !== "string") return;
    const { id, method, params } = m;
    const hasId = Number.isSafeInteger(id) && id > 0;
    const deny = () => {
      if (hasId) send({ id, error: { code: -32602, message: "Unsupported demo request" } });
    };
    if (
      state === "init" &&
      method === "ui/initialize" &&
      hasId &&
      params?.protocolVersion === "2026-01-26"
    ) {
      state = "waiting";
      send({
        id,
        result: {
          protocolVersion: "2026-01-26",
          hostInfo: { name: "borvat-local-demo", version: "0.2.0" },
          hostCapabilities: { serverTools: {}, updateModelContext: { text: {} } },
          hostContext: { theme: "light", displayMode: "inline" },
        },
      });
      return;
    }
    if (state === "waiting" && method === "ui/notifications/initialized" && id === undefined) {
      state = "active";
      window.clearTimeout(timer);
      try {
        send({ method: "ui/notifications/tool-input", params: { arguments: host.input } });
        send({ method: "ui/notifications/tool-result", params: toolResult(host.input) });
      } catch {
        failed();
      }
      return;
    }
    if (state !== "active" || !result) return deny();
    if (
      method === "ui/notifications/size-changed" &&
      id === undefined &&
      Number.isSafeInteger(params?.height)
    ) {
      frame.style.height = Math.min(2800, Math.max(100, params.height)) + "px";
      return;
    }
    if (!hasId) return;
    if (method === "tools/call" && params?.name === "show_borvat_selection") {
      const q = selectionInput.safeParse(params.arguments);
      if (
        !q.success ||
        q.data.country !== result.country ||
        q.data.language !== result.language ||
        (q.data.maxDeliveredCents ?? null) !== result.maxDeliveredCents ||
        (q.data.arriveBy ?? null) !== result.arriveBy ||
        q.data.offerIds.length !== result.offers.length ||
        q.data.offerIds.some((offerId, i) => offerId !== result!.offers[i].offerId)
      )
        return deny();
      try {
        send({ id, result: toolResult(q.data) });
      } catch {
        failed();
      }
      return;
    }
    if (method === "ui/update-model-context") {
      const c = params?.structuredContent;
      if (
        !c ||
        Object.keys(c).length !== 3 ||
        c.country !== result.country ||
        c.language !== result.language
      )
        return deny();
      const offer = result.offers.find((o) => o.offerId === c.offerId);
      if (!offer) return deny();
      // Use our own exact catalogue row. No URLs or labels from the message.
      host.share(offer);
      send({ id, result: {} });
      return;
    }
    deny();
  }
  window.addEventListener("message", receive);
  frame.srcdoc = new TextDecoder().decode(bytes("card"));
  container.replaceChildren(frame);
  return close;
}
