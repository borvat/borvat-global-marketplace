import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { artifacts } from "./bundle.mjs";
const env = process.env;
const engine = env.BORVAT_TEST_BROWSER ?? "chromium";
assert.ok(["chromium", "firefox", "webkit"].includes(engine));
assert.ok(env.BROWSER_EVIDENCE_DIR && env.AXE_MODULE && env.PLAYWRIGHT_MODULE);
const out = resolve(env.BROWSER_EVIDENCE_DIR);
await mkdir(out, { recursive: true });
const files = await artifacts();
// A 6-second silent, locally generated colour test, with no person or asset.
const video = execFileSync("ffmpeg", [
  "-nostdin",
  "-loglevel",
  "error",
  "-f",
  "lavfi",
  "-i",
  "testsrc2=s=360x640:r=8:d=6",
  "-an",
  "-threads",
  "1",
  "-c:v",
  "libvpx",
  "-b:v",
  "160k",
  "-deadline",
  "realtime",
  "-f",
  "webm",
  "pipe:1",
]);
const localBlobs = [];
const { [engine]: pw } = await import(
  pathToFileURL(resolve(env.PLAYWRIGHT_MODULE))
);
const browser = await pw.launch({
  headless: true,
  executablePath:
    engine === "chromium" ? env.CHROMIUM_PATH : env.BORVAT_TEST_EXECUTABLE,
});
const url = "http://127.0.0.1:4143";
const errors = [],
  checks = [],
  requests = [],
  axe = [];
let passed = false,
  page;
const route = (name, id, search) =>
  page.evaluate(
    ([v, i, q]) => window.fixture.render(v, i, q),
    [name, id, search],
  );
const verify = (name) => {
  checks.push(name);
  console.log("PASS", name);
};
const tid = (id) => page.getByTestId(id);
const btn = (name) => page.getByRole("button", { name, exact: true });
const title = (text) =>
  page.getByRole("heading", { level: 1, name: text, exact: true });
const wait = async (condition) => page.waitForFunction(condition);
const change = (fn) => page.evaluate(fn);
async function shot(name) {
  await page.evaluate(() => document.fonts.ready);
  // Let the same finite CSS transitions as the app finish before taking a
  // contrast sample. All visible toasts remain in the measured document.
  await page.evaluate(async () => {
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime))
        .map((a) => a.finished),
    );
  });
  const report = await page.evaluate(async () => {
    const results = await window.axe.run({
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
      },
    });
    return {
      viewport: innerWidth,
      content: document.documentElement.scrollWidth,
      gaps: results.violations.map((v) => [
        v.id,
        v.nodes.length,
        v.nodes[0].target,
        v.nodes[0].failureSummary,
      ]),
    };
  });
  axe.push({ name, ...report });
  if (report.gaps.length || report.content > report.viewport + 1)
    console.log("ISSUE", name, JSON.stringify(report).slice(0, 600));
  await page.screenshot({ path: join(out, name + ".jpg"), quality: 90 });
}
async function begin(width, simulatedTime = false, browse = false) {
  if (page) await page.close();
  page = await browser.newPage({
    viewport: { width, height: 890 },
    serviceWorkers: "block",
    timezoneId: "America/Los_Angeles",
  });
  if (simulatedTime) {
    await page.clock.install({ time: new Date("2026-12-20T12:59:50Z") });
    await page.clock.pauseAt(new Date("2026-12-20T13:00:00Z"));
  }
  page.setDefaultTimeout(5800);
  page.on("pageerror", (err) => errors.push(err.message.slice(0, 185)));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text().slice(0, 185));
  });
  await page.route("**/*", (route) => {
    const loc = new URL(route.request().url());
    if (
      loc.protocol === "blob:" &&
      loc.origin === url &&
      route.request().resourceType() === "image"
    ) {
      localBlobs.push("local image");
      return route.continue();
    }
    const file = loc.origin === url && files.get(loc.pathname);
    if (!file) {
      requests.push(loc.protocol);
      return route.abort();
    }
    return route.fulfill({ contentType: file[1], body: Buffer.from(file[0]) });
  });
  await page.addInitScript({ path: resolve(env.AXE_MODULE) });
  await page.addInitScript(
    (body) => {
      window.sampleVideo = body;
    },
    "data:video/webm;base64," + video.toString("base64"),
  );
  if (browse) await page.addInitScript(() => (window.browseTest = true));
  await page.goto(url + "/", { timeout: 15000 });
  if (browse) await page.locator("main h1").waitFor();
  else await title("Beker").waitFor();
}
async function operations(width) {
  await begin(width);
  await change(() => {
    const { sample: s } = fixture;
    s.account("seller-a");
    s.operations = true;
    s.tables.user_roles = ["seller-a", "seller-b"].map((user_id) => ({
      user_id,
      role: "seller",
    }));
    s.tables.product_suggestions = [
      { id: "s-a", seller_id: "seller-a", status: "pending" },
      { id: "s-b", seller_id: "seller-b", status: "pending" },
    ];
    s.tables.products.push({
      ...s.tables.products[0],
      id: "only-zero",
      seller_id: "seller-a",
      is_active: true,
      is_draft: false,
      stock: 0,
      title: "Lamp zonder voorraad",
      updated_at: "2026-12-19T13:15:12Z",
    });
    const record = (n, status, title, seller_id = "seller-a") => ({
      id: `c213100${n}-0000-4000-8000-000000000000`,
      order_id: `f40a045${n}-0000-4000-8000-000000000000`,
      seller_id,
      title,
      status,
      updated_at: "2026-12-18T23:15:12.123456Z",
      price_cents: 1295,
      quantity: 2,
      tracking_code: null,
      tracking_carrier: null,
      tracking_url: "https://private.example.invalid",
      shipping_address: { email: "private@example.invalid" },
    });
    s.tables.order_items = [
      record(1, "new", "Tafellamp zwart met klem"),
      record(2, "processing", "Ontbijtbord blauw"),
      record(3, "cancelled", "Geannuleerde bestelling"),
      record(4, "new", "Verzending winkel B", "seller-b"),
    ];
  });
  await route("work");
  await title("Mijn werkoverzicht").waitFor();
  await tid("task-incoming").waitFor();
  assert.match(await tid("task-incoming").innerText(), /1/);
  assert.equal(
    await tid("task-incoming").getAttribute("href"),
    "/seller/orders?stage=new",
  );
  assert.equal(
    await tid("task-unavailable").getAttribute("href"),
    "/seller/products?filter=empty",
  );
  assert.doesNotMatch(
    await page.locator("main").innerText(),
    /omzet|€|private|winkel B/i,
  );
  await shot("seller-work-" + width);
  await change(() => (fixture.sample.failReads = "product_suggestions"));
  await btn("Vernieuwen").click();
  await page.getByText("Niet beschikbaar", { exact: true }).waitFor();
  assert.match(await tid("task-preparing").innerText(), /1/);
  await change(() => (fixture.sample.failReads = ""));
  await route("listed", "p0", { filter: "empty" });
  await page.getByText("Lamp zonder voorraad", { exact: true }).waitFor();
  assert.equal(await btn("Uitverkocht").getAttribute("aria-pressed"), "true");
  verify(
    "seller workload with exact counts, unavailable totals and out-of-stock filter at " +
      width,
  );
  await route("incoming", "p0", { stage: "new" });
  await title("Bestelregels").waitFor();
  await btn("Verwerking starten").waitFor();
  assert.match(await tid("order-count").innerText(), /^1 bestelregel /);
  assert.doesNotMatch(
    await page.locator("main").innerText(),
    /winkel B|Ontbijtbord|Geannuleerde|private/,
  );
  await btn("Verwerking starten").click();
  await btn("Verwerking bevestigen").waitFor();
  assert.ok(
    !(await change(() => fixture.sample.actions.includes("order transition"))),
  );
  await change(
    () =>
      (fixture.sample.tables.order_items[0].updated_at =
        "2026-12-18T23:15:12.123457Z"),
  );
  await btn("Verwerking bevestigen").click();
  await page.getByText(/wijziging is niet bevestigd/).waitFor();
  assert.equal(
    await change(() => fixture.sample.tables.order_items[0].status),
    "new",
  );
  await btn("Vernieuwen").click();
  await btn("Verwerking starten").click();
  await btn("Verwerking bevestigen").click();
  await page.getByText(/staat nu in verwerking/).waitFor();
  await page.getByText(/Geen bestelregels/).waitFor();
  verify(
    "a one-microsecond change stops a stale transition, then the refreshed line is processed at " +
      width,
  );
  await btn("In verwerking").click();
  await tid("order-count").filter({ hasText: "2 bestelregels" }).waitFor();
  await shot("seller-orders-" + width);
  await btn("Verzending invoeren").first().click();
  await page
    .getByRole("combobox", { name: "Vervoerder", exact: true })
    .selectOption("PostNL");
  const field = page.getByLabel("Verzendcode", { exact: true });
  await field.fill("test@example.invalid");
  await btn("Gegevens controleren").click();
  await page.getByRole("alert").waitFor();
  await field.fill("3SBORVAT123456");
  await btn("Gegevens controleren").click();
  await btn("Aanpassen").click();
  await field.fill("3SBORVAT123457");
  await btn("Gegevens controleren").click();
  await btn("Overdracht bevestigen").waitFor();
  await shot("seller-shipping-" + width);
  await change(() => (fixture.sample.rejectWrite = true));
  await btn("Overdracht bevestigen").click();
  await page.getByText(/wijziging is niet bevestigd/).waitFor();
  assert.equal(
    await change(() => fixture.sample.tables.order_items[0].status),
    "processing",
  );
  await change(() => {
    fixture.sample.rejectWrite = false;
    fixture.sample.loseOrderReply = true;
  });
  await btn("Vernieuwen").click();
  await btn("Verzending invoeren").first().click();
  await page
    .getByRole("combobox", { name: "Vervoerder", exact: true })
    .selectOption("PostNL");
  await field.fill("3SBORVAT123457");
  await btn("Gegevens controleren").click();
  await btn("Overdracht bevestigen").click();
  await page
    .getByText(/ontvangst door de klant is nog niet bevestigd/)
    .waitFor();
  await btn("Verzonden").click();
  await page.getByText("3SBORVAT123457", { exact: true }).waitFor();
  assert.equal(
    await page
      .getByRole("link", { name: "Naar vervoerder" })
      .getAttribute("href"),
    "https://www.postnl.nl/tracktrace/",
  );
  assert.equal(
    await page.getByRole("button", { name: /^Geleverd$/ }).count(),
    1,
  );
  assert.equal(await page.locator("article button").count(), 0);
  assert.equal(
    await change(() => fixture.sample.tables.order_items[0].tracking_url),
    null,
  );
  assert.ok(
    await change(() =>
      fixture.sample.log
        .filter((e) => e.name === "order_items")
        .every(
          (e) =>
            e.tests.some(
              ([op, key, v]) =>
                op === "eq" && key === "seller_id" && v === e.user,
            ) && !/(address|email|tracking_url|\*)/.test(e.fields),
        ),
    ),
  );
  verify(
    "correct, reject and reconcile a shipping confirmation without a purchased label, buyer data or receipt claim at " +
      width,
  );
  await change(
    () =>
      (fixture.sample.tables.order_items[1].order_id =
        "f40a0451-1111-4000-8000-000000000000"),
  );
  const box = page.getByLabel("Zoekwaarde");
  const submitSearch = async (v) => {
    await box.fill(v);
    await box.press("Enter");
  };
  await submitSearch("F40A0451");
  await tid("order-count").filter({ hasText: "2 bestelregels" }).waitFor();
  await page.getByText("Volledige nummers", { exact: true }).nth(1).click();
  const complete = "f40a0451-1111-4000-8000-000000000000";
  await page.getByText(complete, { exact: true }).waitFor();
  await submitSearch(complete);
  await tid("order-count").filter({ hasText: "1 bestelregel" }).waitFor();
  await page.getByText("Ontbijtbord blauw", { exact: true }).waitFor();
  await page
    .getByRole("combobox", { name: "Zoeken op", exact: true })
    .selectOption("tracking_code");
  await submitSearch("test@example.invalid");
  await page.getByText(/Gebruik de volledige verzendcode/).waitFor();
  await submitSearch("3SBORVAT123457");
  await page.getByText("Tafellamp zwart met klem", { exact: true }).waitFor();
  assert.equal(
    await page.getByText("Ontbijtbord blauw", { exact: true }).count(),
    0,
  );
  await page.getByRole("button", { name: /Zoekfilter wissen/ }).click();
  await tid("order-count").filter({ hasText: "3 bestelregels" }).waitFor();
  verify(
    "two matching short order references resolve to the intended full order or parcel at " +
      width,
  );
  await change(() => {
    fixture.sample.hold = {
      name: "order_items",
      user: "seller-a",
      fields: "id,",
    };
  });
  await btn("Alles").click();
  await wait(() => !!fixture.sample.release);
  await change(() => fixture.sample.account("seller-b"));
  await page.getByText("Verzending winkel B", { exact: true }).waitFor();
  await change(() => fixture.sample.release());
  await shot("seller-queue-switch-" + width);
  assert.doesNotMatch(
    await page.locator("main").innerText(),
    /Tafellamp zwart|Ontbijtbord|3SBORVAT|Geannuleerde|private/,
  );
  await change(() => fixture.sample.account("buyer-a"));
  await page.getByRole("alert").waitFor();
  assert.equal(await page.locator("article").count(), 0);
  verify(
    "late orders cannot reappear after seller change or buyer sign-in at " +
      width,
  );
}
async function listings(width) {
  await begin(width);
  await change(() => {
    fixture.sample.catalogue = true;
    fixture.sample.tables.categories.push({
      id: "a3000000-0000-4000-8000-000000000033",
      name: "Buiten",
    });
    const owner = "01914377-c8a2-42de-9aef-2a39bce9ad1b";
    fixture.sample.account(owner);
    fixture.sample.tables.products.push({
      ...fixture.sample.tables.products[0],
      id: "owned",
      seller_id: owner,
      title: "Glas",
      description: "Een helder glas.",
      updated_at: "2026-10-11T08:30:00.123456Z",
    });
  });
  await route("newProduct");
  await title("Nieuw product").waitFor();
  assert.equal(
    await page.locator("form input[type=checkbox]:checked").count(),
    0,
  );
  await tid("field-title").fill("Tafelset");
  await tid("field-price").fill("12,345");
  await tid("field-stock").fill("10");
  await tid("article-next").click();
  await tid("article-error").waitFor();
  assert.equal(await tid("article-review").count(), 0);
  await tid("field-price").fill("12,50");
  await tid("field-description").fill("Eettafel met stoelen");
  const file = tid("field-photo");
  await file.setInputFiles({
    name: "no.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("fake"),
  });
  await tid("photo-error").waitFor();
  await file.setInputFiles({
    name: "private-name.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(files.get("/demo/prd_001.jpg")[0]),
  });
  await tid("article-preview").waitFor();
  assert.deepEqual(await change(() => fixture.sample.actions), []);
  await shot("seller-create-" + width);
  await tid("article-next").click();
  await tid("article-review").waitFor();
  assert.deepEqual(await change(() => fixture.sample.actions), []);
  await tid("article-back").click();
  assert.equal(await tid("field-price").inputValue(), "12,50");
  await tid("article-next").click();
  await change(() => {
    fixture.sample.rejectUpload = true;
  });
  await tid("article-save").click();
  await tid("article-error").waitFor();
  assert.equal(await page.getByText(/private storage detail/).count(), 0);
  assert.equal(
    await change(
      () =>
        fixture.sample.tables.products.filter((r) => r.title === "Tafelset")
          .length,
    ),
    0,
  );
  await change(() => {
    fixture.sample.rejectUpload = false;
    fixture.sample.lostProductReceipt = true;
  });
  await tid("article-save").click();
  await title("Mijn producten").waitFor();
  const added = await change(() =>
    fixture.sample.tables.products.filter((r) => r.title === "Tafelset"),
  );
  assert.equal(added.length, 1);
  const [p] = added;
  assert.equal(p.price_cents, 1250);
  assert.equal(p.is_active, false);
  assert.equal(p.is_draft, true);
  assert.doesNotMatch(p.image_url, /token|private-name/);
  const card = tid("listing-" + p.id);
  await card.waitFor();
  await card.scrollIntoViewIfNeeded();
  await card.locator("img").waitFor();
  assert.match(await card.locator("img").getAttribute("src"), /^blob:/);
  assert.equal(await tid("listing-p0").count(), 0);
  await shot("seller-list-" + width);
  await tid("listing-search").fill("Tafel");
  await tid("listing-search").press("Enter");
  await card.waitFor();
  assert.equal(await tid("listing-owned").count(), 0);
  await btn("Actief").click();
  await page.getByText("Geen producten in deze selectie.").waitFor();
  await btn("Concepten").click();
  await card.waitFor();
  await page.getByRole("button", { name: /Zoekfilter wissen/ }).click();
  await btn("Alles").click();
  await tid("listing-owned").waitFor();
  verify("title search across the catalogue and status filters at " + width);
  verify(
    "parse cents, private preview, failed photo, draft recovery after lost receipt at " +
      width,
  );
  await route("editProduct", "p0");
  await tid("article-unavailable").waitFor();
  assert.equal(await tid("field-title").count(), 0);
  await route("editProduct", "owned");
  await tid("field-title").waitFor();
  await tid("field-title").fill("Nog een glas");
  await tid("article-next").click();
  await tid("article-error").waitFor();
  assert.match(await tid("article-error").innerText(), /categorie/);
  await tid("field-category").selectOption(
    "a3000000-0000-4000-8000-000000000033",
  );
  await tid("article-next").click();
  await tid("article-review").waitFor();
  await change(() => {
    fixture.sample.tables.products.find((r) => r.id === "owned").updated_at =
      "2026-10-11T08:30:00.123457Z";
  });
  await tid("article-save").click();
  await tid("article-error").waitFor();
  assert.equal(
    await change(
      () => fixture.sample.tables.products.find((r) => r.id === "owned").title,
    ),
    "Glas",
  );
  await shot("seller-conflict-" + width);
  await change(() => {
    fixture.sample.eligible = true;
  });
  await route("editProduct", p.id);
  await tid("field-title").waitFor();
  await tid("field-live").check();
  await tid("article-next").click();
  await tid("article-review").waitFor();
  await change(() => {
    fixture.sample.forceDraft = true;
  });
  await tid("article-save").click();
  await tid("article-held").waitFor();
  assert.equal(
    await change(
      () =>
        fixture.sample.tables.products.find((r) => r.title === "Tafelset")
          .is_active,
    ),
    false,
  );
  verify(
    "foreign listing, version conflict and approval changing at save at " +
      width,
  );
  await route("listed");
  await tid("remove-" + p.id).click();
  await tid("remove-review").waitFor();
  await change(() => {
    fixture.sample.rejectWrite = true;
  });
  await tid("remove-confirm").click();
  await tid("remove-error").waitFor();
  assert.equal(
    await page.getByText(/Verwijderd|Artikel verwijderd/).count(),
    0,
  );
  assert.equal(
    await change(
      () =>
        fixture.sample.tables.products.filter((r) => r.title === "Tafelset")
          .length,
    ),
    1,
  );
  await change(() => {
    fixture.sample.rejectWrite = false;
  });
  await tid("remove-confirm").click();
  await card.waitFor({ state: "detached" });
  await wait(
    () => !fixture.sample.tables.products.some((r) => r.title === "Tafelset"),
  );
  await route("editProduct", "owned");
  await tid("field-title").waitFor();
  await change(() => fixture.sample.account("buyer-b"));
  await tid("field-title").waitFor({ state: "detached" });
  await tid("article-unavailable").waitFor();
  assert.equal(await page.getByText("Nog een glas").count(), 0);
  verify(
    "permanent removal only after acknowledgement and editor isolated across accounts at " +
      width,
  );
}
async function storefront(width) {
  await begin(width);
  await change(() => {
    const { products } = fixture.sample.tables;
    products.splice(1);
    Object.assign(products[0], {
      title: "Gele tas",
      image_url: "https://other.invalid/img.jpg",
      price_cents: 1295,
      original_price_cents: 999999,
      stock: 0,
    });
    for (let i = 1; i <= 28; i++)
      products.push({
        ...products[0],
        id: "t" + i,
        title: "Trommel " + i,
        stock: 2,
      });
    products.push({
      ...products[0],
      id: "draft",
      is_draft: true,
      title: "Hidden draft",
    });
    products.push({
      ...products[0],
      id: "foreign",
      seller_id: "seller-b",
      title: "Other seller",
    });
  });
  await route("seller", "seller-a");
  await page.getByText("Gele tas").waitFor();
  assert.equal(
    await page.locator("main h3", { hasText: /Trommel/ }).count(),
    23,
  );
  assert.equal(await page.getByText("Tijdelijk uitverkocht").count(), 1);
  assert.equal(await page.locator("main .line-through").count(), 0);
  await btn("Volgende").click();
  await page.getByText("Trommel 28").waitFor();
  assert.equal(
    await page.locator("main h3", { hasText: /Trommel/ }).count(),
    5,
  );
  assert.equal(await page.getByText(/Hidden draft|Other seller/).count(), 0);
  await shot("storefront-next-" + width);
  await change(() => {
    fixture.sample.failReads = "products";
  });
  await btn("Vorige").click();
  await page.getByText(/Producten zijn tijdelijk/).waitFor();
  await change(() => {
    fixture.sample.failReads = "";
  });
  await btn("Opnieuw proberen").click();
  await page.getByText("Gele tas").waitFor();
  verify(
    "public store filters draft, other seller, unverified discounts and external image, paginates and retries at " +
      width,
  );
}
async function proposals(width) {
  await begin(width);
  await change(() => {
    fixture.sample.account("seller-a");
    const { tables } = fixture.sample;
    const product = tables.products[0];
    const stamp = "2026-10-11T08:30:00.123456Z";
    Object.assign(product, {
      price_cents: 2495,
      updated_at: stamp,
      description: null,
    });
    const row = {
      id: "draft-1",
      product_id: product.id,
      seller_id: "seller-a",
      created_at: stamp,
      product_updated_at_at_suggestion: stamp,
      suggestion_type: "price",
      current_value: {
        price_cents: 2495,
        model: "pack-eur-v1",
        scenario: {
          purchaseCents: 1000,
          shippingCents: 300,
          storageCents: 50,
          returnsCents: 90,
          otherCents: 30,
          feeBase: "gross",
          feeBps: 1000,
          vatBps: 2100,
          targetBps: 2000,
        },
      },
      suggested_value: { price_cents: 2620, price_floor_cents: 2620 },
      reasoning: "Voorbeeld voor verkoper A",
      status: "pending",
    };
    tables.product_suggestions = [
      row,
      { ...row, id: "draft-2", suggested_value: { price_cents: 2400 } },
      {
        ...row,
        id: "draft-3",
        seller_id: "seller-b",
        reasoning: "Hidden reasoning for seller B",
      },
      {
        ...row,
        id: "draft-4",
        suggestion_type: "title",
        current_value: { value: "Beker" },
        suggested_value: { value: "Glazen beker" },
      },
    ];
  });
  await route("suggestions");
  await page
    .getByText("Voorbeeld voor verkoper A", { exact: false })
    .first()
    .waitFor();
  assert.equal(await page.getByText(/Hidden reasoning/).count(), 0);
  assert.equal(await tid("accept-draft-2").count(), 0);
  await tid("assumptions-draft-1").click();
  assert.match(await tid("proposal-draft-1").innerText(), /26,20/);
  assert.match(await tid("proposal-draft-1").innerText(), /16,54/);
  await shot("seller-costs-" + width);
  await tid("accept-draft-1").click();
  await tid("decision").waitFor();
  assert.deepEqual(await change(() => fixture.sample.actions), []);
  await change(() => {
    fixture.sample.noConfirmation = true;
  });
  await tid("decision-confirm").click();
  await tid("decision-error").waitFor();
  assert.ok(await tid("decision-confirm").isDisabled());
  assert.equal(
    (await change(() => fixture.sample.tables.product_suggestions[0])).status,
    "pending",
  );
  await tid("decision-back").click();
  await change(() => {
    fixture.sample.noConfirmation = false;
  });
  await tid("accept-draft-1").click();
  await tid("decision-confirm").click();
  await tid("proposal-draft-1").waitFor({ state: "detached" });
  await tid("reject-draft-2").click();
  await tid("decision-confirm").click();
  await tid("proposal-draft-2").waitFor({ state: "detached" });
  assert.deepEqual(await change(() => fixture.sample.actions), [
    ["decision", "draft-1", true],
    ["decision", "draft-1", true],
    ["decision", "draft-2", false],
  ]);
  // Removing the old card also happens while the list is reloading.
  // Wait for the successor, then check the decision survived that read.
  await tid("accept-draft-4").waitFor();
  assert.equal(await tid("proposal-draft-2").count(), 0);
  assert.equal(await tid("accept-draft-4").count(), 1);
  await change(() => fixture.sample.account("buyer-b"));
  await tid("proposal-draft-4").waitFor({ state: "detached" });
  assert.equal(
    await page.getByText(/Hidden reasoning|Glazen beker/).count(),
    0,
  );
  await change(() => {
    fixture.sample.failReads = "product_suggestions";
    fixture.sample.account("seller-a");
  });
  await tid("proposal-error").waitFor();
  await shot("seller-proposal-offline-" + width);
  verify(
    "private and stale proposals, reproducible costs, explicit review and exact acknowledgements at " +
      width,
  );
}
async function profit(width) {
  await begin(width);
  await change(() => {
    const { tables } = fixture.sample;
    tables.user_roles = [
      { user_id: "seller-a", role: "seller" },
      { user_id: "seller-b", role: "seller" },
    ];
    tables.seller_commerce_identities.push({
      seller_id: "seller-a",
      commerce_seller_id: "shop-c",
      active: true,
    });
    const stamp = new Date(Date.now() - 86400000).toISOString();
    const make = (seller_id, shop, currency, complete) =>
      Object.entries({
        revenue: 12100,
        cogs: 4000,
        shipping: 500,
        commission: 1000,
        returns_refunds: 0,
        ad_spend: 300,
        vat: 2100,
      })
        .filter(([k]) => complete || k !== "shipping")
        .map(([entry_type, amount_cents]) => ({
          id: shop + entry_type,
          seller_id,
          commerce_seller_id: shop,
          currency,
          amount_cents,
          entry_type,
          occurred_at: stamp,
          created_at: stamp,
          product_id: "Beker",
          order_id: "same",
          reel_id: "video1",
          offer_id: "o1",
          confirmed_zero: !amount_cents,
          source: "test",
          external_ref: shop + entry_type,
          vat_treatment: "included_in_revenue",
        }));
    tables.seller_profitability_ledger = [
      ...make("seller-a", "shop-a", "EUR", true),
      ...make("seller-a", "shop-c", "GBP", false),
      ...make("seller-b", "shop-b", "USD", true),
    ];
    fixture.sample.account("seller-a");
  });
  await route("finance");
  const store = tid("ledger-shop"),
    output = tid("ledger-result");
  await store.waitFor();
  assert.equal(await store.locator("option").count(), 2);
  assert.match(await tid("ledger-profit").innerText(), /EUR\s+42,00/);
  assert.doesNotMatch(await output.innerText(), /GBP|USD|shop-b/);
  await shot("profit-confirmed-" + width);
  await store.selectOption("shop-c");
  await btn("Per video").click();
  await page.getByText("Onvolledig", { exact: true }).waitFor();
  assert.equal(await tid("ledger-profit").innerText(), "Nog niet bevestigd");
  assert.doesNotMatch(await output.innerText(), /EUR|USD|shop-a|shop-b/);
  assert.match(await output.innerText(), /GBP\s+121,00/);
  await page
    .getByText("Kosten en ontbrekende koppelingen", { exact: true })
    .click();
  await page
    .getByText(/Te controleren bestellingen/)
    .first()
    .waitFor();
  await shot("profit-missing-" + width);
  await change(() => fixture.sample.account("seller-b"));
  await wait(() =>
    document
      .querySelector('[data-testid="ledger-profit"]')
      ?.textContent?.includes("USD"),
  );
  assert.equal(await store.locator("option").count(), 1);
  assert.doesNotMatch(await output.innerText(), /EUR|GBP|shop-a|shop-c/);
  await change(() => {
    fixture.sample.failReads = "seller_profitability_ledger";
  });
  await btn("Vernieuwen").click();
  await page.getByText(/Geen volledig overzicht/).waitFor();
  assert.equal(await output.count(), 0);
  verify(
    "shop and currency isolation, missing costs, change of owner and failed ledger refresh at " +
      width,
  );
}

async function authAndConsent(width) {
  await begin(width);
  await change(() => fixture.sample.account(null));
  await route("auth", "p0", {
    next: "/.lovable/oauth/consent?authorization_id=test_req_123",
  });
  await title("Inloggen").waitFor();
  await shot("login-" + width);
  await btn("Doorgaan met Google").click();
  await page.getByText(/Inloggen met Google is niet gelukt/).waitFor();
  const email = page.getByLabel("E-mailadres", { exact: true });
  const secret = page.getByLabel("Wachtwoord", { exact: true });
  await email.fill("registration@example.invalid");
  await secret.fill("fixture-value");
  await btn("Toon wachtwoord").click();
  assert.equal(await secret.getAttribute("type"), "text");
  await btn("Verberg wachtwoord").click();
  await btn("Inloggen").click();
  await page.getByText(/Controleer je e-mailadres en wachtwoord/).waitFor();
  assert.equal(await page.getByText(/private fixture/).count(), 0);
  await btn("Nog geen account? Registreer nu.").click();
  await title("Account aanmaken").waitFor();
  assert.equal(await secret.inputValue(), "");
  assert.equal(await secret.getAttribute("autocomplete"), "new-password");
  await page.getByLabel("Volledige naam", { exact: true }).fill("Demo");
  await secret.fill("local-sample");
  await btn("Account aanmaken").click();
  await title("Controleer je e-mail").waitFor();
  assert.equal(await secret.count(), 0);
  assert.ok(
    await change(() =>
      document.querySelector("main").textContent.includes("nog niet ingelogd"),
    ),
  );
  assert.deepEqual(await change(() => fixture.sample.actions), [
    "google",
    "login",
    ["register", url + "/.lovable/oauth/consent?authorization_id=test_req_123"],
  ]);
  await shot("email-pending-" + width);
  verify(
    "labels, OAuth failure, private errors and verification without a session at " +
      width,
  );
  await change(() => {
    fixture.sample.account("buyer-a");
    return fixture.requestConsent();
  });
  await btn("Toestaan").waitFor();
  assert.equal(await page.locator("main code").count(), 3);
  assert.equal(
    await page.getByText("agent.example.invalid", { exact: true }).count(),
    1,
  );
  assert.equal(await page.getByText(/unused@example/).count(), 0);
  await shot("access-" + width);
  await change(() => {
    fixture.sample.scopes = "openid profile email phone";
  });
  await btn("Toestaan").click();
  await page.getByText(/Je keuze kon niet worden bevestigd/).waitFor();
  assert.equal(await change(() => fixture.sample.actions.length), 3);
  await route("cart");
  await title("Winkelmandje").waitFor();
  await change(() => fixture.requestConsent());
  await btn("Weigeren").click();
  await page.getByText(/Je keuze kon niet worden bevestigd/).waitFor();
  assert.deepEqual(await change(() => fixture.sample.actions.at(-1)), [
    "refuse",
    "test_req_123",
    true,
  ]);
  assert.equal(page.url(), url + "/");
  await route("cart");
  await title("Winkelmandje").waitFor();
  await change(() => fixture.requestConsent());
  await btn("Toestaan").waitFor();
  await change(() => fixture.sample.account("buyer-b"));
  await title("Dit verzoek is niet beschikbaar").waitFor();
  assert.equal(await btn("Toestaan").count(), 0);
  verify(
    "scope and account changes invalidate consent and callback mismatches never navigate at " +
      width,
  );
}

async function ordersAndProfile(width) {
  await begin(width);
  await change(() => {
    const row = (owner, id, orderStatus = "shipped") => ({
      id: id + "-3124-475a-b89e-12c31222eebd",
      user_id: owner,
      status: orderStatus,
      created_at: "2026-12-06T23:30:00Z",
      total_cents: 1295,
      order_items: [
        {
          id: id + "-4222-45ec-b89e-12c31222eebd",
          order_id: id + "-3124-475a-b89e-12c31222eebd",
          title: "Order " + id,
          quantity: 1,
          price_cents: 1295,
          status: orderStatus,
          tracking_carrier: "PostNL",
          tracking_code: "3STEST0412123",
          tracking_url: "https://tracking.invalid/unused",
          shipped_at: "2026-12-07T07:15:00Z",
          delivered_at: null,
          cancelled_at: null,
          processing_at: null,
        },
      ],
    });
    const { tables } = fixture.sample;
    tables.orders = [
      row("buyer-a", "a1111111"),
      row("buyer-b", "b2222222", "delivered"),
      ...Array.from({ length: 22 }, (_, i) =>
        row(
          "buyer-a",
          "C" + String(i).padStart(7, "0"),
          i === 0 ? "cancelled" : i === 1 ? "unknown" : "processing",
        ),
      ),
    ];
    tables.profiles.push(
      { id: "buyer-a", full_name: "Test account A" },
      { id: "buyer-b", full_name: "Test account B" },
    );
  });
  const mine = page.getByText("Bestelling #a1111111", { exact: true });
  const other = page.getByText("Bestelling #b2222222", { exact: true });
  await route("orders");
  await mine.waitFor();
  await change(() => fixture.sample.account("buyer-b"));
  await other.waitFor();
  assert.equal(await mine.count(), 0);
  await change(() => {
    fixture.sample.hold = { name: "orders", user: "buyer-a", fields: "id" };
    fixture.sample.account("buyer-a");
  });
  await wait(() => !!fixture.sample.release);
  await change(() => fixture.sample.account("buyer-b"));
  await other.waitFor();
  await change(() => fixture.sample.release());
  await shot("orders-" + width);
  assert.equal(await mine.count(), 0);
  assert.equal(
    await page.locator("main a[href*='tracking.invalid']").count(),
    0,
  );
  assert.equal(await page.locator("main a[href*='3STEST']").count(), 0);
  await change(() => fixture.sample.account("buyer-a"));
  await mine.waitFor();
  await page.getByText("Status onbekend", { exact: true }).first().waitFor();
  assert.ok(
    await change(() =>
      document.querySelector("main").textContent.includes("7 dec"),
    ),
  );
  await btn("Volgende").click();
  await wait(() =>
    document.querySelector("main").textContent.includes("C0000021"),
  );
  assert.equal(await mine.count(), 0);
  await btn("Vorige").click();
  await mine.waitFor();
  verify(
    "orders follow the current buyer across paging, late reads, unknown statuses and local time at " +
      width,
  );
  await route("account");
  await title("Hallo, Test account A").waitFor();
  await mine.waitFor();
  await change(() => {
    fixture.sample.hold = {
      name: "profiles",
      user: "buyer-b",
      fields: "full_name",
    };
    fixture.sample.account("buyer-b");
  });
  await wait(() => !!fixture.sample.release);
  await other.waitFor();
  assert.ok(
    !(await page
      .locator("main")
      .getByText(/Test account A/)
      .count()),
  );
  assert.equal(await mine.count(), 0);
  await change(() => fixture.sample.release());
  await title("Hallo, Test account B").waitFor();
  await shot("profile-" + width);
  await change(() => fixture.sample.account("buyer-a"));
  await mine.waitFor();
  assert.equal(await other.count(), 0);
  const destination = await page
    .getByRole("link", {
      name: "Bekijk bestelling a1111111-3124-475a-b89e-12c31222eebd",
    })
    .getAttribute("href");
  assert.equal(
    destination,
    "/orders?order=a1111111-3124-475a-b89e-12c31222eebd",
  );
  await route("orders", "p0", {
    order: "a1111111-3124-475a-b89e-12c31222eebd",
  });
  // The account page contains the same order reference. Wait for the
  // direct-order route itself before asserting its narrower result set.
  await title("Mijn bestellingen").waitFor();
  await page.getByRole("link", { name: /Alle bestellingen/ }).waitFor();
  await mine.waitFor();
  assert.equal(
    await page.getByText("Bestelling #C0000000", { exact: true }).count(),
    0,
  );
  await change(() => fixture.sample.account("buyer-b"));
  await page
    .getByText("Deze bestelling is niet beschikbaar.", { exact: true })
    .waitFor();
  assert.equal(await mine.count(), 0);
  assert.equal(await other.count(), 0);
  assert.ok(
    await change(() =>
      fixture.sample.log
        .filter((e) => e.name === "orders")
        .every(
          (e) =>
            e.hasScope && !/shipping_address|tracking_url|\*/u.test(e.fields),
        ),
    ),
  );
  verify(
    "profile and direct order links are scoped to one verified account at " +
      width,
  );
  await route("guard", "buyer-b");
  await title("Protected test").waitFor();
  await change(() => fixture.sample.account("buyer-a"));
  await title("Protected test").waitFor({ state: "detached" });
  await wait(() =>
    document.body.textContent.includes("Je account is gewijzigd"),
  );
  await change(() => fixture.sample.account(null));
  await page
    .getByRole("main")
    .getByRole("link", { name: "Inloggen" })
    .waitFor();
  verify(
    "authenticated layout hides former protected children before reuse at " +
      width,
  );
}

async function photos(width) {
  await begin(width);
  const cartLink = page.locator('header a[href="/cart"]:visible');
  assert.equal(
    await cartLink.count(),
    1,
    "Cart reachable from the closed header",
  );
  await tid("listing-photo-missing").waitFor();
  const box = await btn("In winkelwagen").boundingBox();
  assert.ok(box.y + box.height < 890);
  assert.equal(
    await tid("listing-summary")
      .getByText("Verkocht door Noord Test", { exact: true })
      .count(),
    1,
  );
  await change(() => {
    Object.assign(fixture.sample.tables.products[3], {
      title: "Tafel en servies",
      image_url: "/demo/not-a-photo.jpg",
      gallery: [
        "/demo/v6/p09-servies.jpg",
        "/demo/v6/p09-servies.jpg",
        null,
        "/demo/prd_001.jpg",
        "javascript:void 0",
        "//other.invalid/path.jpg",
      ],
    });
  });
  await route("product", "p3");
  await title("Tafel en servies").waitFor();
  const open = btn("Vergroot foto 1 van 2");
  await open.waitFor();
  await wait(
    () =>
      document.querySelector('[data-testid="listing-photo"]')?.naturalWidth > 0,
  );
  await shot("photos-" + width);
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Tafel en servies" });
  await dialog.waitFor();
  await btn("Inzoomen").click();
  await btn("Uitzoomen").waitFor();
  await page.keyboard.press("ArrowRight");
  await btn("Inzoomen").waitFor();
  await dialog.getByText("2 van 2", { exact: true }).waitFor();
  await shot("expanded-" + width);
  await btn("Vorige foto").click();
  await dialog.getByText("1 van 2", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await wait(
    () =>
      document.activeElement?.getAttribute("aria-label") ===
      "Vergroot foto 1 van 2",
  );
  await btn("Toon foto 2 van 2").click();
  await btn("Vergroot foto 2 van 2").waitFor();
  if (width < 1024) {
    await btn("Menu").click();
    await shot("menu-" + width);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Escape");
    await wait(
      () =>
        document.activeElement?.getAttribute("aria-label") === "Menu" &&
        document.activeElement?.getAttribute("aria-expanded") === "false",
    );
  }
  verify(
    "direct cart, empty and broken photos, keyboard zoom and focus at " + width,
  );
}
async function shopping(width) {
  await begin(width);
  const saved = btn("Verwijder uit verlanglijstje · Vaas");
  await saved.waitFor();
  const batches = await change(() =>
    fixture.sample.log.filter(
      (e) => e.name === "wishlist_items" && e.tests.some((t) => t[0] === "in"),
    ),
  );
  // Main product may mount in the same commit as the suggestions.
  const lists = batches.map((e) => e.tests.find((t) => t[0] === "in")[2]);
  assert.deepEqual(lists.flat().sort(), ["p0", "p1", "p2", "p3", "p4"]);
  assert.equal(
    lists.filter((ids) =>
      ["p1", "p2", "p3", "p4"].every((id) => ids.includes(id)),
    ).length,
    1,
  );
  await page.locator("main video").waitFor();
  await shot("product-" + width);
  verify("batched wishlist, active suggestions and product video at " + width);
  await saved.click();
  await btn("Voeg toe aan verlanglijstje · Vaas").waitFor();
  await btn("Voeg toe aan verlanglijstje").click();
  await btn("Verwijder uit verlanglijstje").waitFor();
  await route("saved");
  await btn("Verwijder uit verlanglijstje · Beker").waitFor();
  await shot("saved-" + width);
  await btn("Verwijder uit verlanglijstje · Beker").click();
  await page.getByText("Je verlanglijstje is nog leeg.").waitFor();
  verify("saved items update the card, header and list");
  await route("product");
  await title("Beker").waitFor();
  await change(() => {
    fixture.sample.tables.products[0].price_cents = 1380;
  });
  await btn("In winkelwagen").click();
  await wait(() =>
    document.querySelector("main").textContent.includes("13,80"),
  );
  assert.ok(
    !(await change(() =>
      fixture.sample.tables.cart_items.some((r) => r.product_id === "p0"),
    )),
  );
  await change(() => {
    fixture.sample.rejectWrite = true;
  });
  await btn("In winkelwagen").click();
  await wait(() => document.body.textContent.includes("niet worden bevestigd"));
  assert.ok(
    !(await page
      .getByText("Toegevoegd aan je winkelmandje.", { exact: true })
      .count()),
  );
  await change(() => {
    fixture.sample.rejectWrite = false;
  });
  await btn("Vermeerder").click();
  await btn("In winkelwagen").click();
  await wait(() =>
    fixture.sample.tables.cart_items.some(
      (r) => r.product_id === "p0" && r.quantity === 2,
    ),
  );
  verify(
    "changed price and rejected write show no success, confirmed update adds two",
  );
  await route("cart");
  await title("Winkelmandje").waitFor();
  await tid("cart-subtotal").waitFor();
  assert.match(await tid("cart-subtotal").innerText(), /27,60/);
  await shot("cart-" + width);
  await btn("Verwijder Artikel niet meer beschikbaar").click();
  await btn("Verwijder Artikel niet meer beschikbaar").waitFor({
    state: "detached",
  });
  await change(() => {
    fixture.sample.tables.cart_items.find(
      (e) => e.product_id === "p0",
    ).quantity = 4;
  });
  await btn("Verhoog aantal Beker").click();
  await wait(() =>
    document.querySelector("main").textContent.includes("55,20"),
  );
  assert.ok(await btn("Verhoog aantal Beker").isDisabled());
  await btn("Verminder aantal Beker").click();
  await wait(() =>
    document.querySelector("main").textContent.includes("41,40"),
  );
  await change(() => fixture.sample.account("buyer-b"));
  await page.getByRole("link", { name: "Vaas", exact: true }).waitFor();
  assert.equal(await btn("Verwijder Beker").count(), 0);
  await change(() => fixture.sample.account(null));
  await page.getByText("Log in om je winkelmandje te bekijken.").waitFor();
  assert.equal(await tid("cart-subtotal").count(), 0);
  assert.ok(
    await change(() =>
      fixture.sample.log
        .filter((r) => ["cart_items", "wishlist_items"].includes(r.name))
        .every((r) => r.hasScope),
    ),
  );
  verify("unavailable row, stale quantity, other account and sign out");
}
async function switchAccount() {
  await begin(1440);
  const second = () => page.getByRole("link", { name: "Vaas", exact: true });
  await change(() => {
    fixture.sample.hold = {
      name: "cart_items",
      user: "buyer-a",
      fields: "id,quantity,products",
    };
  });
  await route("cart");
  await wait(() => !!fixture.sample.release);
  await change(() => fixture.sample.account("buyer-b"));
  await second().waitFor();
  await change(() => fixture.sample.release());
  await shot("switched-cart");
  assert.equal(await btn("Verwijder Artikel niet meer beschikbaar").count(), 0);
  assert.match(await tid("cart-subtotal").innerText(), /13,25/);
  await change(() => {
    fixture.sample.hold = {
      name: "wishlist_items",
      user: "buyer-b",
      fields: "product_id,products",
    };
  });
  await route("saved");
  await wait(() => !!fixture.sample.release);
  await change(() => fixture.sample.account("buyer-a"));
  const saved = btn("Verwijder uit verlanglijstje · Vaas");
  await saved.waitFor();
  await change(() => fixture.sample.release());
  await shot("switched-saved");
  assert.equal(await btn("Verwijder uit verlanglijstje · Lepel").count(), 0);
  assert.ok(await saved.isVisible());
  verify("late cart and saved results never replace the second buyer's lists");
  await route("product");
  await title("Beker").waitFor();
  await change(() => {
    fixture.sample.hold = {
      name: "cart_items",
      user: "buyer-a",
      fields: "id,quantity",
    };
  });
  await btn("In winkelwagen").click();
  await wait(() => !!fixture.sample.release);
  await change(() => fixture.sample.account("buyer-b"));
  await btn("Verwijder uit verlanglijstje · Lepel").waitFor();
  await change(() => fixture.sample.release());
  await wait(() =>
    Array.from(document.querySelectorAll("button")).some(
      (el) => !el.disabled && el.textContent.includes("In winkelwagen"),
    ),
  );
  await shot("switched-product");
  assert.deepEqual(
    await change(() => fixture.sample.log.filter((e) => e.method !== "read")),
    [],
  );
  assert.equal(
    await page.getByText(/wijziging kon niet|Toegevoegd aan je/).count(),
    0,
  );
  verify("no delayed add or result message survives a buyer switch");
}
async function backwardsClock() {
  await begin(390, true);
  await change(() => {
    fixture.sample.clipTTL = 65000;
  });
  await route("videos");
  await title("BORVAT Reels").waitFor();
  const link = page.getByRole("link", { name: "Aanbod bekijken" });
  await link.waitFor();
  await change(() => {
    fixture.sample.hold = {
      name: "offer_inventory_public",
      fields: "commerce_seller_id",
      user: "buyer-a",
    };
  });
  await page.clock.fastForward(61000);
  await wait(() => !!fixture.sample.release);
  const started = await change(() => Date.now());
  await page.clock.setSystemTime(new Date(started - 7000));
  await page.clock.fastForward(5000);
  assert.ok(
    (await change(() => Date.now())) < started,
    "the test time must still precede the previous reading",
  );
  await link.waitFor({ state: "detached" });
  assert.equal(await page.locator("main video").count(), 0);
  await change(() => fixture.sample.release());
  await page.clock.fastForward(1000);
  assert.equal(
    await link.count(),
    0,
    "a delayed refresh must not restore expired media",
  );
  verify(
    "a backwards wall-clock change cannot extend playing rights or restore the offer after a slow stock update",
  );
}
async function refreshStock() {
  await begin(390, true);
  await change(() => {
    fixture.sample.clipTTL = 90000;
  });
  await route("videos");
  await title("BORVAT Reels").waitFor();
  const link = page.getByRole("link", { name: "Aanbod bekijken" });
  await link.waitFor();
  await change(() => {
    fixture.lastVideo = document.querySelector("main video");
    fixture.sample.hold = {
      name: "offer_inventory_public",
      fields: "commerce_seller_id",
      user: "buyer-a",
    };
  });
  await page.clock.fastForward(61000);
  await wait(() => !!fixture.sample.release);
  assert.ok(
    await change(
      () => document.querySelector("main video") === fixture.lastVideo,
    ),
  );
  await change(() => fixture.sample.release());
  await link.waitFor();
  assert.ok(
    await change(
      () => document.querySelector("main video") === fixture.lastVideo,
    ),
  );
  const elapsed = await change(() => [Date.now(), performance.now()]);
  await page.clock.fastForward(31000);
  const advanced = await change(() => [Date.now(), performance.now()]);
  assert.deepEqual(
    advanced.map((v, i) => v - elapsed[i]),
    [31000, 31000],
    "the two clocks must advance by the requested duration",
  );
  await link.waitFor({ state: "detached" });
  assert.equal(await page.locator("main video").count(), 0);
  verify("stock refresh preserves the player and expiry removes the offer");
  await route("cart");
  await title("Winkelmandje").waitFor();
  await route("videos");
  await title("BORVAT Reels").waitFor();
  await link.waitFor();
  await change(() => {
    fixture.sample.tables.offer_inventory_public[0].available_quantity = 0;
  });
  await page.clock.fastForward(61000);
  await link.waitFor({ state: "detached" });
  verify("stock exhaustion removes a clip from an open feed");
}
async function clips(width) {
  await begin(width);
  await route("videos");
  await title("BORVAT Reels").waitFor();
  const link = page.getByRole("link", { name: "Aanbod bekijken" });
  await link.waitFor();
  assert.equal(
    await link.getAttribute("href"),
    "/product/p0?offer=o1&reel=video1",
  );
  const playback = await page.locator("main video").evaluate(async (player) => {
    player.muted = true;
    await player.play();
    const dimensions = [player.videoWidth, player.videoHeight];
    player.pause();
    return dimensions;
  });
  assert.deepEqual(playback, [360, 640]);
  verify("silent test pattern played on the scoped video card");
  await shot("videos-" + width);
  await route("product", "p0", { offer: "o1", reel: "video1" });
  await tid("linked-product").getByText(/Blauw/).waitFor();
  assert.equal(await btn("In winkelwagen").count(), 0);
  await shot("linked-" + width);
  await change(() => {
    fixture.sample.tables.offer_inventory_public[0].pack_quantity = 1;
  });
  await route("videos");
  await page.getByText(/geen video.s met een bevestigd aanbod/).waitFor();
  await route("product", "p0", { offer: "o1", reel: "video1" });
  await tid("linked-product")
    .getByText(/niets aan je winkelmandje/)
    .waitFor();
  await change(() => {
    fixture.sample.failReads = "offer_inventory_public";
  });
  await route("videos");
  await title("BORVAT Reels").waitFor();
  await wait(
    () => !document.querySelector("main").textContent.includes("controleren…"),
  );
  assert.equal(await link.count(), 0);
  verify("public video, exact product link and stock becoming unavailable");
  await change(() => {
    fixture.sample.failReads = "";
    fixture.sample.tables.offer_inventory_public[0].pack_quantity = 2;
  });
  await route("seller", "seller-a");
  await tid("borvat-trust-badge").waitFor();
  await shot("seller-" + width);
  await route("badge", "seller-a");
  await tid("borvat-trust-badge").waitFor();
  await route("badge", "seller-b");
  await tid("borvat-trust-badge").waitFor({ state: "detached" });
  await change(() => {
    fixture.sample.tables.seller_trust_badge_public[0].expires_at = new Date(
      Date.now() + 1600,
    ).toISOString();
  });
  await route("badge", "seller-a");
  await tid("borvat-trust-badge").waitFor();
  await tid("borvat-trust-badge").waitFor({ state: "detached" });
  verify("trust switches owner and expires while the page stays open");
  await change(() => fixture.sample.account("seller-a"));
  await route("editor");
  const menu = tid("clip-selection");
  await menu.waitFor();
  assert.equal(await menu.locator("option").count(), 3);
  await menu.selectOption("o1");
  await tid("clip-preview").waitFor();
  await shot("editor-" + width);
  for (const lang of ["nl", "fr", "de", "en", "ar"]) {
    await tid("preview-language").selectOption(lang);
    await tid("clip-preview")
      .locator("p[lang=" + lang + "]")
      .first()
      .waitFor();
    assert.equal(
      await tid("vip-generate-reels").count(),
      Number(lang === "ar"),
    );
  }
  assert.ok(await tid("vip-generate-reels").isDisabled());
  await tid("clip-preview").getByRole("button").first().click();
  assert.match(await page.locator("textarea").inputValue(), /Beker/);
  await page.locator('input[type="file"]').setInputFiles({
    name: "test.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("sample"),
  });
  await page.getByText(/Controleer het bestandstype/).waitFor();
  await menu.selectOption("o2");
  assert.equal(await page.locator("textarea").inputValue(), "");
  assert.equal(await tid("preview-language").inputValue(), "nl");
  await change(() => fixture.sample.account("seller-b"));
  await page.getByText(/Je account is gewijzigd/).waitFor();
  assert.equal(await menu.count(), 0);
  verify(
    "authenticated approvals, scripts, attachment reset and seller account change",
  );
}
import { enrollment } from "./intake-browser.mjs";
import { catalogue } from "./browse-browser.mjs";
const clockOnly = process.argv.slice(2).join(" ") === "--clip-clock";
const catalogueOnly = process.argv.slice(2).join(" ") === "--catalogue-only";
const intakeOnly = process.argv.slice(2).join(" ") === "--intake-only";
try {
  if (clockOnly) {
    for (let i = 0; i < 3; i++) await refreshStock();
    await backwardsClock();
  }
  if (!clockOnly && !intakeOnly)
    for (const width of [1440, 390, 320])
      await catalogue(width, {
        begin,
        route,
        shot,
        btn,
        verify,
        change,
        wait,
        page: () => page,
      });
  if (!clockOnly && !catalogueOnly) {
    for (const [width, market] of [
      [390, "NL"],
      [1440, "DE"],
      [320, "BE"],
      [390, "FR"],
    ])
      await enrollment(width, market, {
        begin,
        route,
        shot,
        btn,
        verify,
        change,
        wait,
        page: () => page,
      });
  }
  if (!clockOnly && !catalogueOnly && !intakeOnly) {
    for (const width of [390, 1440]) await operations(width);
    for (const width of [390, 1440]) await listings(width);
    for (const width of [390, 1440]) await storefront(width);
    for (const width of [390, 1440]) await proposals(width);
    for (const width of [390, 1440]) await profit(width);
    for (const width of [390, 1440]) await authAndConsent(width);
    for (const width of [390, 1440]) await ordersAndProfile(width);
    for (const width of [320, 390, 1440]) await photos(width);
    await refreshStock();
    await backwardsClock();
    await switchAccount();
    for (const width of [390, 1440]) {
      await shopping(width);
      await clips(width);
    }
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  assert.ok(
    axe.every((x) => !x.gaps.length && x.content <= x.viewport + 1),
    "Layout and accessibility checks",
  );
  passed = true;
} finally {
  if (!passed && page)
    await page.screenshot({ path: join(out, "failure.jpg") }).catch(() => {});
  const hashes = Object.fromEntries(
    [...files].map(([key, [data]]) => [
      key,
      createHash("sha256").update(data).digest("hex"),
    ]),
  );
  hashes.pattern = createHash("sha256").update(video).digest("hex");
  await writeFile(
    join(out, "route.json"),
    JSON.stringify(
      {
        engine,
        version: browser.version(),
        scope: clockOnly
          ? "clip-clock"
          : catalogueOnly
            ? "catalogue"
            : intakeOnly
              ? "intake"
              : "complete",
        hashes,
        checks,
        axe,
        errors,
        requests,
        localImages: localBlobs.length,
        passed,
      },
      null,
      2,
    ),
  );
  await browser.close();
}
