import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const id = (page, test) => page.getByTestId("sales-" + test);
const number = (page, field) => id(page, field).getAttribute("data-cents");

export async function inspectSales(page, { order, after, shot, out }) {
  const item = (k) => id(page, k);
  await item("open").click();
  await item("result").waitFor();
  assert.equal(await item("seller").count(), 0);
  assert.equal(await item("row").count(), 1);
  assert.equal(await item("row").getAttribute("data-state"), "matched");
  assert.equal(await number(page, "invoiceCents"), "3490");
  assert.equal(await number(page, "creditCents"), after ? "3490" : "0");
  assert.equal(await number(page, "residualCents"), after ? "0" : "3190");
  const label = after ? "nl-NL-sales-adjusted" : "nl-NL-sales";
  await item("result").evaluate((el) => el.scrollIntoView({ block: "start" }));
  await shot(page, label);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    item("download").click(),
  ]);
  const bytes = await readFile(await download.path());
  const raw = bytes.toString("utf8");
  assert.ok(raw.startsWith("\uFEFFscope;"));
  assert.doesNotMatch(
    raw,
    /@|email|address|postcode|postal|street|phone|firstName|lastName|operator|payment|demo-a|invoice[-_]?reference|provider[-_]?refund|\buser:/i,
  );
  const lines = raw
    .slice(1)
    .trimEnd()
    .split("\r\n")
    .map((line) => line.split(";"));
  assert.equal(lines.length, 2);
  const [header, data] = lines;
  assert.equal(header.length, data.length);
  const row = Object.fromEntries(header.map((k, i) => [k, data[i]]));
  assert.equal(row.scope, "TEST_ONLY");
  assert.equal(row.seller, "demo-b");
  assert.equal(row.destination, "BE");
  assert.equal(row.order_id, order);
  assert.equal(row.state, "matched");
  assert.equal(row.invoice_cents, "3490");
  assert.equal(row.credit_cents, after ? "3490" : "0");
  assert.equal(row.net_fee_cents, after ? "0" : "300");
  assert.equal(row.example_remainder_cents, after ? "0" : "3190");
  await writeFile(join(out, label + ".csv"), bytes);
  if (!after) {
    await item("country").selectOption("DE");
    assert.equal(
      await item("download").count(),
      0,
      "discard the old export immediately",
    );
    await item("run").click();
    await item("empty").waitFor();
    assert.equal(await item("download").count(), 0);
    await item("from").fill("2010-01-01");
    await item("dates-error").waitFor();
    assert.ok(await item("run").isDisabled());
    await item("month").click();
    await item("country").selectOption("BE");
    await item("run").click();
    await item("row").waitFor();
    assert.equal(await number(page, "invoiceCents"), "3490");
  }
  await item("open").click();
  return row.revision;
}

export async function adminSales(page, { order, shot }) {
  const item = (k) => id(page, k);
  await item("open").click();
  await item("seller").selectOption("demo-a");
  await item("run").click();
  await item("empty").waitFor();
  await item("seller").selectOption("demo-b");
  await item("run").click();
  await item("result").waitFor();
  assert.equal(await item("row").count(), 2);
  assert.equal(await item("count-pending").innerText(), "1");
  assert.equal(await item("count-matched").innerText(), "1");
  assert.equal(await number(page, "invoiceCents"), "3490");
  assert.equal(await number(page, "residualCents"), "0");
  await item("panel").evaluate((el) => el.scrollIntoView({ block: "start" }));
  await shot(page, "nl-NL-sales-admin");
  await item("status").selectOption("pending");
  assert.equal(await item("row").count(), 1);
  assert.equal(await item("row").locator("dl").count(), 0);
  await item("status").selectOption("matched");
  await item("go-" + order).click();
  const filter = page.getByTestId("order-number");
  await page.waitForFunction(
    (value) =>
      document.querySelector('[data-testid="order-number"]')?.value === value,
    order,
  );
  assert.equal(await filter.inputValue(), order);
  assert.equal(await page.getByTestId("server-order").count(), 1);
  assert.equal(await page.getByTestId("server-order-id").innerText(), order);
  await item("open").click();
}
