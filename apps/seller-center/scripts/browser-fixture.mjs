/** Headless local checks. The browser may load only the packaged HTML bytes.
 * No tracker, agent account, app credential or remote test service. */
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { pages } from "../src/app.js";
import { once } from "node:events";
import { sellerServer } from "./serve.mjs";
const env = process.env;
const engine = env.BORVAT_TEST_BROWSER || "chromium";
assert.ok(["chromium", "firefox", "webkit"].includes(engine));
assert.ok(env.BROWSER_EVIDENCE_DIR && env.AXE_MODULE && env.PLAYWRIGHT_MODULE);
const pw = await import(pathToFileURL(resolve(env.PLAYWRIGHT_MODULE)));
const out = resolve(env.BROWSER_EVIDENCE_DIR);
await mkdir(out, { recursive: true });
const errors = [],
  checks = [],
  accessibility = [],
  outbound = [],
  screens = [],
  inputs = {},
  actions = [];
const browser = await pw[engine].launch({
  headless: true,
  executablePath:
    engine === "chromium" ? env.CHROMIUM_PATH : env.BORVAT_TEST_EXECUTABLE,
});
let page, scenario, started, local;
export const artifact = (name) => join(out, name);
export const record = (name) => {
  const elapsedMs = Math.round(performance.now() - started);
  actions.push({ scenario, name, elapsedMs });
  checks.push(scenario + " / " + name);
  console.log("PASS", scenario, name);
  started = performance.now();
};
export async function begin(
  language,
  width,
  {
    ephemeral = false,
    localFile = false,
    split = false,
    testClock = false,
  } = {},
) {
  if (page) await page.close();
  scenario =
    language +
    "-" +
    width +
    (ephemeral ? "-ephemeral" : "") +
    (localFile ? "-file" : "") +
    (split ? "-local" : "");
  const allowed = new Set();
  if (split) {
    assert.ok(!localFile);
    if (!local) {
      local = sellerServer().listen(0, "127.0.0.1");
      await once(local, "listening");
    }
    for (const file of ["index.html", "src/styles.css", "src/app.js"]) {
      const body = await readFile(new URL("../dist/" + file, import.meta.url));
      inputs[scenario + "/" + file] = createHash("sha256")
        .update(body)
        .digest("hex");
      allowed.add(
        "http://127.0.0.1:" +
          local.address().port +
          "/" +
          (file === "index.html" ? "" : file),
      );
    }
  }
  const url = split
    ? "http://127.0.0.1:" + local.address().port + "/"
    : "http://127.0.0.1:4122/seller.html" +
      (language === "ar" || language === "nl" ? "" : "?lang=" + language);
  const target = new URL(
    "../dist/BORVAT-Seller" + (language === "ar" ? "-AR" : "") + ".html",
    import.meta.url,
  );
  const bytes = split ? null : await readFile(target);
  if (bytes)
    inputs[scenario] = createHash("sha256").update(bytes).digest("hex");
  page = await browser.newPage({
    viewport: { width, height: width < 600 ? 870 : 995 },
    timezoneId: "America/Los_Angeles",
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(7500);
  page.on("pageerror", (error) => errors.push(String(error).slice(0, 200)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text().slice(0, 200));
  });
  await page.route("**/*", (route) => {
    if (
      split &&
      allowed.has(route.request().url()) &&
      route.request().method() === "GET"
    )
      return route.continue();
    if (!split && !localFile && route.request().url() === url)
      return route.fulfill({ contentType: "text/html", body: bytes });
    if (localFile && route.request().url() === target.href)
      return route.continue();
    outbound.push(new URL(route.request().url()).protocol);
    return route.abort();
  });
  await page.addInitScript({ path: resolve(env.AXE_MODULE) });
  if (testClock) {
    await page.clock.install({ time: new Date("2026-12-20T12:44:50Z") });
    await page.clock.pauseAt(new Date("2026-12-20T12:45:00Z"));
  }
  if (ephemeral)
    await page.addInitScript(() =>
      Object.defineProperty(window, "sessionStorage", {
        get() {
          throw Error("TEST_STORAGE_UNAVAILABLE");
        },
      }),
    );
  await page.goto(localFile ? target.href : url);
  await page.locator("main h1").waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator("html").getAttribute("lang"), language);
  assert.equal(
    await page.locator("html").getAttribute("dir"),
    language === "ar" ? "rtl" : "ltr",
  );
  started = performance.now();
  return page;
}
export async function go(section) {
  assert.ok(pages.includes(section));
  if (await tid("menu").isVisible()) await tid("menu").click();
  await page.locator(`.side-nav [data-nav="${section}"]:visible`).click();
  await page
    .locator(`.side-nav [data-nav="${section}"][aria-current="page"]`)
    .first()
    .waitFor({ state: "attached" });
}
export const tid = (key) => page.getByTestId(key);
export const click = (key) => tid(key).click();
export const choice = (id) =>
  page.locator(`[data-choice="${id}"]:visible`).click();
export async function shot(name, { audit = true, photo = true } = {}) {
  const key = scenario + "-" + name;
  await page.evaluate(() => document.fonts.ready);
  const view = await page.evaluate(() => {
    const dialog = document.querySelector("dialog[open]");
    return {
      width: innerWidth,
      content: document.documentElement.scrollWidth,
      dialogOverflow: dialog ? dialog.scrollWidth - dialog.clientWidth : 0,
      unnamed: [...document.querySelectorAll("button")].filter(
        (el) =>
          el.offsetWidth &&
          !el.textContent.trim() &&
          !el.getAttribute("aria-label"),
      ).length,
    };
  });
  screens.push({ key, ...view });
  assert.ok(
    view.content <= view.width + 1 && view.dialogOverflow <= 1,
    key + " overflow " + JSON.stringify(view),
  );
  assert.equal(view.unnamed, 0, key);
  if (audit) {
    const issues = await page.evaluate(async () =>
      (
        await window.axe.run({
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
          },
        })
      ).violations.map((v) => [
        v.id,
        v.nodes.length,
        v.nodes[0].target,
        v.nodes[0].failureSummary,
      ]),
    );
    if (issues.length)
      console.log("CHECK", key, JSON.stringify(issues).slice(0, 520));
    accessibility.push({ key, issues });
  }
  // Playwright's WebKit screenshot inserts an extra <style>body {}</style>
  // which intentionally violates the portable file's strict CSP. Keep the
  // same UI, overflow, network, console and accessibility checks on that engine.
  if (photo && engine !== "webkit")
    await page.screenshot({ path: artifact(key + ".jpg"), quality: 90 });
}
export async function review(name, run) {
  let passed = false;
  try {
    await run();
    assert.deepEqual(errors, []);
    assert.deepEqual(outbound, []);
    assert.equal(
      accessibility.filter((row) => row.issues.length).length,
      0,
      "Accessibility findings",
    );
    passed = true;
  } finally {
    local?.close();
    if (!passed && page)
      await page.screenshot({ path: artifact("failure.jpg") }).catch(() => {});
    await writeFile(
      artifact(name + ".json"),
      JSON.stringify(
        {
          name,
          engine,
          version: browser.version(),
          inputs,
          checks,
          actions,
          screens,
          errors,
          outbound,
          accessibility,
          passed,
        },
        null,
        2,
      ),
    );
    await browser.close();
  }
}
