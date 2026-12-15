/** Disposable native WMS, compiled Nitro and an explicit Playwright profile. No PSP. */
import { nativeMerchantChecks } from "./native-merchant.mjs";
import { nativeParcelChecks } from "./native-parcels.mjs";
import { nativeBasketChecks } from "./native-basket.mjs";
import { nativeDeliveryChecks } from "./native-delivery.mjs";
import { nativeBuyerCycle } from "./native-browser.mjs";
import { nativeReceiver } from "../../packages/commerce-server/native-receiver.mjs";
import { fileURLToPath } from "node:url";
import { demoProduct } from "../../packages/markets/demo-product.mjs";
import { createServer } from "node:http";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { spawn, execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
const input = [];
for await (const chunk of process.stdin) input.push(chunk);
const config = JSON.parse(Buffer.concat(input));
const root = fileURLToPath(new URL("../../", import.meta.url)),
  dir = mkdtempSync(join(tmpdir(), "borvat-compiled-native-"));
writeFileSync(join(dir, ".borvat-synthetic-only"), "");
const bindingFile = join(dir, "native-bindings.json");
writeFileSync(bindingFile, JSON.stringify(config.bindings), { mode: 0o600 });
const password = "local-test-" + randomUUID(),
  store = new CommerceStore({ path: join(dir, "orders.sqlite") });
store.bootstrap({
  products: ["native-product", "native-bottle"].map(demoProduct),
  sellers: [
    { id: "seller-a", company: "TEST-A", name: "Synthetic A" },
    { id: "seller-b", company: "TEST-B", name: "Synthetic B" },
  ],
  users: [
    { id: "admin", email: "admin@example.test", password, role: "admin" },
    {
      id: "a",
      email: "a@example.test",
      password,
      role: "seller",
      seller: "seller-a",
    },
    {
      id: "b",
      email: "b@example.test",
      password,
      role: "seller",
      seller: "seller-b",
    },
  ],
  offers: [
    // The second shop remains in review throughout the original journey.
    {
      id: "native-b",
      product: "native-product",
      sku: "TEST-C1",
      seller: "seller-b",
      price: 2000,
      pack: 1,
      info: { title: "Native test C1", variant: "One unit" },
    },
    {
      id: "native-b-second",
      product: "native-bottle",
      sku: "TEST-C2",
      seller: "seller-b",
      price: 2000,
      pack: 1,
      info: { title: "Native test C2", variant: "One unit" },
    },
    {
      id: "native-a",
      product: "native-product",
      sku: "TEST-C1",
      seller: "seller-a",
      price: 2000,
      pack: 1,
      info: { title: "Native test C1", variant: "One unit" },
    },
  ],
});
store.close();
const probe = createServer();
await new Promise((r) => probe.listen(0, "127.0.0.1", r));
const port = probe.address().port;
await new Promise((r) => probe.close(r));
const origin = "http://127.0.0.1:" + port;
let child;
const app = join(root, "apps/marketplace/.output/server/index.mjs");
const report = {
  sourceCommit: execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: root,
    encoding: "utf8",
  }).trim(),
  compiledEntrySHA256: createHash("sha256")
    .update(readFileSync(app))
    .digest("hex"),
  scope:
    "Compiled shop with native ERPNext documents. Synthetic data, test payment simulator, no PSP or carrier.",
  cases: [],
};
const save = () =>
  writeFileSync(config.output, JSON.stringify(report, null, 2) + "\n");
const call = async (path, body, cookie) => {
  const r = await fetch(origin + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "content-type": "application/json",
      origin,
      ...(cookie ? { cookie } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await r.text();
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    value = text;
  }
  return {
    status: r.status,
    value,
    cookie: r.headers.get("set-cookie")?.split(";")[0],
  };
};
const ok = async (...args) => {
  const r = await call(...args);
  assert.ok(r.status < 300, JSON.stringify(r.value));
  return r;
};
async function stop() {
  if (child && child.exitCode === null) {
    child.kill("SIGTERM");
    await new Promise((r) => child.once("exit", r));
  }
  child = undefined;
}
async function start() {
  child = spawn(process.execPath, [app], {
    cwd: root,
    stdio: "ignore",
    env: {
      PATH: process.env.PATH,
      HOST: "127.0.0.1",
      NITRO_HOST: "127.0.0.1",
      PORT: String(port),
      NODE_ENV: "production",
      BORVAT_TEST_DATA_DIR: dir,
      BORVAT_TEST_ORIGIN: origin,
      BORVAT_NATIVE_BINDINGS_FILE: bindingFile,
      NODE_OPTIONS:
        "--import=" +
        new URL("../foundation/no-external-network.mjs", import.meta.url).href,
    },
  });
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null)
      throw Error("Compiled server exited before readiness");
    try {
      const r = await call("/discover");
      if (r.status === 200) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw Error("Compiled server readiness timed out");
}
try {
  await start();
  const admin = (
    await ok("/api/commerce/login", { email: "admin@example.test", password })
  ).cookie;
  await ok(
    "/api/commerce/admin/sellers",
    { seller: "seller-a", state: "approved" },
    admin,
  );
  const guest = (await ok("/api/commerce/session", {})).cookie;
  const quote = (
    await ok(
      "/api/commerce/quote",
      { lines: [{ offerId: "native-a", quantity: 3 }] },
      guest,
    )
  ).value;
  assert.equal(quote.totalCents, 6000);
  const checkout = {
    firstName: "Test",
    lastName: "Buyer",
    email: "compiled@example.test",
    phone: "0612345678",
    street: "Teststraat",
    houseNumber: "12",
    addition: "",
    postalCode: "1234 AB",
    city: "Utrecht",
    country: "NL",
  };
  const body = {
    quoteId: quote.id,
    checkout,
    idempotencyKey: "compiled-checkout",
  };
  const order = (await ok("/api/commerce/orders", body, guest)).value;
  assert.equal(order.portions[0].state, "reserved");
  assert.ok(order.portions[0].references.reserve.reservation);
  assert.equal(
    (await ok("/api/commerce/orders", body, guest)).value.id,
    order.id,
  );
  const other = (await ok("/api/commerce/session", {})).cookie;
  assert.equal(
    (await call("/api/commerce/orders/" + order.id, undefined, other)).status,
    404,
  );
  const sellerB = (
    await ok("/api/commerce/login", { email: "b@example.test", password })
  ).cookie;
  assert.equal(
    (await call("/api/commerce/orders/" + order.id, undefined, sellerB)).status,
    404,
  );
  report.cases.push({
    name: "compiled-server-guest-checkout-native-reservation-and-privacy",
    status: "PASS",
    order: order.id,
    native: order.portions[0].references.reserve,
    totalCents: order.totalCents,
  });
  save();
  await stop();
  await start();
  const restored = (
    await ok("/api/commerce/orders/" + order.id, undefined, guest)
  ).value;
  assert.equal(restored.id, order.id);
  assert.equal(restored.portions[0].state, "reserved");
  report.cases.push({
    name: "compiled-server-process-restart-keeps-order-cookie-and-native-reference",
    status: "PASS",
  });
  // The retired home-and-garden slogan is no longer part of the four-market catalog.
  for (const [query, locale, placeholder] of [
    ["", "nl-NL", "Waar ben je naar op zoek?"],
    ["?country=DE", "de-DE", "Wonach suchst du?"],
    ["?country=BE", "nl-BE", "Waar ben je naar op zoek?"],
    ["?country=BE&lang=fr", "fr-BE", "Que recherchez-vous ?"],
    ["?country=FR", "fr-FR", "Que recherchez-vous ?"],
    ["?lang=ar", "ar-NL", "عمّ تبحث؟"],
  ]) {
    const html = (await ok("/discover" + query)).value;
    assert.ok(html.includes('lang="' + locale + '"'), locale + " SSR language");
    assert.ok(
      html.includes('dir="' + (locale.startsWith("ar") ? "rtl" : "ltr") + '"'),
      locale + " SSR direction",
    );
    assert.ok(
      html.includes('placeholder="' + placeholder + '"'),
      locale + " SSR search",
    );
  }
  assert.equal(
    (await call("/api/email/send", { to: "nobody@example.test" }, admin))
      .status,
    405,
  );
  assert.equal((await call("/account")).status, 404);
  report.cases.push({
    name: "compiled-six-locales-SSR-and-operational-route-denial",
    status: "PASS",
  });
  save();
  report.browser = {
    status: "BLOCKED",
    scope:
      "Explicit local Chromium with guest, seller and administrator. Native warehouse and accounting, simulated payment.",
  };
  if (config.browser?.playwright && config.browser?.executable) {
    const receiver = nativeReceiver(config.bindings["TEST-A"]);
    report.browser.status = "RUNNING";
    await nativeBuyerCycle({
      settings: config.browser,
      origin,
      out: dirname(config.output),
      password,
      restart: async () => {
        await stop();
        await start();
      },
      getOrder: async (id) =>
        (await ok("/api/commerce/orders/" + id, undefined, admin)).value,
      inspect: receiver.inspect,
      evidence: report.browser,
    });
  } else {
    throw Error(
      "Explicit local browser settings are required for rendered native acceptance",
    );
  }
  save();
  await nativeDeliveryChecks({
    ok,
    admin,
    seller: (
      await ok("/api/commerce/login", { email: "a@example.test", password })
    ).cookie,
    checkout,
    receiver: nativeReceiver(config.bindings["TEST-A"]),
    cases: report.cases,
    save,
  });
  await nativeBasketChecks({
    ok,
    call,
    admin,
    seller: sellerB,
    checkout,
    receiver: nativeReceiver(config.bindings["TEST-B"]),
    cases: report.cases,
    save,
    otherShop: (
      await ok("/api/commerce/login", { email: "a@example.test", password })
    ).cookie,
    restart: async () => {
      await stop();
      await start();
    },
  });
  await nativeParcelChecks({
    ok,
    call,
    admin,
    seller: sellerB,
    checkout,
    receiver: nativeReceiver(config.bindings["TEST-B"]),
    cases: report.cases,
    save,
    restart: async () => {
      await stop();
      await start();
    },
  });
  await nativeMerchantChecks({
    receivers: Object.fromEntries(
      ["TEST-A", "TEST-B"].map((company) => [
        company,
        nativeReceiver(config.bindings[company]),
      ]),
    ),
    report,
    save,
  });
  report.status = "PASS";
  save();
  console.log(JSON.stringify({ status: "PASS", cases: report.cases.length }));
} catch (error) {
  if (report.browser?.status === "RUNNING") report.browser.status = "FAIL";
  report.status = report.browser?.status === "BLOCKED" ? "BLOCKED" : "FAIL";
  report.cases.push({
    name: "compiled-server-acceptance",
    status: report.status,
    error:
      report.browser?.status === "PASS"
        ? "Native fulfilment check failed"
        : report.browser
          ? "Native browser halted during " + (report.browser.stage ?? "launch")
          : error.message,
  });
  save();
  console.log(
    JSON.stringify({
      status: report.status,
      stage: report.browser?.stage ?? "compiled HTTP",
    }),
  );
  process.exitCode = 1;
} finally {
  await stop();
  rmSync(dir, { recursive: true, force: true });
}
