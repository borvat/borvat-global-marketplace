/** A buyer carries exactly one file from the offline shop to a fresh lab profile. */
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { cents } from "./delivery-browser.mjs";

const sha = (body) => createHash("sha256").update(body).digest("hex");
export async function crossBrowserList({ tab, origin, pass, out, shot }) {
  const from = await tab(1440);
  await from.context().setOffline(true);
  const portable = await readFile("apps/marketplace/dist/BORVAT-Demo.html");
  const address = origin + "/offline.html";
  const calls = [];
  await from.route("**/*", (route) => {
    const request = route.request();
    if (
      request.isNavigationRequest() &&
      request.url().split("#")[0] === address
    )
      return route.fulfill({ body: portable, contentType: "text/html" });
    calls.push(request.resourceType());
    return route.abort();
  });
  await from.goto(address);
  const src = (id) => from.getByTestId(id);
  assert.equal(await src("country-select").inputValue(), "NL");
  await src("studio-promo").click();
  await src("studio-scene-play").click();
  for (const id of ["022", "021"]) await src("studio-pin-prd_" + id).click();
  const before = await cents(from, "studio-total");
  assert.equal(before, 4585);
  // The portable file has a fixed inline script hash. Install the local accessibility
  // tool through Playwright's evaluation context before the common screen check.
  await from.evaluate(await readFile(process.env.AXE_MODULE, "utf8"));
  await shot(from, "nl-NL-list-source");
  await src("studio-save").click();
  await src("list-name").fill("Privé 714");
  await src("list-budget").fill("47");
  await src("list-save").click();
  await src("studio-saved").getByRole("link").click();
  await src("list-download").click();
  await shot(from, "nl-NL-list-export");
  const done = from.waitForEvent("download");
  await src("list-download-confirm").click();
  const file = await done;
  assert.equal(file.suggestedFilename(), "BORVAT-list.json");
  const bytes = await readFile(await file.path());
  assert.deepEqual(JSON.parse(bytes), {
    version: "borvat.shopping-list.v1",
    lines: [22, 21].map((n) => ({
      offerId: "demo-offer-" + n,
      productId: "prd_0" + n,
      skuId: "sku-prd_0" + n,
      sellerId: n === 22 ? "demo-b" : "demo-a",
      packQuantity: 1,
      quantity: 1,
    })),
  });
  const path = join(out, "BORVAT-list.json");
  await writeFile(path, bytes);
  assert.deepEqual(calls, []);
  pass(
    "The Dutch buyer saved two toys at EUR 45.85. A 47 euro budget, private name, country, prices and identifiers of the local list stayed out of the downloaded file.",
  );
  const to = await tab(390);
  assert.notEqual(from.context(), to.context());
  const recipient = (id) => to.getByTestId(id);
  to.on("request", (r) => {
    const s = (r.postData() ?? "") + " " + decodeURIComponent(r.url());
    if (
      /Privé 714|borvat.shopping-list|BORVAT-list.json|budgetCents|Surprise 715/.test(
        s,
      )
    )
      calls.push("unexpected file data");
  });
  await to.goto(origin + "/discover?country=BE&lang=fr&view=lists");
  await recipient("list-upload").click();
  await recipient("list-file").setInputFiles(path);
  const after = await cents(to, "file-total");
  assert.equal(after, 5080);
  assert.equal(
    await to.evaluate(() => localStorage.getItem("borvat.connected.lists.v1")),
    null,
  );
  await shot(to, "fr-BE-list-preview");
  await recipient("file-next").click();
  assert.equal(await recipient("list-name").inputValue(), "");
  assert.equal(await recipient("list-budget").inputValue(), "");
  await recipient("list-name").fill("Surprise 715");
  await recipient("list-budget").fill("47");
  await recipient("list-save").click();
  await to.locator('[data-testid="list-balance"][data-cents="-380"]').waitFor();
  await recipient("list-cost").evaluate((el) =>
    el.scrollIntoView({ block: "center" }),
  );
  await shot(to, "fr-BE-list-new-budget");
  await recipient("nav-cart").click();
  await recipient("empty-cart").waitFor();
  await recipient("footer-lists").click();
  await recipient("list-add").click();
  await recipient("list-added").getByRole("link").click();
  assert.equal(await cents(to, "cart-separate-total"), after);
  const quotes = [];
  for (const [id, amount] of [
    ["demo-b", 2290],
    ["demo-a", 2790],
  ]) {
    await recipient("checkout-seller-" + id).click();
    await recipient("quote-ready").waitFor();
    const quoted = await cents(to, "checkout-total");
    assert.equal(quoted, amount);
    quotes.push({ id, quoted });
    await recipient("nav-cart").click();
    await recipient("cart-separate-total").waitFor();
  }
  assert.deepEqual(calls, []);
  assert.equal(
    quotes.reduce((s, q) => s + q.quoted, 0),
    after,
  );
  assert.equal(
    await from.evaluate(
      () =>
        JSON.parse(localStorage.getItem("borvat.isolated.lists.v1"))[0]
          .budgetCents,
    ),
    4700,
  );
  pass(
    "A new French-speaking Belgian profile reviewed both exact variants at EUR 50.80. Neither the preview nor saving added an item to the basket. Two local quotes of EUR 22.90 and 27.90 agreed. No order was placed.",
  );
  return {
    portableSHA256: sha(portable),
    transferSHA256: sha(bytes),
    bytes: bytes.length,
    before,
    after,
    quotes,
  };
}
