/** Private, synthetic-only HTTPS acceptance. The ordinary/demo startup is not changed. */
import "../foundation/no-external-network.mjs";
import { createHash, timingSafeEqual } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
} from "node:fs";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { validateVolume } from "../../packages/commerce-server/deployment-config.mjs";
import { createPrivateSyntheticHandler } from "../../packages/commerce-server/http.mjs";
import { setupLab } from "./lab/setup.mjs";

const origin = "https://borvat-marketplace-sku-preview.onrender.com";
const root = "/var/data/borvat";
const dir = root + "/private-acceptance-v1";
const { BORVAT_PREVIEW_GATE: gate, BORVAT_PREVIEW_FIXTURE: fixtureKey } =
  process.env;
const hex = /^[a-f0-9]{64}$/;
if (
  process.env.RENDER !== "true" ||
  process.env.RENDER_EXTERNAL_URL !== origin ||
  process.env.BORVAT_PREVIEW_MODE !== "private-synthetic-v1" ||
  !hex.test(gate ?? "") ||
  !hex.test(fixtureKey ?? "") ||
  gate === fixtureKey ||
  !/^24\./.test(process.versions.node)
)
  throw Error(
    "This private preview requires its dedicated Render HTTPS service and separate synthetic keys",
  );
validateVolume({
  dataDir: dir,
  volumeRoot: root,
  mountInfo: readFileSync("/proc/self/mountinfo", "utf8"),
});
if (realpathSync(root) !== root)
  throw Error("Expected the dedicated synthetic mount");
if (!existsSync(dir)) mkdirSync(dir, { mode: 0o700 });
if (!lstatSync(dir).isDirectory() || realpathSync(dir) !== dir)
  throw Error("Expected a private synthetic subdirectory");
const port = Number(process.env.PORT);
if (!Number.isInteger(port) || port < 1024 || port > 65535 || port === 4176)
  throw Error("Explicit Render listener port required");
const catalog = JSON.parse(
  readFileSync(
    new URL("../../apps/marketplace/dist/hosted-catalog.json", import.meta.url),
    "utf8",
  ),
);
const lab = setupLab(catalog, { persistent: { dir, fixtureKey } });
const api = createPrivateSyntheticHandler({
  store: lab.store,
  provider: lab.provider,
  origin,
  gate,
});
const env = Object.fromEntries(
  ["PATH", "HOME", "TMPDIR", "TEMP", "SYSTEMROOT"]
    .filter((k) => process.env[k])
    .map((k) => [k, process.env[k]]),
);
const child = spawn(
  process.execPath,
  [
    "--import",
    fileURLToPath(
      new URL("../foundation/no-external-network.mjs", import.meta.url),
    ),
    "apps/marketplace/.output/server/index.mjs",
  ],
  {
    cwd: fileURLToPath(new URL("../../", import.meta.url)),
    env: { ...env, NITRO_HOST: "127.0.0.1", NITRO_PORT: "4176" },
    stdio: ["ignore", "inherit", "inherit"],
  },
);
const exited = once(child, "exit");
const internal = "http://127.0.0.1:4176";
const digest = (s) => createHash("sha256").update(s).digest();
const expected = digest(
  "Basic " + Buffer.from("preview:" + gate).toString("base64"),
);
const baseHeaders = {
  "cache-control": "no-store",
  "x-robots-tag": "noindex, nofollow",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};
const server = createServer(async (req, res) => {
  const end = (status, headers = {}, body) => {
    res.writeHead(status, { ...headers, ...baseHeaders });
    res.end(body);
  };
  try {
    if (req.method === "GET" && req.url === "/healthz") {
      end(204);
      return;
    }
    const url = new URL(req.url, origin);
    if (
      !req.url.startsWith("/") ||
      req.url.startsWith("//") ||
      url.origin !== origin
    )
      return end(400);
    if (!timingSafeEqual(expected, digest(req.headers.authorization ?? "")))
      return end(401, {
        "www-authenticate": 'Basic realm="BORVAT synthetic preview"',
      });
    if (url.pathname.startsWith("/api/commerce/")) {
      if (!["GET", "POST"].includes(req.method)) return end(405);
      const result = await api(
        new Request(url, {
          method: req.method,
          headers: req.headers,
          ...(req.method === "POST" && {
            body: Readable.toWeb(req),
            duplex: "half",
          }),
        }),
      );
      return end(
        result.status,
        Object.fromEntries(result.headers),
        Buffer.from(await result.arrayBuffer()),
      );
    }
    if (
      url.pathname.startsWith("/api/") ||
      !["GET", "HEAD"].includes(req.method)
    )
      return end(404);
    const page = await fetch(internal + url.pathname + url.search, {
      method: req.method,
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        accept: req.headers.accept ?? "*/*",
        "accept-encoding": "identity",
      },
    });
    const output = {};
    for (const header of ["content-type", "content-language"])
      if (page.headers.has(header)) output[header] = page.headers.get(header);
    return end(page.status, output, Buffer.from(await page.arrayBuffer()));
  } catch {
    if (!res.headersSent) end(503);
    else res.end();
  }
});
const stop = () => {
  if (child.exitCode === null && !child.killed) child.kill("SIGTERM");
};
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
try {
  let ready = false;
  for (let i = 0; i < 80 && child.exitCode === null; i++) {
    try {
      // The inner app must be the connected UI build with no directly configured
      // API or credentials. All commerce API calls go through the outer gate.
      const probe = await fetch(internal + "/api/commerce/catalog", {
        signal: AbortSignal.timeout(750),
      });
      if (
        probe.status === 503 &&
        (await probe.json()).error === "CONNECTED_TEST_NOT_CONFIGURED"
      ) {
        ready = true;
        break;
      }
    } catch {
      /* Local SSR is still warming. */
    }
    await delay(125);
  }
  if (!ready)
    throw Error("Build the synthetic connected UI before opening the preview");
  server.listen(port, "0.0.0.0");
  await once(server, "listening");
  console.log("Private synthetic BORVAT preview ready. No live integrations.");
  await exited;
} finally {
  if (server.listening) {
    const done = once(server, "close");
    server.close();
    server.closeAllConnections();
    await done;
  }
  stop();
  await exited;
  lab.close();
}
