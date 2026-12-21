import assert from "node:assert/strict";

/** An on-page read must not signal consent, submit an order or contact a third party. */
export async function inspectNotice(
  page,
  language,
  { portable = false, capture } = {},
) {
  const part = (id) => page.getByTestId("legal-guarantee-" + id);
  const open = part("open");
  const modal = part("dialog");
  await open.focus();
  await open.press("Enter");
  await modal.waitFor();
  const image = part("image");
  await image.evaluate((img) => img.decode());
  assert.deepEqual(
    await image.evaluate((img) => [img.naturalWidth, img.naturalHeight]),
    [1654, 2339],
  );
  const checkLink = async (lang) => {
    assert.equal(await image.getAttribute("lang"), lang);
    const src = await image.getAttribute("src");
    if (portable) assert.ok(src.startsWith("data:image/png;base64,"));
    else assert.equal(src, "/guarantees/eu-" + lang + ".png");
    const link = part("europe");
    assert.equal(
      await link.getAttribute("href"),
      "https://europa.eu/youreurope/citizens/consumers/shopping/guarantees-returns/index_" +
        lang +
        ".htm",
    );
    assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
    assert.equal(
      await modal.evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
      true,
    );
  };
  await checkLink(language);
  if (capture) await capture();
  await part("zoom").click();
  assert.ok(
    await image.evaluate((i) => i.clientWidth > i.parentElement.clientWidth),
  );
  await checkLink(language);
  const alternative = language === "de" ? "nl" : "de";
  await modal.locator('button[lang="' + alternative + '"]').click();
  await checkLink(alternative);
  await page.keyboard.press("Escape");
  await modal.waitFor({ state: "hidden" });
  await page.waitForFunction(
    () => document.activeElement?.dataset.testid === "legal-guarantee-open",
  );
  await open.click();
  await checkLink(language);
  await part("close").click();
  await modal.waitFor({ state: "hidden" });
}
