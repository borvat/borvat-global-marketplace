/** The service estimate never changes the signed issuer, prior document,
 * customer receipt or merchant forecast. Use the same test for both builds. */
import assert from "node:assert/strict";
export async function inspectInvoiceWeek(p, options = {}) {
  const el = (id) => p.getByTestId(id);
  const number = async (key) => {
    const value = await el(key).innerText();
    assert.ok(value.includes("€"), key + " " + value);
    return Number(
      value
        .replace(/[٠-٩]/gu, (d) => String(d.charCodeAt(0) - 1632))
        .replace(/\D/g, ""),
    );
  };
  await el("invoice-usage").waitFor();
  assert.equal(await el("invoice-week").inputValue(), "2026-11-23");
  assert.equal(await el("invoice-count").innerText(), "20");
  assert.equal(await number("invoice-estimate"), 70);
  assert.equal(await number("invoice-next"), 7);
  const toggle = el("invoice-rates").locator("summary");
  await toggle.focus();
  await p.keyboard.press("Enter");
  await el("invoice-try").waitFor();
  const tiers = el("invoice-rates").locator("tbody tr");
  assert.equal(await tiers.count(), 6);
  assert.deepEqual(await tiers.locator("td:nth-child(3)").allInnerTexts(), [
    "10",
    "10",
    "0",
    "0",
    "0",
    "0",
  ]);
  if (options.full) {
    for (const [text, fee] of [
      ["0", 0],
      ["10", 0],
      ["11", 7],
      ["25", 105],
      ["26", 110],
      ["125", 605],
      ["126", 609],
      ["250", 1105],
      ["251", 1108],
      ["1000", 3355],
      ["١٠٠١", 3357],
    ]) {
      await el("invoice-try").fill(text);
      assert.equal(await number("invoice-example"), fee);
      assert.equal(await number("invoice-estimate"), 70);
    }
    for (const bad of ["-2", "1.5", "21a", "1000001"]) {
      await el("invoice-try").fill(bad);
      assert.equal(
        await el("invoice-try").getAttribute("aria-invalid"),
        "true",
      );
      assert.equal(await el("invoice-example").count(), 0);
    }
    await el("invoice-week").selectOption("2026-11-16");
    assert.equal(await el("invoice-count").innerText(), "1");
    assert.equal(await number("invoice-estimate"), 0);
    assert.equal(await el("invoice-try").inputValue(), "");
    await el("invoice-week").selectOption("2026-12-14");
    assert.equal(await el("invoice-count").innerText(), "0");
    assert.equal(await number("invoice-estimate"), 0);
    await el("invoice-week").selectOption("2026-11-23");
  }
  await el("invoice-try").fill(options.ar ? "١٠٠١" : "1001");
  assert.equal(await number("invoice-example"), 3357);
  assert.equal(await number("invoice-estimate"), 70);
  assert.equal(await el("issuer-save").count(), 0);
  assert.ok(
    await el("invoice-usage").evaluate(
      (e) => e.scrollWidth <= e.clientWidth + 1,
    ),
  );
  await el("invoice-usage").evaluate((e) =>
    e.scrollIntoView({ block: "start" }),
  );
}
