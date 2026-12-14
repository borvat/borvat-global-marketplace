/** Check the actual merchant preview offline with Chromium. Supply a new
 * output directory outside the archive. No server or live account is used. */
import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { join } from "node:path";
assert(
  process.argv[2] &&
    process.argv[3] &&
    process.env.CHROMIUM_PATH &&
    process.env.PLAYWRIGHT_MODULE,
);
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const file = await readFile(process.argv[2]);
const folder = process.argv[3];
await mkdir(folder);
const url = "http://127.0.0.1:49191/";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const errors = [],
  problems = {},
  stats = [],
  outbound = [];
try {
  const p = await browser.newPage({ offline: true, reducedMotion: "reduce" });
  await p.route("**/*", (r) => {
    if (r.request().url() === url && r.request().isNavigationRequest())
      return r.fulfill({ contentType: "text/html; charset=utf-8", body: file });
    outbound.push(new URL(r.request().url()).protocol);
    return r.abort();
  });
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(url);
  const ui = (id) => p.getByTestId(id);
  await ui("payout-next").waitFor();
  const probe = async (name, mode, width) => {
    const items = await p.evaluate(async () => {
      await document.fonts.ready;
      const a = document.createTreeWalker(
        document.querySelector("main"),
        NodeFilter.SHOW_TEXT,
      );
      const result = [];
      while (a.nextNode()) {
        let n = a.currentNode;
        if (
          n.parentElement.closest(
            "select,script,style,option,pre,.licenses,.sr-only",
          ) ||
          !n.parentElement.offsetWidth
        )
          continue;
        for (const m of n.textContent.matchAll(/[\p{L}\p{M}]{3,}/gu)) {
          const r = new Range();
          r.setStart(n, m.index);
          r.setEnd(n, m.index + m[0].length);
          let rr = Array.from(r.getClientRects()).filter(
            (x) => x.width > 0.1 && x.height > 1,
          );
          if (
            rr.length >= 2 &&
            Math.max(...rr.map((x) => x.y)) - Math.min(...rr.map((x) => x.y)) >
              3
          ) {
            const id = n.parentElement.closest("[data-testid]")?.dataset.testid;
            result.push([id, m[0]]);
          }
        }
      }
      const cut = [
        ...document.querySelectorAll(
          "main button, main .md-kicker,main h1,main h2,main h3,main input[type=range],main [data-testid='payout-day'],main [data-testid='payout-next']",
        ),
      ].filter(
        (n) =>
          n.offsetWidth &&
          (n.scrollWidth > n.clientWidth + 1 ||
            n.scrollHeight > n.clientHeight + 1),
      );
      for (const n of cut)
        result.push([
          n.dataset.testid || n.tagName,
          "overflow " +
            (n.scrollWidth - n.clientWidth) +
            " " +
            (n.scrollHeight - n.clientHeight),
        ]);
      return result;
    });
    for (let [container, word] of items) {
      const key = [name, mode, container, word].join(" ");
      if (!(key in problems)) problems[key] = [];
      problems[key].push(width);
    }
    stats.push([name, mode, width, items.length]);
  };
  for (let [index, name] of [
    "nl",
    "nl-be",
    "fr-be",
    "de",
    "fr",
    "en",
    "ar",
  ].entries()) {
    await ui("market").selectOption(String(index));
    for (let width of [
      320, 360, 375, 390, 393, 410, 430, 456, 520, 681, 780, 890, 900, 1024,
      1440,
    ]) {
      await p.setViewportSize({ width, height: 900 });
      await probe(name, "normal", width);
      if ([320, 393, 456].includes(width)) {
        await p.evaluate(() => scrollTo(0, 0));
        await p.screenshot({
          path: join(folder, name + "-" + width + ".jpg"),
          quality: 83,
        });
      }
    }
    {
      for (let page of [
        "overview",
        "orders",
        "payments",
        "products",
        "picking",
        "invoices",
      ]) {
        await ui("desk-nav-" + page).click();
        for (let width of [320, 390, 428, 768, 1024, 1440]) {
          await p.setViewportSize({ width, height: 900 });
          await probe(name, page, width);
        }
      }
      await ui("desk-nav-simulator").click();
      await ui("split-orders").click();
      for (let width of [320, 390, 428, 768, 1024, 1440]) {
        await p.setViewportSize({ width, height: 900 });
        await probe(name, "split", width);
      }
      await ui("calc-reset").click();
    }
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(outbound, []);
  assert.equal(stats.length, 399);
  console.log(
    "Samples",
    stats.length,
    "problems",
    Object.keys(problems).length,
  );
  await writeFile(
    join(folder, "words.json"),
    JSON.stringify(
      {
        browser: browser.version(),
        sha256: createHash("sha256").update(file).digest("hex"),
        stats,
        problems,
        errors,
        outbound,
      },
      null,
      2,
    ) + "\n",
  );
  for (let [k, widths] of Object.entries(problems))
    console.log(k, widths.join(","));
  assert.deepEqual(problems, {});
} finally {
  await browser.close();
}
