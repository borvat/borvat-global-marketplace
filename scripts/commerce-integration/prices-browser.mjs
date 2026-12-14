import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const tid = (p, id) => p.getByTestId(id);
const cents = async (p, id) =>
  Number((await tid(p, id).innerText()).replace(/\D/g, ""));
const state = (p, s) =>
  p
    .locator('[data-testid="price-request-demo-b"][data-state="' + s + '"]')
    .waitFor();
const idle = async (p) => p.locator('main[aria-busy="false"]').waitFor();
const requestFile = async (p) => {
  const [download] = await Promise.all([
    p.waitForEvent("download"),
    tid(p, "price-template").click(),
  ]);
  assert.equal(download.suggestedFilename(), "BORVAT-TEST-prices.csv");
  const csv = await readFile(await download.path(), "utf8");
  assert.equal(csv.trim().split(/\r?\n/).length, 21);
  assert.ok(!csv.includes("demo-a"));
  assert.ok(csv.includes("shop:demo-b;"));
  return csv;
};
const upload = (p, csv) =>
  tid(p, "price-import").setInputFiles({
    name: "test.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
const enter = async (p) => {
  await tid(p, "price-new").waitFor();
  if (!(await tid(p, "price-editor").isVisible()))
    await tid(p, "price-new").click();
  await tid(p, "price-editor").waitFor();
};
export async function priceExercise({
  origin,
  tab,
  signIn,
  shot,
  pass,
  watch,
  out,
}) {
  const pot = "demo-offer-6-medium",
    item = "demo-offer-26",
    toy = "demo-offer-22";
  const picture = async (p, id, label) => {
    watch(p);
    await tid(p, id).evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot(p, label);
  };
  const catalog = async () => {
    const data = await (await fetch(origin + "/api/commerce/catalog")).json();
    assert.equal(data.offers.length, 35);
    assert.equal(JSON.stringify(data).includes("priceSheet"), false);
    return [pot, item, toy].map((id) => {
      const row = data.offers.find((o) => o.id === id);
      return [id, row.price, row.available];
    });
  };
  const baseline = await catalog();
  assert.deepEqual(
    baseline.map((x) => x[1]),
    [2995, 3295, 1795],
  );
  const client = await tab(390);
  for (const [product, offer] of [
    ["prd_026", item],
    ["prd_022", toy],
  ]) {
    await client.goto(
      origin + "/product/" + product + "?country=BE&lang=fr&offer=" + offer,
    );
    await tid(client, "add-to-cart-button").click();
    await tid(client, "add-to-cart-notice").waitFor();
  }
  await tid(client, "nav-cart").click();
  await tid(client, "cart-line-" + item).waitFor();
  assert.equal(await cents(client, "cart-total"), 5090);
  const seller = await signIn("demo-b", 390);
  const admin = await signIn("admin", 1440);
  const other = await signIn("demo-a", 390);
  watch(seller);
  await enter(seller);
  const old = await requestFile(seller);
  await picture(seller, "price-template", "nl-NL-template");
  await tid(seller, "price-search").fill("sku-prd_006-medium");
  await tid(seller, "price-entry-" + pot).fill("30,01");
  await tid(seller, "price-preview").click();
  await tid(seller, "price-submit").click();
  await state(seller, "propose");
  assert.deepEqual(await catalog(), baseline);
  await tid(seller, "price-withdraw").click();
  await state(seller, "withdraw");
  assert.deepEqual(await catalog(), baseline);
  await enter(seller);
  await upload(seller, old.replace("29,95;", "29,95;31,25"));
  await tid(seller, "price-file-error").waitFor();
  assert.match(await tid(seller, "price-file-error").innerText(), /Rij 2\b/);
  await picture(seller, "price-file-error", "nl-NL-stale-template");
  assert.equal(await tid(seller, "price-submit").count(), 0);
  const renewed = await requestFile(seller);
  await upload(seller, renewed.replace("29,95;", "29,95;31,25"));
  await tid(seller, "price-submit").click();
  await state(seller, "propose");
  watch(admin);
  await tid(admin, "operator-refresh").click();
  await state(admin, "propose");
  const accept = tid(admin, "price-accept-demo-b");
  assert.ok(await accept.isDisabled());
  await tid(admin, "price-reason-demo-b").selectOption("checkPack");
  await tid(admin, "price-decline-demo-b").click();
  await tid(admin, "price-request-demo-b").waitFor({ state: "detached" });
  assert.deepEqual(await catalog(), baseline);
  watch(seller);
  await tid(seller, "operator-refresh").click();
  await state(seller, "decline");
  assert.match(
    await tid(seller, "price-request-demo-b").innerText(),
    /verpakking/,
  );
  pass(
    "A seller withdraws one proposal and sees a row-specific stale template warning. The administrator returns the next proposal for a pack check. The three public offers stay at their original prices.",
  );
  await enter(seller);
  const template = await requestFile(seller);
  const changed = template
    .split("\r\n")
    .map((row) => {
      if (row.includes(";offer:" + pot + ";")) return row + "31,25";
      if (row.includes(";offer:" + item + ";")) return row + "30,95";
      return row;
    })
    .join("\r\n");
  await writeFile(join(out, "prices.csv"), template);
  await writeFile(join(out, "proposal.csv"), changed);
  await upload(seller, changed.replace("31,25", "31,225"));
  await tid(seller, "price-file-error").waitFor();
  assert.equal(await tid(seller, "price-submit").count(), 0);
  await upload(seller, changed);
  await tid(seller, "price-submit").waitFor();
  assert.equal(await tid(seller, "price-changes").locator("li").count(), 2);
  await picture(seller, "price-editor", "nl-NL-proposal");
  await tid(seller, "price-back").click();
  await tid(seller, "price-preview").click();
  assert.equal(await tid(seller, "price-changes").locator("li").count(), 2);
  await tid(seller, "price-submit").click();
  await state(seller, "propose");
  await tid(seller, "server-offers")
    .getByRole("searchbox")
    .fill("sku-prd_006-medium");
  await tid(seller, "server-offer-" + pot).waitFor();
  assert.equal(await tid(seller, "server-draft-" + pot).count(), 0);
  watch(other);
  await tid(other, "operator-refresh").click();
  await idle(other);
  assert.equal(await tid(other, "price-request-demo-b").count(), 0);
  assert.deepEqual(await catalog(), baseline);
  await client.reload();
  await tid(client, "cart-line-" + item).waitFor();
  assert.equal(await cents(client, "cart-total"), 5090);
  assert.equal(await tid(client, "price-impact").count(), 0);
  pass(
    "CSV proposals include only the shop's own active offers. One bad row prevents the entire preview. A correct pair can be reviewed and submitted without affecting the public 50.90 basket.",
  );
  const screens = [];
  for (const [country, lang, width] of [
    ["DE", "de", 320],
    ["FR", "fr", 390],
    ["BE", "nl", 768],
    ["BE", "fr", 390],
    ["NL", "en", 390],
    ["NL", "ar", 320],
  ]) {
    const locale = await tab(width, admin.context());
    watch(locale);
    await locale.goto(
      origin + "/workbench?country=" + country + "&lang=" + lang,
    );
    await state(locale, "propose");
    assert.equal(await locale.evaluate(() => innerWidth), width);
    screens.push({ country, lang, width });
    assert.equal(await tid(locale, "price-changes").locator("li").count(), 2);
    if (lang !== "nl")
      assert.ok(
        !(await tid(locale, "price-panel").innerText()).includes(
          "Prijsvoorstel",
        ),
      );
    await picture(
      locale,
      "price-request-demo-b",
      lang + "-" + country + "-price-review",
    );
    await locale.close();
  }
  watch(admin);
  await tid(admin, "operator-refresh").click();
  await state(admin, "propose");
  assert.ok(await accept.isDisabled());
  await tid(admin, "price-check-demo-b").check();
  assert.ok(await accept.isEnabled());
  await picture(admin, "price-panel", "nl-NL-price-review");
  await accept.click();
  await tid(admin, "price-request-demo-b").waitFor({ state: "detached" });
  const expected = baseline.map(([id, p, n]) => [
    id,
    id === pot ? 3125 : id === item ? 3095 : p,
    n,
  ]);
  assert.deepEqual(await catalog(), expected);
  watch(seller);
  await tid(seller, "operator-refresh").click();
  await state(seller, "approve");
  pass(
    "Two offer prices change together only after the independent review. Staff see both rows across four markets, both Belgian languages, English and Arabic.",
  );
  watch(client);
  await client.reload();
  const acceptChange = tid(client, "accept-price-" + item);
  await acceptChange.waitFor();
  await tid(client, "price-impact")
    .getByText(/moins chers/)
    .waitFor();
  for (const [id, n] of Object.entries({
    "before-items": 5090,
    "before-shipping": 0,
    "before-total": 5090,
    "after-items": 4890,
    "after-shipping": 495,
    "after-total": 5385,
  }))
    assert.equal(await cents(client, id), n);
  assert.ok(await tid(client, "cart-checkout-button").isDisabled());
  await picture(client, "price-impact", "fr-BE-price-impact");
  await acceptChange.click();
  assert.equal(await tid(client, "price-impact").count(), 0);
  assert.equal(await cents(client, "cart-total"), 5385);
  await tid(client, "cart-checkout-button").click();
  await tid(client, "quote-ready").waitFor();
  assert.equal(await cents(client, "checkout-total"), 5385);
  assert.deepEqual(await catalog(), expected);
  pass(
    "A 2.00 price decrease costs the buyer 2.95 more after standard shipping. Explicit reacceptance and the fresh server quote agree on 53.85. Stock did not change.",
  );
  return {
    screens,
    prices: { before: baseline, after: expected },
    basket: {
      before: 5090,
      items: 4890,
      standard: 495,
      after: 5385,
      currency: "EUR",
      reserved: false,
    },
  };
}
