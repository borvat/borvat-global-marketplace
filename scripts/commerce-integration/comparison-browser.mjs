/** Exercise real controls in the built shop. The choices are private to
 * this visit, the comparison never writes to a cart or changes a list. */
import assert from "node:assert/strict";
export async function comparisonJourney({
  page,
  origin,
  country,
  lang,
  shot,
  documentLoad = async (fn) => fn(),
}) {
  const test = (id) => page.getByTestId(id);
  const loc = (id) => test("compare-" + id);
  const width = page.viewportSize().width;
  const go = async (path, filters = "") => {
    await documentLoad(() =>
      page.goto(
        origin + path + "?country=" + country + "&lang=" + lang + filters,
      ),
    );
  };
  const open = async () => {
    await loc("open").click();
    await loc("table").waitFor();
    await loc("differences").waitFor();
  };
  const close = async () => {
    await page.keyboard.press("Escape");
    await loc("table").waitFor({ state: "hidden" });
  };
  const snap = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    const geometry = await loc("table").evaluate((el) => {
      const dialog = el.closest("dialog");
      return {
        width: dialog.clientWidth,
        needed: dialog.scrollWidth,
        cut: [...el.querySelectorAll("td,th,a")]
          .filter(
            (it) =>
              getComputedStyle(it).clipPath === "none" &&
              it.clientWidth &&
              it.scrollWidth > it.clientWidth + 1,
          )
          .map((it) => it.innerText.slice(0, 60)),
      };
    });
    assert.ok(geometry.needed <= geometry.width + 1, JSON.stringify(geometry));
    assert.deepEqual(geometry.cut, []);
    await shot("compare-" + name);
  };
  const before = await test("cart-count").allTextContents();
  await go("/discover", "&category=Tuin");
  const pot = "prd_006";
  await loc(pot).check();
  assert.ok(await loc("open").isDisabled());
  await loc("prd_008").check();
  await loc("prd_009").check();
  assert.ok(await loc("prd_007").isDisabled());
  await open();
  const total = loc("total-" + pot);
  await loc("date-" + pot).waitFor();
  assert.equal(await total.getAttribute("data-cents"), "3490");
  assert.equal(await total.getAttribute("data-shipping"), "495");
  assert.match(
    await loc("table").innerText(),
    lang === "ar" ? /30 سم/ : /30 cm/,
  );
  const mobile = width <= 700;
  assert.equal(
    await loc("table").getAttribute("data-columns"),
    mobile ? "2" : "3",
  );
  await snap("packs");
  if (mobile) {
    await loc("pair-2").click();
    assert.equal(await total.count(), 0);
    assert.equal(await loc("pair-2").getAttribute("aria-pressed"), "true");
    await loc("pair-1").click();
  }
  assert.equal(await loc("total-prd_009").getAttribute("data-cents"), "");
  assert.equal(await loc("date-prd_009").count(), 0);
  if (mobile) await loc("pair-0").click();
  await loc("choice-" + pot).selectOption("demo-offer-6");
  assert.equal(await total.getAttribute("data-cents"), "5900");
  assert.equal(await total.getAttribute("data-shipping"), "0");
  assert.match(
    await loc("table").innerText(),
    lang === "ar" ? /45 سم/ : /45 cm/,
  );
  await snap("size");

  await loc("link-" + pot).click();
  await test("buyer-sku-select").waitFor();
  assert.equal(await test("buyer-sku-select").inputValue(), "sku-prd_006");
  assert.match(
    await test("product-selected-variant").innerText(),
    lang === "ar" ? /45 سم/ : /45 cm/,
  );
  await page.goBack();
  await loc("tray").waitFor();
  await loc("drop-prd_009").click();
  assert.equal(await loc("prd_009").isChecked(), false);
  assert.equal(await loc("prd_007").isDisabled(), false);
  await open();
  assert.equal(await total.getAttribute("data-cents"), "5900");
  assert.equal(await loc("row-shipping").count(), 1);
  await loc("differences").focus();
  await page.keyboard.press("Space");
  assert.equal(await loc("differences").isChecked(), true);
  assert.equal(await loc("row-shipping").count(), 0);
  assert.equal(await loc("row-price").count(), 1);
  await snap("difference");
  await close();
  assert.equal(await page.getByRole("dialog").count(), 0);
  await loc("drop-prd_008").click();
  await loc("drop-prd_006").click();
  assert.equal(await loc("tray").count(), 0);
  const gift = "&view=gifts&interest=music";
  await go("/discover", gift + "&budget=70");
  await loc("prd_015").check();
  await loc("prd_017").check();
  await open();
  assert.equal(await loc("choice-prd_015").count(), 0);
  assert.equal(await loc("total-prd_015").getAttribute("data-cents"), "6995");
  const until = await loc("date-prd_015").getAttribute("data-to");
  assert.match(until, /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);
  await close();
  await go("/discover", gift + "&budget=73&until=" + until);
  await test("gift-date-prd_015").waitFor();
  assert.equal(await loc("tray").count(), 0);
  await loc("prd_015").check();
  await loc("prd_017").check();
  await open();
  await loc("choice-prd_015").selectOption("demo-offer-headphones-b");
  assert.equal(await loc("total-prd_015").getAttribute("data-cents"), "7295");
  assert.equal(await loc("date-prd_015").getAttribute("data-to"), until);
  const link = await loc("link-prd_015").getAttribute("href");
  const params = new URLSearchParams(link.slice(link.indexOf("?") + 1));
  assert.equal(params.get("offer"), "demo-offer-headphones-b");
  assert.equal(params.get("sku"), "sku-prd_015");
  assert.equal(params.get("budget"), "73");
  assert.equal(params.get("until"), until);
  await snap("offers");
  await close();
  await loc("drop-prd_015").click();
  await loc("drop-prd_017").click();
  assert.deepEqual(await test("cart-count").allTextContents(), before);
  await go("/");
  await test("gift-campaign").waitFor();
  return {
    slots: 3,
    mobile,
    diameters: [30, 45],
    onePack: [3490, 5900],
    giftCents: [6995, 7295],
    until,
  };
}
