import test from "node:test";
import assert from "node:assert/strict";
import { createDesk } from "../src/workflows.mjs";
import { matchesSample, samplePdf } from "../src/sample-document.mjs";
test("seller attachment rehearsal accepts only this test order and test shop's exact sample bytes", async () => {
  const desk = createDesk();
  const id = desk.orders[0].id;
  const data = samplePdf(desk, id);
  const file = new Blob([data]);
  assert.ok(await matchesSample(file, desk, id));
  assert.equal(await matchesSample(file, desk, desk.orders[1].id), false);
  assert.throws(() => samplePdf(createDesk("linde"), id), /invoiceExists/);
  const clone = data.slice();
  clone[144] ^= 16;
  assert.equal(await matchesSample(new Blob([clone]), desk, id), false);
  const other = {
    size: 12000000,
    arrayBuffer() {
      throw Error("must not read");
    },
  };
  assert.equal(await matchesSample(other, desk, id), false);
  const source = new TextDecoder().decode(data);
  assert.doesNotMatch(
    source,
    /javascript|mailto:|https?:|@|\/Launch|\/OpenAction/i,
  );
  assert.match(source, /NOT A VALID INVOICE/);
  const xref = Number(source.match(/startxref\n(\d+)/)[1]);
  assert.equal(source.indexOf("xref\n"), xref);
});
