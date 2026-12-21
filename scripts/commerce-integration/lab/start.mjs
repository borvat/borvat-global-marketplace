/** Launch the extracted lab only. Loopback storefront and a local test order service. */
import "../../foundation/no-external-network.mjs";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { createCommerceHandler } from "../../../packages/commerce-server/http.mjs";
import { dayReview, prepareDay } from "./day-review.mjs";
import { shortfallReview, seedShortfall } from "./shortfall.mjs";
import { yearReview } from "./year-check.mjs";
import { seedExpired } from "./expired.mjs";
import { prepareRecovery } from "./interrupted.mjs";
import { prepareMerchants } from "./merchants.mjs";
import { setupLab } from "./setup.mjs";

if (process.versions.node.split(".")[0] !== "24")
  throw Error("Run the BORVAT lab with Node.js 24.");
if (process.platform === "win32")
  throw Error(
    "This private test database requires Linux, macOS or WSL2. Use BORVAT-Local-Shop.zip for Windows.",
  );
const root = new URL("../../../", import.meta.url);
const merchantCheck = process.argv.includes("--merchants");
const receiptReview = process.argv.includes("--receipt-review");
if (receiptReview && !merchantCheck)
  throw Error(
    "Run start-merchants.mjs --receipt-review to review a test correction.",
  );
const returnTest = process.argv.includes("--return-carrier");
const returnDelay = process.argv.includes("--return-delay");
if (
  (returnTest || returnDelay) &&
  (!merchantCheck || receiptReview || (returnTest && returnDelay))
)
  throw Error("Choose one merchant hand-in exercise.");
const returnExample = returnDelay ? "delayed" : returnTest ? "timely" : null;
const statementCheck = process.argv.includes("--statement-pages");
if (statementCheck && (!merchantCheck || receiptReview || returnExample))
  throw Error(
    "Run start-merchants.mjs --statement-pages as a separate exercise.",
  );
const annualCheck = process.argv.includes("--year-check");
const expiredCheck = process.argv.includes("--late-capture");
const shortfallCheck = process.argv.includes("--shortfall");
const dayCheck = process.argv.includes("--day-check");
const catalogCheck = process.argv.includes("--catalog");
if (
  [
    annualCheck,
    merchantCheck,
    expiredCheck,
    shortfallCheck,
    dayCheck,
    catalogCheck,
    process.argv.includes("--recovery"),
  ].filter(Boolean).length > 1
)
  throw Error("Choose one lab exercise.");
const lab = setupLab(
  JSON.parse(readFileSync(new URL("catalog.json", root), "utf8")),
  {
    inviteThird: true,
    merchantCheck,
    statementCheck,
    dayCheck,
    catalogCheck,
    shortfallCheck,
  },
);
const host = "127.0.0.1";
const origin = "http://" + host + ":4175";
const ssr = "http://" + host + ":4176";
const handler = createCommerceHandler({
  store: lab.store,
  origin,
  collections: true,
  testOverdue: expiredCheck,
  ...(annualCheck && { testYear: yearReview(lab.store) }),
  ...(merchantCheck && {
    testMerchants: await prepareMerchants(lab, {
      receiptReview,
      returnExample,
      statementCheck,
    }),
  }),
  ...((catalogCheck || merchantCheck) && { testCatalog: lab.catalogReview }),
  ...(shortfallCheck && { testShortfall: shortfallReview(lab) }),
  ...(dayCheck && { testDay: dayReview(lab) }),
  payments: { provider: lab.provider, enableTestCapture: true },
});
const env = Object.fromEntries(
  ["PATH", "HOME", "TMPDIR", "TEMP", "SYSTEMROOT"]
    .filter((k) => process.env[k])
    .map((k) => [k, process.env[k]]),
);
const server = spawn(
  process.execPath,
  [
    "--import",
    new URL("scripts/foundation/no-external-network.mjs", root).href,
    "server/index.mjs",
  ],
  {
    cwd: fileURLToPath(root),
    env: {
      ...env,
      NITRO_HOST: host,
      NITRO_PORT: "4176",
      BORVAT_DOCUMENT_SOURCE: "team-lab",
    },
    stdio: ["ignore", "pipe", "inherit"],
  },
);
const exited = once(server, "exit");
let ready = false;
server.stdout.on("data", (b) => {
  if (b.toString().includes(ssr)) ready = true;
});
const local = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, origin);
    if (
      req.headers.host !== new URL(origin).host ||
      url.origin !== origin ||
      !req.url.startsWith("/") ||
      req.url.startsWith("//")
    ) {
      res.writeHead(400);
      res.end();
      return;
    }
    if (url.pathname.startsWith("/api/commerce/")) {
      const request = new Request(url, {
        method: req.method,
        headers: req.headers,
        ...(req.method === "POST"
          ? { body: Readable.toWeb(req), duplex: "half" }
          : {}),
      });
      const result = await handler(request);
      res.writeHead(result.status, Object.fromEntries(result.headers));
      res.end(Buffer.from(await result.arrayBuffer()));
      return;
    }
    if (
      !["GET", "HEAD"].includes(req.method) ||
      url.pathname.startsWith("/api/")
    ) {
      res.writeHead(405);
      res.end();
      return;
    }
    const reply = await fetch(ssr + url.pathname + url.search, {
      method: req.method,
      redirect: "error",
      headers: {
        "accept-encoding": "identity",
        accept: req.headers.accept ?? "*/*",
      },
    });
    const headers = { "cache-control": "no-store" };
    for (const k of [
      "content-type",
      "x-robots-tag",
      "x-content-type-options",
      "content-language",
    ])
      if (reply.headers.has(k)) headers[k] = reply.headers.get(k);
    res.writeHead(reply.status, headers);
    res.end(Buffer.from(await reply.arrayBuffer()));
  } catch {
    if (!res.headersSent) res.writeHead(503);
    res.end();
  }
});
function stop() {
  if (server.exitCode === null && !server.killed) server.kill("SIGTERM");
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
process.once("disconnect", stop);
try {
  for (let i = 0; i < 100 && !ready && server.exitCode === null; i++)
    await delay(100);
  if (!ready) throw Error("Cannot start the private storefront on port 4176.");
  const check = await fetch(ssr + "/api/commerce/catalog");
  assert.equal(check.status, 503, "Use the connected-test build for the lab");
  assert.equal((await check.json()).error, "CONNECTED_TEST_NOT_CONFIGURED");
  if (process.argv.includes("--recovery")) await prepareRecovery(lab);
  if (expiredCheck) await seedExpired(lab);
  if (dayCheck) await prepareDay(lab);
  if (shortfallCheck) await seedShortfall(lab);
  local.listen(4175, host);
  await once(local, "listening");
  const home = await fetch(origin + "/");
  assert.equal(home.status, 200);
  assert.match(await home.text(), /lang="nl-NL"/);
  const catalog = await (await fetch(origin + "/api/commerce/catalog")).json();
  assert.equal(catalog.checkoutPolicy, "separate");
  assert.equal(catalog.offers.length, merchantCheck ? 39 : 35);
  assert.equal(new Set(catalog.offers.map((o) => o.product)).size, 29);
  const mail = await fetch(origin + "/api/email", { method: "POST" });
  assert.equal(mail.status, 405);
  if (process.argv.includes("--verify")) {
    console.log(
      merchantCheck
        ? "BORVAT six-shop rehearsal ready."
        : "BORVAT lab boot passed. Two active test shops and one invited shop, 35 published offers, 29 products.",
    );
  } else {
    if (process.send) process.send({ ready: true, origin, users: lab.users });
    else {
      console.log(
        "BORVAT · Alleen testgegevens · No real payment, delivery or external connections",
      );
      if (merchantCheck)
        console.log(
          statementCheck
            ? "Verkopers · demo-a · 112 bestellingen · 16 dec EUR 50,00 · 23 dec EUR 450,00 · test"
            : "Verkopers · demo-a · 20 ontvangsten · EUR 100,00 − EUR 50,00 · test",
        );
      if (expiredCheck)
        console.log("Late testbetaling · admin → appeals · EUR 89,00");
      if (shortfallCheck)
        console.log("Testsaldo · admin → appeals → demo-a · EUR 60,00 tekort");
      if (dayCheck)
        console.log(
          "Dagcontrole 25-10-2026 · admin → appeals · EUR 128,80 · test",
        );
      console.log("Shop:", origin + "/");
      console.log(
        "Open a different browser profile per role:",
        origin + "/workbench",
      );
      console.log("Local test accounts for this run only");
      for (const user of lab.users)
        console.log(user.id, user.email, user.password);
      console.log("Ctrl+C stops the lab and clears its temporary databases.");
    }
    const [code, signal] = await exited;
    if (code !== 0 && !server.killed)
      throw Error("Test storefront stopped " + (signal || code));
  }
} finally {
  if (local.listening) {
    const done = once(local, "close");
    local.close();
    local.closeAllConnections();
    await done;
  }
  stop();
  try {
    await exited;
  } finally {
    lab.close();
  }
  if (process.connected) process.disconnect();
}
