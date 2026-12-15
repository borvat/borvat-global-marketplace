/** Entry point inside the exported review archive. Node 24, no package install. */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";

if (process.versions.node.split(".")[0] !== "24") {
  console.error("Please run this local review with Node.js 24.");
  process.exit(1);
}
const origin = "http://127.0.0.1:4173";
const env = Object.fromEntries(
  ["PATH", "HOME", "TMPDIR", "TEMP", "SYSTEMROOT"]
    .filter((name) => process.env[name])
    .map((name) => [name, process.env[name]]),
);
const server = spawn(
  process.execPath,
  [
    "--import",
    new URL("no-external-network.mjs", import.meta.url).href,
    "server/index.mjs",
  ],
  {
    cwd: fileURLToPath(new URL(".", import.meta.url)),
    env: { ...env, NITRO_HOST: "127.0.0.1", NITRO_PORT: "4173" },
    stdio: ["ignore", "pipe", "inherit"],
  },
);
const exited = once(server, "exit");
let started = false;
server.stdout.on("data", (data) => {
  if (data.toString().includes(origin)) started = true;
});
const stop = () => {
  if (server.exitCode === null && !server.killed) server.kill("SIGTERM");
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
try {
  for (let i = 0; i < 100 && !started && server.exitCode === null; i++)
    await delay(100);
  if (!started)
    throw new Error(
      "Cannot start the BORVAT review. Check that local port 4173 is available.",
    );
  const home = await fetch(origin + "/", {
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  assert.equal(home.status, 200);
  const html = await home.text();
  assert.match(html, /lang="nl-NL"/);
  assert.match(html, /gift-campaign/);
  assert.match(html, /data-testid="discovery-product"/);
  const post = await fetch(origin + "/discover", {
    method: "POST",
    redirect: "error",
  });
  assert.equal(post.status, 405);
  const api = await fetch(origin + "/api/commerce/catalog", {
    redirect: "error",
  });
  assert.equal(api.status, 404);
  if (process.argv.includes("--verify")) {
    console.log("BORVAT isolated review package passed.");
  } else {
    console.log("BORVAT · Alleen testgegevens · No real payment or delivery");
    console.log("Open " + origin + "/");
    console.log("Stop with Ctrl+C");
    const [code, signal] = await exited;
    if (code !== 0 && !server.killed)
      throw Error("Server stopped " + (signal || code));
  }
} finally {
  stop();
  await exited;
}
