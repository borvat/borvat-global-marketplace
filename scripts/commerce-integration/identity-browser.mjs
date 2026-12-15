/** Exercise the unpacked two-origin identity pilot with the real local shop. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
const drivers = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE));
const engine = process.env.BORVAT_TEST_BROWSER ?? "chromium";
const driver = drivers[engine];
const browser = await driver.launch({
  headless: true,
  executablePath:
    engine === "chromium"
      ? process.env.CHROMIUM_PATH
      : process.env.BORVAT_TEST_EXECUTABLE,
});
const base = "http://127.0.0.1:4196/borvat-identity";
const other = "http://127.0.0.1:4197";
const folder = resolve(
  process.env.BORVAT_LOGIN_FIXTURE ?? "apps/marketplace/dist/borvat-login",
);
const child = spawn(
  process.execPath,
  [
    "--import",
    resolve("scripts/foundation/no-external-network.mjs"),
    join(folder, "start.mjs"),
  ],
  {
    cwd: folder,
    env: { PATH: process.env.PATH },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
const results = [];
const save = process.env.BORVAT_ASSISTANT_CAPTURES;
try {
  const started = await Promise.race([
    once(child.stdout, "data").then(([s]) => String(s).includes("test ready")),
    once(child, "exit").then(() => false),
  ]);
  assert.ok(started, "Identity lab did not start");
  const invalid = await fetch(base + "/action", {
    method: "POST",
    headers: { origin: "https://example.test" },
    body: new URLSearchParams({ action: "mail", csrf: "stale" }),
  });
  assert.equal(invalid.status, 400);
  const old = await fetch(base + "/callback?state=lost&code=stale", {
    redirect: "manual",
  });
  assert.equal(old.status, 400);
  assert.match(old.headers.get("cache-control"), /no-store/);
  const unknown = await fetch(
    base + "/account?country=ZZ&lang=xx&next=https%3A%2F%2Fexample.test",
    { redirect: "manual" },
  );
  assert.equal(unknown.headers.get("location"), base + "/account");
  for (const [country, lang, width] of [
    ["NL", "nl", 1366],
    ["BE", "fr", 390],
    ["DE", "de", 320],
    ["FR", "fr", 900],
    ["NL", "ar", 390],
    ["NL", "en", 800],
  ]) {
    const c = await browser.newContext({ viewport: { width, height: 920 } });
    const p = await c.newPage(),
      net = [],
      errors = [],
      bad = [],
      a11y = [];
    p.setDefaultTimeout(5000);
    const audit = engine === "chromium" && !!process.env.AXE_MODULE;
    if (audit) await p.addInitScript({ path: process.env.AXE_MODULE });
    p.on("pageerror", () => errors.push("script"));
    p.on("response", (response) => {
      if (response.status() >= 400)
        bad.push([new URL(response.url()).pathname, response.status()]);
    });
    await p.route("**/*", (route) => {
      const u = new URL(route.request().url());
      if (![new URL(base).origin, other].includes(u.origin)) {
        net.push("external");
        return route.abort();
      }
      if (u.pathname === "/token" || u.pathname === "/jwks")
        net.push("browser-token");
      return route.continue();
    });
    const check = (id) => p.getByTestId(id);
    const wait = (id) => check(id).waitFor();
    const click = async (id, next) => {
      await check(id).click();
      await wait(next);
    };
    async function screen(name) {
      await p.evaluate(() => document.fonts.ready);
      assert.equal(await p.locator("html").getAttribute("lang"), lang);
      assert.equal(
        await p.locator("html").getAttribute("dir"),
        lang === "ar" ? "rtl" : "ltr",
      );
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      assert.equal(await p.locator("input:not([type=hidden])").count(), 0);
      if (save)
        await p.screenshot({
          path: join(
            save,
            "identity-" + name + "-" + lang + "-" + width + ".jpg",
          ),
          quality: 90,
          type: "jpeg",
        });
      if (audit) {
        const issues = await p.evaluate(async () =>
          (
            await window.axe.run(document, {
              runOnly: {
                type: "tag",
                values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
              },
            })
          ).violations.map((v) => [
            v.id,
            v.nodes.slice(0, 3).map((n) => n.target),
          ]),
        );
        a11y.push(...issues);
      }
    }
    try {
      const path =
        "/product/prd_015?country=" +
        country +
        "&lang=" +
        lang +
        "&sku=sku-prd_015&offer=demo-offer-headphones-b&price=delivered";
      await p.goto(base + "/shop#" + path + "&private=never_forward");
      await click("add-to-cart-button", "product-in-cart");
      await click("account-trial", "account-assistant");
      assert.equal(p.url(), base + "/account");
      await screen("signin");
      const cookie = (await c.cookies()).find(
        (s) => s.name === "borvat_local_identity",
      );
      assert.ok(cookie?.httpOnly && cookie.sameSite === "Lax");
      assert.equal(await p.evaluate(() => document.cookie), "");
      const go = await check("account-store").getAttribute("href");
      assert.equal(go, "/borvat-identity/shop#" + path);
      await click("account-assistant", "identity-decline");
      assert.equal(new URL(p.url()).origin, other);
      assert.equal(new URL(p.url()).searchParams.get("scope"), "openid");
      assert.ok(
        !p.url().includes("never_forward") &&
          !p.url().includes("code_verifier"),
      );
      await screen("consent");
      await click("identity-decline", "account-notice");
      await wait("account-mail");
      assert.equal(await check("account-linked").count(), 0);
      await click("account-mail", "account-method");
      const second = (await c.cookies()).find(
        (s) => s.name === "borvat_local_identity",
      );
      assert.ok(second?.value !== cookie.value);
      await click("account-assistant", "identity-one");
      await click("identity-one", "account-prove-mail");
      assert.equal(await check("account-create").count(), 0);
      await click("account-prove-mail", "account-link");
      await screen("link");
      await click("account-link", "account-linked");
      await click("account-signout", "account-assistant");
      await click("account-assistant", "identity-one");
      await click("identity-one", "account-linked");
      assert.match(await check("account-method").innerText(), /ChatGPT/);
      await click("account-store", "product-in-cart");
      assert.equal(p.url(), base + "/shop#" + path);
      assert.equal(
        await check("offer-radio-demo-offer-headphones-b").isChecked(),
        true,
      );
      assert.match(await check("product-in-cart").innerText(), /1|١/);
      await click("account-trial", "account-prove-mail");
      await click("account-prove-mail", "account-unlink");
      await click("account-unlink", "account-notice");
      assert.equal(await check("account-linked").count(), 0);
      await click("account-signout", "account-google");
      await click("account-google", "account-method");
      assert.match(await check("account-method").innerText(), /Google/);
      await click("account-signout", "account-assistant");
      await click("account-assistant", "identity-one");
      await click("identity-one", "account-create");
      if (lang === "en") {
        await click("account-create", "account-method");
        await click("account-signout", "account-assistant");
        await click("account-assistant", "identity-one");
        await click("identity-one", "account-method");
      } else await click("account-cancel", "account-mail");
      assert.deepEqual(errors, []);
      assert.deepEqual(net, []);
      assert.deepEqual(bad, []);
      results.push({
        country,
        language: lang,
        width,
        exactOffer: true,
        cart: true,
        noCredentials: true,
        noExternalRequests: true,
        issues: audit ? a11y : null,
      });
    } catch (error) {
      console.error(
        JSON.stringify({
          country,
          lang,
          width,
          errors,
          bad,
          net,
          location: new URL(p.url()).pathname,
          labels: await p.locator("button,a").evaluateAll((nodes) =>
            nodes
              .map((n) => n.dataset.testid)
              .filter(Boolean)
              .slice(0, 10),
          ),
        }),
      );
      throw error;
    } finally {
      await c.close();
    }
  }
  assert.equal(
    results.flatMap((r) => r.issues ?? []).length,
    0,
    "Accessibility findings",
  );
} finally {
  await browser.close();
  if (child.exitCode === null && child.signalCode === null) {
    const exited = once(child, "exit");
    child.kill();
    await exited;
  }
  console.log(JSON.stringify({ engine, results }));
}
