/** Local rehearsal with six fictional shop profiles, one reviewer and a workbook.
 * Usage: node six-shops.mjs /path/to/extracted/BORVAT-Pilot > result.json
 * Requires Node 24, Python 3, PLAYWRIGHT_MODULE and CHROMIUM_PATH.
 * Inputs are pinned to this trial's exact synthetic-only workbook and archive.
 */
import { execFileSync, fork } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const driver = await import(
  pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE))
);
const engine = process.env.BORVAT_TEST_BROWSER ?? "chromium";
assert(["chromium", "firefox", "webkit"].includes(engine));
const origin = "http://127.0.0.1:4175";
const archive = resolve(process.argv[2], "BORVAT-Team-Lab.zip");
const workbook = resolve(process.argv[2], "BORVAT-Werkblad.xlsx");
const hash = async (file) =>
  createHash("sha256")
    .update(await readFile(file))
    .digest("hex");
const source = { archive: await hash(archive), workbook: await hash(workbook) };
assert.equal(
  source.archive,
  "ba9880f229aafe83f2d8f12eaaf3e02c9ca6abff128ba38d7f69ed180dbeb605",
);
assert.equal(
  source.workbook,
  "e62b68e7d72ff91a8f6cad9391c25be70eff35263bc932ed5a20cbf05bb706f0",
);
const worksheet = String.raw`
from zipfile import ZipFile
import sys
from decimal import Decimal
from xml.etree import ElementTree as et
with ZipFile(sys.argv[1]) as book:
    root=lambda s: et.fromstring(book.read('xl/'+s+'.xml'))
    assert root('workbook').find('.//{*}sheet').get('name')=='Prijzen'
    strings=[''.join(s.itertext()) for s in root('sharedStrings').findall('{*}si')]
    cells={c.get('r'):c for c in root('worksheets/sheet1').iter('{http://schemas.openxmlformats.org/spreadsheetml/2006/main}c')}
    for i in ['8','9']:
        a,b=cells['A'+i],cells['B'+i]
        assert a.get('t')=='s'
        code=strings[int(a.findtext('{*}v'))]
        eur=Decimal(b.findtext('{*}v'))
        print(code, format(eur,'.2f').replace('.',','),sep='\t')
`;
const paste = execFileSync("python3", ["-I", "-c", worksheet, workbook], {
  encoding: "utf8",
});
assert.equal(paste.trim(), "2098406000050\t5,35\nsku-prd_015\t71,99");
const scenario = [
  ["nl-NL", 28, 500, 535, "approve"],
  ["fr-BE", 12, 2095, 1995, "approve"],
  ["nl-BE", 6, 505, 510, "approve"],
  ["de-DE", 7, 525, 530, "approve"],
  ["fr-FR", 8, 545, 550, "decline"],
  ["en-NL", 9, 565, 570, "withdraw"],
].map(([market, units, before, proposal, decision], i) => ({
  market,
  seller: "demo-" + "abcdef"[i],
  units,
  before,
  proposal,
  decision,
  expected: decision === "approve" ? proposal : before,
}));
const ean = "2098406000050";
const sku = "sku-prd_025";
const display = (n) => (n / 100).toFixed(2).replace(".", ",");
const find = (p, id) => p.getByTestId(id);
const target = (p, s, a) =>
  p.locator('[data-testid="price-request-' + s + '"][data-state="' + a + '"]');
const failures = [];
const snapshot = async (p, id) => {
  const data = async (path) => {
    const res = await p.request.get(origin + "/api/commerce/merchant-" + path);
    assert.equal(res.status(), 200);
    return res.json();
  };
  const [stock, desk] = await Promise.all([data("stock"), data("desk")]);
  const s = desk.summary;
  assert.equal(s.seller, id);
  assert.equal(stock.seller, id);
  assert.equal(s.company, stock.company);
  assert.equal(s.basis, "customer-delivery");
  const bottles = stock.items.filter((x) => x.gtin === "0" + ean);
  assert.equal(bottles.length, 1);
  assert.equal(bottles[0].sku, sku);
  assert.equal(bottles[0].pack, 1);
  return {
    company: stock.company,
    offer: bottles[0].offer,
    available: bottles[0].units,
    quantities: stock.items.map(({ offer, units }) => [offer, units]).sort(),
    picks: stock.picks,
    money: [s.upcomingCents, s.heldCents, s.awaitingCents, s.paidCents],
    history: [s.weeks, s.deliveries, s.claims, s.transfers],
  };
};
let reads = 0;
const catalogue = async () => {
  reads++;
  const result = await fetch(origin + "/api/commerce/catalog", {
    redirect: "error",
  });
  assert.equal(result.status, 200);
  const data = await result.json();
  return Object.fromEntries(
    data.offers.map((row) => [
      row.id,
      { price: row.price, available: row.available },
    ]),
  );
};
const work = await mkdtemp(join(tmpdir(), "borvat six shops "));
let server, exit, browser, result;
const env = Object.fromEntries(
  ["PATH", "HOME", "TMPDIR", "TEMP", "SYSTEMROOT"]
    .filter((k) => process.env[k])
    .map((k) => [k, process.env[k]]),
);
try {
  execFileSync("python3", ["-I", "-m", "zipfile", "-e", archive, work]);
  const cwd = join(work, "BORVAT");
  server = fork(join(cwd, "start-merchants.mjs"), [], {
    cwd,
    env,
    execArgv: [],
    stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  exit = once(server, "exit");
  const [hello] = await Promise.race([
    once(server, "message", { signal: AbortSignal.timeout(20000) }),
    exit,
  ]);
  assert.equal(hello?.ready, true);
  assert.equal(hello.origin, origin);
  assert.equal(hello.users.length, 9);
  browser = await driver[engine].launch({
    headless: true,
    executablePath:
      engine === "chromium"
        ? process.env.CHROMIUM_PATH
        : process.env.BORVAT_TEST_EXECUTABLE,
  });
  async function newPage(width) {
    const ctx = await browser.newContext({
      viewport: { width, height: 910 },
      reducedMotion: "reduce",
    });
    await ctx.route("**/*", (route) => {
      if (new URL(route.request().url()).origin === origin)
        return route.continue();
      failures.push("external request");
      return route.abort();
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(15000);
    p.on("pageerror", () => failures.push("page error"));
    return p;
  }
  async function open({ market, seller }) {
    const [lang, country] = market.split("-");
    const p = await newPage(1220);
    await p.goto(origin + "/workbench?country=" + country + "&lang=" + lang);
    const profile = hello.users.find((u) => u.id === seller);
    const form = find(p, "server-login");
    await form.locator("input[name=email]").fill(profile.email);
    await form.locator("input[name=password]").fill(profile.password);
    await form.locator("button").click();
    await find(p, "operator-refresh").waitFor();
    if (seller !== "admin") await find(p, "merchant-today").waitFor();
    return p;
  }
  const pages = await Promise.all(scenario.map(open));
  const baseline = await Promise.all(
    pages.map((p, i) => snapshot(p, scenario[i].seller)),
  );
  assert.equal(new Set(baseline.map((a) => a.company)).size, 6);
  assert.equal(new Set(baseline.map((a) => a.offer)).size, 6);
  async function compare(buyer, market, expected) {
    const [lang, country] = market.split("-");
    await buyer.goto(
      origin + "/product/prd_025?country=" + country + "&lang=" + lang,
    );
    const seller = find(buyer, "product-seller");
    await seller.waitFor();
    assert.equal(await find(buyer, "country-select").inputValue(), country);
    assert.equal(await find(buyer, "language-select").inputValue(), lang);
    assert.equal(await buyer.locator("input[name=buyer-offer]").count(), 6);
    const prices = [];
    for (const { offer } of baseline) {
      const radio = find(buyer, "offer-radio-" + offer);
      await radio.check();
      await buyer.waitForFunction(
        (cents) =>
          Number(
            document
              .querySelector("[data-testid=product-price]")
              ?.textContent.replace(/\D/g, ""),
          ) === cents,
        expected[offer].price,
      );
      assert(await radio.isChecked());
      assert(
        await buyer.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth + 1,
        ),
      );
      prices.push(
        Number(
          (await find(buyer, "product-price").innerText()).replace(/\D/g, ""),
        ),
      );
    }
    assert.deepEqual(
      prices,
      baseline.map((row) => expected[row.offer].price),
    );
    return prices;
  }
  const shared = await catalogue();
  const final = structuredClone(shared);
  const headphone = "demo-offer-15";
  assert.equal(shared[headphone].price, 6995);
  final[headphone].price = 7199;
  for (const [i, state] of baseline.entries()) {
    const row = scenario[i];
    assert.deepEqual(shared[state.offer], {
      price: row.before,
      available: row.units,
    });
    assert.equal(state.available, row.units);
    assert.equal(state.picks.length, i === 0 ? 1 : 0);
    assert.deepEqual(
      state.money,
      i === 0 ? [5000, 5000, 1000, 5000] : [0, 0, 0, 0],
    );
  }

  await Promise.all(
    pages.map(async (p, i) => {
      const row = scenario[i];
      const item = (id) => find(p, id);
      await item("desk-nav-products").click();
      await item("stock-search").fill(i % 2 ? "0" + ean : ean);
      assert.equal(await item("stock-units").innerText(), String(row.units));
      await item("stock-tab-productPrices").click();
      await item("price-new").click();
      await item("paste-open").click();
      const table =
        i === 0
          ? paste
          : [i % 2 ? "0" + ean : ean, display(row.proposal)].join("\t");
      await item("paste-list").fill(table);
      await item("paste-review").click();
      const lines = item("price-changes").locator("li");
      assert.equal(await lines.count(), i === 0 ? 2 : 1);
      await item("price-submit").click();
      await target(p, row.seller, "propose").waitFor();
      assert.equal(
        await p.locator('[data-testid^="price-request-"]').count(),
        1,
      );
    }),
  );
  assert.deepEqual(await catalogue(), shared);
  const buyer = await newPage(390);
  const beforePrices = await compare(buyer, "nl-NL", shared);
  const last = scenario.at(-1).seller;
  await find(pages.at(-1), "price-withdraw").click();
  await target(pages.at(-1), last, "withdraw").waitFor();
  assert.deepEqual(await catalogue(), shared);
  const admin = await open({ market: "nl-NL", seller: "admin" });
  await find(admin, "price-accept-demo-a").waitFor();
  assert.equal(
    await admin
      .locator('[data-testid^="price-request-"][data-state="propose"]')
      .count(),
    5,
  );
  assert.equal(await find(admin, "price-accept-" + last).count(), 0);
  const stage = structuredClone(shared);
  for (const i of [3, 4, 0, 2, 1]) {
    const { seller, decision, expected } = scenario[i];
    const visible = target(admin, seller, "propose");
    const accept = find(admin, "price-accept-" + seller);
    assert.equal(await accept.isDisabled(), true);
    if (decision === "approve") {
      await find(admin, "price-check-" + seller).check();
      await accept.click();
      stage[baseline[i].offer].price = expected;
      if (i === 0) stage[headphone].price = 7199;
    } else {
      const decline = find(admin, "price-decline-" + seller);
      assert.equal(await decline.isDisabled(), true);
      await find(admin, "price-reason-" + seller).selectOption("checkPrice");
      await decline.click();
    }
    await visible.waitFor({ state: "detached" });
    assert.deepEqual(await catalogue(), stage);
  }
  assert.equal(
    await admin
      .locator('[data-testid^="price-request-"][data-state="propose"]')
      .count(),
    0,
  );
  const after = await Promise.all(
    pages.map(async (p, i) => {
      const row = scenario[i];
      await find(p, "operator-refresh").click();
      await target(p, row.seller, row.decision).waitFor();
      await find(p, "stock-tab-shelf").click();
      await find(p, "stock-search").fill(sku);
      assert.equal(await find(p, "stock-units").innerText(), String(row.units));
      // The localized product title itself contains a comma. Read only the
      // full visible EUR value, independently of the API and product title.
      const item = find(p, "stock-item");
      assert.equal(await item.getAttribute("data-sku"), sku);
      const cell = item.locator("strong > bdi");
      assert.equal(await cell.count(), 1);
      assert(await cell.isVisible());
      const displayed = (await cell.innerText()).replace(/\s/g, "");
      const amount = (row.expected / 100).toFixed(2);
      assert.equal((displayed.match(/€/g) ?? []).length, 1);
      assert.equal(displayed.replace("€", "").replace(",", "."), amount);
      final[baseline[i].offer].price = row.expected;
      return snapshot(p, row.seller);
    }),
  );
  assert.deepEqual(after, baseline);
  assert.deepEqual(await catalogue(), final);
  const buyers = {};
  for (const market of ["nl-NL", "nl-BE", "fr-BE", "de-DE", "fr-FR"])
    buyers[market] = await compare(buyer, market, final);
  assert.equal(reads, 9);
  assert.deepEqual(failures, []);
  result = {
    scope:
      "Synthetic team package only. Six simultaneous seller browser profiles and one reviewer. The first two proposal lines are read from the private workbook and formatted as decimal-comma TSV. No external inventory, participants or live money.",
    ...source,
    engine,
    version: browser.version(),
    code: "0" + ean,
    markets: scenario.map((r, i) => ({
      ...r,
      company: baseline[i].company,
      final: stage[baseline[i].offer].price,
    })),
    workbookRows: {
      range: "Prijzen!A8:B9",
      secondItem: {
        before: shared[headphone].price,
        after: stage[headphone].price,
      },
    },
    catalogueReads: reads,
    beforePrices,
    buyers,
    unchangedPicksAndStock: true,
    unchangedReceiptsAndProceeds: true,
    failures,
    status: "PASS",
  };
} finally {
  try {
    await browser?.close();
  } finally {
    if (server?.connected) server.disconnect();
    if (exit) await exit;
    await rm(work, { recursive: true, force: true });
  }
}
console.log(JSON.stringify(result, null, 2));
