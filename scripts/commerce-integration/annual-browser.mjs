import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
const get = (page, id) => page.getByTestId("year-" + id);
export async function annualJourney({
  origin,
  tab,
  signIn,
  shot,
  pass,
  watch,
  out,
}) {
  async function open(page) {
    watch(page);
    await page.locator('main[aria-busy="false"]').waitFor();
    await get(page, "open").waitFor();
    assert.equal(await get(page, "panel").count(), 1);
    await get(page, "open").click();
    await get(page, "first").waitFor();
  }
  async function picture(page, name, id = "detail") {
    watch(page);
    await get(page, id).evaluate((el) =>
      el.scrollIntoView({ block: "center" }),
    );
    await shot(page, name);
  }
  async function exportYear(page, seller, edition) {
    watch(page);
    const result = page.waitForEvent("download", { timeout: 8000 });
    await get(page, "file-" + edition).click();
    const file = await result;
    const raw = await readFile(await file.path(), "utf8");
    const { digest, ...body } = JSON.parse(raw);
    assert.equal(body.submission, false);
    assert.equal(body.year, 2025);
    assert.equal(body.edition, edition);
    assert.equal(body.seller, seller);
    assert.equal(
      body.summary.sales,
      body.summary.quarters.reduce((n, q) => n + q.sales, 0),
    );
    assert.equal(
      body.summary.amountCents,
      body.summary.quarters.reduce((n, q) => n + q.amountCents, 0),
    );
    assert.equal(
      createHash("sha256").update(JSON.stringify(body)).digest("hex"),
      digest,
    );
    assert.equal(
      file.suggestedFilename(),
      ["BORVAT-TEST", seller, "2025", "v" + edition, digest.slice(0, 10)].join(
        "-",
      ) + ".json",
    );
    assert.doesNotMatch(
      raw,
      /address|phone|customer|buyer|liability|email|example-a-east/,
    );
    await writeFile(join(out, file.suggestedFilename()), raw);
    return { ...body, digest };
  }

  const a = await signIn("demo-a", 1280);
  await open(a);
  assert.equal(await get(a, "owner").innerText(), "demo-a");
  assert.equal(await get(a, "seller").count(), 0);
  assert.equal(await get(a, "first").getAttribute("data-threshold"), "true");
  assert.equal(await get(a, "second").getAttribute("data-threshold"), "false");
  assert.match(await get(a, "delta").innerText(), /0,01/);
  await picture(a, "nl-NL-year-first");
  await get(a, "quarters").click();
  await picture(a, "nl-NL-year-split", "split");
  for (let i = 0; i < 3; i++) {
    await a.getByTestId("operator-refresh").click();
    await a.locator('main[aria-busy="false"]').waitFor();
    assert.equal(await get(a, "panel").count(), 1);
    assert.equal(await a.getByTestId("sales-panel").count(), 1);
    assert.equal(await get(a, "split").isVisible(), true);
  }
  const original = await exportYear(a, "demo-a", 1);
  const corrected = await exportYear(a, "demo-a", 2);
  assert.equal(corrected.replaces, original.digest);
  assert.equal(corrected.changed.length, 1);
  assert.equal(corrected.changed[0].before.quarter, 4);
  assert.deepEqual(
    [
      original.summary.sales,
      original.summary.amountCents,
      corrected.summary.sales,
      corrected.summary.amountCents,
    ],
    [29, 200000, 29, 200001],
  );
  pass(
    "A shop with two fictional outlets downloads its original and the linked one-cent replacement. Only quarter four changes. Its 29 sales are counted once.",
  );
  const b = await signIn("demo-b", 390);
  await open(b);
  assert.equal(await get(b, "owner").innerText(), "demo-b");
  assert.equal(await get(b, "file-2").count(), 0);
  assert.equal(await get(b, "second").count(), 0);
  await picture(b, "nl-NL-year-second");
  const second = await exportYear(b, "demo-b", 1);
  assert.deepEqual(
    [
      second.summary.sales,
      second.summary.amountCents,
      second.summary.goodsThresholdMet,
    ],
    [30, 100, false],
  );
  const invited = await signIn("demo-c", 390);
  await invited.locator('main[aria-busy="false"]').waitFor();
  assert.equal(await get(invited, "panel").count(), 0);
  pass(
    "A different shop sees only the 30 sales totalling EUR 1, with no correction. The invited seller has no annual example.",
  );
  const admin = await signIn("admin", 1280);
  await open(admin);
  assert.deepEqual(
    await get(admin, "seller").locator("option").allTextContents(),
    ["demo-a", "demo-b", "sample-c", "sample-d"],
  );
  await get(admin, "seller").selectOption("sample-c");
  assert.equal(
    await get(admin, "first").getAttribute("data-threshold"),
    "false",
  );
  assert.equal(
    await get(admin, "second").getAttribute("data-threshold"),
    "true",
  );
  const c = await exportYear(admin, "sample-c", 2);
  assert.equal(c.summary.sales, 1);
  assert.equal(c.changed[0].before.amountCents, 200001);
  assert.equal(c.summary.amountCents, 200000);
  await get(admin, "seller").selectOption("sample-d");
  assert.match(
    await get(admin, "other").innerText(),
    /aparte voorbeelduitzondering/,
  );
  assert.equal(
    await get(admin, "first").getAttribute("data-threshold"),
    "false",
  );
  assert.equal(await get(admin, "file-2").count(), 0);
  await picture(admin, "nl-NL-year-other");
  pass(
    "A correction from EUR 2,000.01 to EUR 2,000 reverses the annual result for one activity. A separately stipulated exclusion does not change either numeric test.",
  );
  const views = [];
  for (const [country, lang, width, label] of [
    ["DE", "de", 320, "Jahresübersicht"],
    ["BE", "fr", 418, "Bilan annuel"],
    ["BE", "nl", 768, "Jaaroverzicht"],
    ["FR", "fr", 1280, "Bilan annuel"],
    ["NL", "en", 390, "Annual test sales"],
    ["NL", "ar", 320, "ملخّص مبيعات"],
  ]) {
    const page = await tab(width, admin.context());
    await page.goto(origin + "/workbench?country=" + country + "&lang=" + lang);
    await open(page);
    assert.ok((await get(page, "open").innerText()).includes(label));
    await get(page, "seller").selectOption("sample-c");
    assert.equal(
      await get(page, "second").getAttribute("data-threshold"),
      "true",
    );
    await picture(page, lang + "-" + country + "-year-correction");
    if (lang === "fr" && country === "BE") {
      await get(page, "quarters").click();
      await picture(page, "fr-BE-year-quarters", "split");
    }
    views.push({ country, lang, width });
    await page.close();
  }
  await a.reload();
  await open(a);
  assert.deepEqual(await exportYear(a, "demo-a", 2), corrected);
  pass(
    "A reload produces the identical scoped replacement. Staff can review quarterly details in all four destinations, both Belgian languages, English and optional Arabic.",
  );
  return { views, original: original.digest, correction: corrected.digest };
}
