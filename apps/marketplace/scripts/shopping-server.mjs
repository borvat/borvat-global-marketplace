/** Standalone shopping MCP. No public listener, credentials, persistent
 * storage, marketplace router, outbound model calls or seller sessions. */
import {
  callTool,
  instructions,
  knownTool,
  serverInfo,
  tools,
  renderTool,
} from "./shopping-protocol";
const args = process.argv.slice(2);
if (__BORVAT_DESKTOP_BUNDLE__ && args.length) {
  console.error("The desktop demo accepts no options.");
  process.exit(2);
}
if (
  !__BORVAT_DESKTOP_BUNDLE__ &&
  (!args.every((a) => a === "--team" || a === "--http") || new Set(args).size !== args.length)
) {
  console.error("Usage: node server.mjs [--team] [--http]");
  process.exit(2);
}
const team = !__BORVAT_DESKTOP_BUNDLE__ && args.includes("--team");
const MODERN = "2026-07-28",
  LEGACY = "2025-11-25";
const versions = [MODERN, LEGACY];
const versionKey = "io.modelcontextprotocol/protocolVersion";
const capabilitiesKey = "io.modelcontextprotocol/clientCapabilities";
const meta = { "io.modelcontextprotocol/serverInfo": serverInfo };
const capabilities = { tools: {} };
const resource = {
  name: "borvat-selection",
  title: "BORVAT Kompas",
  uri: __BORVAT_CARD_URI__,
  mimeType: "text/html;profile=mcp-app",
  _meta: {
    ui: {
      prefersBorder: true,
      csp: { connectDomains: [], resourceDomains: [], frameDomains: [], baseUriDomains: [] },
    },
  },
};
const cardTools = [
  ...tools,
  { ...renderTool, _meta: { ui: { resourceUri: resource.uri, visibility: ["model", "app"] } } },
];
function supportsCards(caps) {
  const types = caps?.extensions?.["io.modelcontextprotocol/ui"]?.mimeTypes;
  return Array.isArray(types) && types.includes(resource.mimeType);
}
const withResources = { ...capabilities, resources: {} };
const cardInstructions =
  instructions +
  " For a visual shortlist, call show_borvat_selection once with the final exact offer IDs and the same constraints.";
const MAX = 32768,
  CONCURRENCY = 8;
const record = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const validId = (x) => Number.isSafeInteger(x) || (typeof x === "string" && x.length <= 120);
const decode = (buf) => JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buf));
const error = (id, code, message, status = 400, data) => ({
  status,
  body: {
    jsonrpc: "2.0",
    ...(id !== undefined && { id }),
    error: { code, message, ...(data && { data }) },
  },
});
const parseError = () => error(undefined, -32700, "Invalid JSON");
const malformed = () => error(undefined, -32600, "Invalid request");
const busy = (id) => error(id, -32603, "Too many concurrent requests", 503);
const noContent = { status: 202 };
let initialized = false;
let stdioCards = false;

/** The current revision carries version and capabilities on each request.
 * Legacy clients may still connect by initialize. HTTP stays stateless. */
async function rpc(message, signal, headers) {
  if (
    !record(message) ||
    message.jsonrpc !== "2.0" ||
    typeof message.method !== "string" ||
    Object.hasOwn(message, "error") ||
    Object.hasOwn(message, "result")
  )
    return malformed();
  const { id, method, params = {} } = message;
  if (id === undefined) return noContent;
  if (!validId(id)) return malformed();
  const bad = () => error(id, -32602, "Invalid params");
  if (!record(params) || (params._meta !== undefined && !record(params._meta))) return bad();
  const version = params._meta?.[versionKey];
  const modern =
    version !== undefined ||
    method === "server/discover" ||
    headers?.["mcp-protocol-version"] === MODERN;
  // Legacy HTTP is stateless. Never keep one client's capabilities for another.
  const cards = modern ? supportsCards(params._meta?.[capabilitiesKey]) : !headers && stdioCards;
  // Discovery varies with the client's UI support. Only the exact static
  // content-addressed resource can be shared across clients.
  const cache =
    method === "resources/read"
      ? { ttlMs: 300000, cacheScope: "public" }
      : ["server/discover", "tools/list", "resources/list", "resources/templates/list"].includes(
            method,
          )
        ? { ttlMs: 0, cacheScope: "private" }
        : {};
  const ok = (value) => ({
    status: 200,
    body: {
      jsonrpc: "2.0",
      id,
      result: modern ? { ...value, ...cache, resultType: "complete", _meta: meta } : value,
    },
  });
  const headerMismatch = () => error(id, -32020, "Header mismatch");
  if (modern) {
    if (typeof version !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(version)) return bad();
    if (
      headers &&
      (headers["mcp-protocol-version"] !== version ||
        headers["mcp-method"] !== method ||
        (method === "tools/call" || method === "resources/read"
          ? headers["mcp-name"] !== (method === "tools/call" ? params.name : params.uri)
          : headers["mcp-name"] !== undefined))
    )
      return headerMismatch();
    if (version !== MODERN)
      return error(id, -32022, "Unsupported protocol version", 400, {
        supported: versions,
        requested: version,
      });
    if (!record(params._meta?.[capabilitiesKey])) return bad();
    if (method === "server/discover")
      return ok({
        supportedVersions: versions,
        capabilities: cards ? withResources : capabilities,
        instructions: cards ? cardInstructions : instructions,
      });
  } else if (method === "initialize") {
    if (
      typeof params.protocolVersion !== "string" ||
      !record(params.clientInfo) ||
      !record(params.capabilities)
    )
      return bad();
    if (!headers) {
      initialized = true;
      stdioCards = supportsCards(params.capabilities);
    }
    return ok({
      protocolVersion: LEGACY,
      capabilities: stdioCards && !headers ? withResources : capabilities,
      serverInfo,
      instructions: stdioCards && !headers ? cardInstructions : instructions,
    });
  } else if (headers) {
    if (headers["mcp-protocol-version"] !== LEGACY) return headerMismatch();
    if (headers["mcp-method"] !== undefined && headers["mcp-method"] !== method)
      return headerMismatch();
    if (headers["mcp-name"] !== undefined && headers["mcp-name"] !== params.name)
      return headerMismatch();
  } else if (!initialized) return bad();
  switch (method) {
    case "ping":
      return ok({});
    case "tools/list":
      if (params.cursor !== undefined) return bad();
      return ok({ tools: cards ? cardTools : tools });
    case "resources/list":
    case "resources/templates/list":
    case "resources/read": {
      if (!cards) return error(id, -32601, "Method not found", modern ? 404 : 200);
      if (method !== "resources/read") {
        if (Object.keys(params).some((k) => k !== "_meta")) return bad();
        return ok(
          method === "resources/list" ? { resources: [resource] } : { resourceTemplates: [] },
        );
      }
      if (
        params.uri !== resource.uri ||
        Object.keys(params).some((k) => k !== "uri" && k !== "_meta")
      )
        return bad();
      return ok({
        contents: [
          {
            uri: resource.uri,
            mimeType: resource.mimeType,
            _meta: resource._meta,
            text: __BORVAT_CARD_HTML__,
          },
        ],
      });
    }
    case "tools/call":
      if (
        (!knownTool(params.name) && !(cards && params.name === renderTool.name)) ||
        Object.keys(params).some((k) => !["name", "arguments", "_meta"].includes(k))
      )
        return bad();
      return ok(await callTool(params.name, params.arguments ?? {}, team, signal));
    default:
      return error(id, -32601, "Method not found", modern ? 404 : 200);
  }
}

async function stdio() {
  const pending = new Map();
  const write = (response) => {
    if (response.body) process.stdout.write(JSON.stringify(response.body) + "\n");
  };
  function line(bytes) {
    let packet;
    try {
      packet = decode(bytes);
    } catch {
      return write(parseError());
    }
    if (!record(packet)) return write(malformed());
    if (
      packet.id === undefined &&
      packet.jsonrpc === "2.0" &&
      packet.method === "notifications/cancelled"
    ) {
      pending.get(packet.params?.requestId)?.controller.abort();
      return;
    }
    const id = packet.id;
    if (id !== undefined && !validId(id)) return write(malformed());
    if (pending.has(id)) return write(error(id, -32600, "Duplicate request"));
    if (pending.size >= CONCURRENCY) return id === undefined ? undefined : write(busy(id));
    const controller = new AbortController();
    const done = rpc(packet, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) write(result);
      })
      .catch(() => write(error(id, -32603, "Request failed", 500)))
      .finally(() => pending.delete(id));
    pending.set(id, { controller, done });
  }
  let rest = Buffer.alloc(0),
    skipping = false;
  for await (const chunk of process.stdin) {
    let start = 0;
    while (start < chunk.length) {
      const end = chunk.indexOf(10, start);
      const part = chunk.subarray(start, end === -1 ? chunk.length : end);
      if (!skipping) {
        if (rest.length + part.length > MAX) {
          write(malformed());
          skipping = true;
          rest = Buffer.alloc(0);
        } else rest = Buffer.concat([rest, part]);
      }
      if (end === -1) break;
      if (!skipping && rest.length) line(rest);
      rest = Buffer.alloc(0);
      skipping = false;
      start = end + 1;
    }
  }
  if (rest.length && !skipping) line(rest);
  await Promise.allSettled([...pending.values()].map((v) => v.done));
}

async function serve() {
  const { createServer } = await import("node:http");
  const host = "127.0.0.1",
    port = 4193;
  const origin = "http://" + host + ":" + port;
  let active = 0;
  const server = createServer(
    { maxHeaderSize: 8192, requestTimeout: 7000, headersTimeout: 5000 },
    async (req, res) => {
      const send = (status, body) => {
        if (res.destroyed || res.writableEnded) return;
        res.writeHead(status, {
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
          "referrer-policy": "no-referrer",
          ...(status === 405 && { allow: "POST" }),
          ...(body && { "content-type": "application/json" }),
        });
        res.end(body ? JSON.stringify(body) : undefined);
      };
      const h = req.headers;
      if (
        h.host !== host + ":" + port ||
        (h.origin !== undefined && h.origin !== origin) ||
        h.authorization !== undefined ||
        h.cookie !== undefined ||
        h["proxy-authorization"] !== undefined
      )
        return send(403);
      if (req.url !== "/mcp") return send(404);
      if (req.method !== "POST") return send(405);
      if (
        !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(h["content-type"] ?? "") ||
        h["content-encoding"]
      )
        return send(415);
      const accept = (h.accept ?? "").split(",").map((s) => s.trim().split(";")[0].toLowerCase());
      if (!accept.includes("application/json") || !accept.includes("text/event-stream"))
        return send(406);
      if (Number(h["content-length"]) > MAX) return send(413);
      if (active >= CONCURRENCY) return send(429);
      active++;
      const controller = new AbortController();
      res.on("close", () => controller.abort());
      try {
        const body = [];
        let size = 0;
        for await (const part of req) {
          size += part.length;
          if (size > MAX) return send(413);
          body.push(part);
        }
        let packet;
        try {
          packet = decode(Buffer.concat(body));
        } catch {
          return send(400, parseError().body);
        }
        const result = await rpc(packet, controller.signal, h);
        send(result.status, result.body);
      } catch {
        send(500, error(undefined, -32603, "Request failed").body);
      } finally {
        active--;
      }
    },
  );
  server.maxConnections = 16;
  server.keepAliveTimeout = 3000;
  server.on("error", () => {
    console.error("The local shopping endpoint could not start.");
    process.exitCode = 1;
  });
  server.listen(port, host, () => console.error("BORVAT shopping MCP ready on " + origin + "/mcp"));
}
if (!__BORVAT_DESKTOP_BUNDLE__ && args.includes("--http")) await serve();
else await stdio();
