import assert from "node:assert/strict";
export async function scanPacks(page) {
  const el = (id) => page.getByTestId(id);
  const scan = async (code) => {
    await el("pick-scan").fill(code);
    await el("pick-scan").press("Enter");
    assert.equal(await el("pick-scan").inputValue(), "");
    assert.equal(
      await el("pick-scan").evaluate((node) => node === document.activeElement),
      true,
    );
  };
  assert.equal(await el("pick-count").innerText(), "0 / 2");
  await scan("2098406000051");
  await el("pick-error").waitFor();
  assert.equal(await el("pick-count").innerText(), "0 / 2");
  await scan("2098406000050");
  assert.equal(await el("pick-error").count(), 0);
  assert.equal(await el("pick-count").innerText(), "1 / 2");
  await scan("02098406000050");
  await el("pick-complete").waitFor();
  assert.equal(await el("pick-count").innerText(), "2 / 2");
  assert.ok(await el("pick-more").isDisabled());
  await scan("sku-prd_025");
  await el("pick-error").waitFor();
  assert.equal(await el("pick-count").innerText(), "2 / 2");
  await el("pick-less").click();
  assert.equal(await el("pick-complete").count(), 0);
  await el("pick-less").click();
  assert.ok(await el("pick-less").isDisabled());
  await el("pick-more").click();
  await el("pick-scan").fill("sku-prd_025");
  await el("pick-add").click();
  await el("pick-complete").waitFor();
  assert.equal(await el("pick-row").count(), 1);
  assert.equal(await el("pick-units").innerText(), "2");
}
