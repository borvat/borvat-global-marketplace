import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { sellerServer } from "../scripts/serve.mjs";

test("the local review server exposes only its exact three assets and refuses writes", async (t) => {
  const server = sellerServer(new URL("../", import.meta.url));
  server.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port;
  const get = (path, method = "GET") =>
    fetch(url + path, { method, redirect: "error" });
  for (const path of ["/", "/index.html", "/src/styles.css", "/src/app.js"]) {
    const res = await get(path);
    assert.equal(res.status, 200);
    const policy = res.headers.get("content-security-policy");
    assert.match(policy, /connect-src 'none'/);
    assert.match(policy, /script-src 'self'/);
    assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval/);
    assert.equal(res.headers.get("referrer-policy"), "no-referrer");
    assert.equal(res.headers.get("cache-control"), "no-store");
    await res.arrayBuffer();
  }
  assert.equal(await (await get("/", "HEAD")).text(), "");
  for (const p of [
    "/.env",
    "/package.json",
    "/src/workflows.mjs",
    "/src/..%2fpackage.json",
    "/src//app.js",
    "/src/%61pp.js",
    "/api/seller",
    "/BORVAT-Seller.html",
  ]) {
    const res = await get(p);
    assert.equal(res.status, 404);
  }
  assert.equal((await get("/", "POST")).status, 405);
});
