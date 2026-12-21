import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { listingLabels } from "../src/lib/catalog/store-listing";
import {
  isGaranEligible,
  LEGAL_GUARANTEE_NOTICE_NL,
  type ProducerGuaranteeEvidence,
} from "../src/lib/catalog/legal-guarantee";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

const complete: ProducerGuaranteeEvidence = {
  durationYears: 3,
  freeOfCharge: true,
  coversWholeProduct: true,
  evidenceReference: "producer-guarantee-doc-001",
};

test("legal guarantee notice states at least two years and renders on the product page", () => {
  assert.match(LEGAL_GUARANTEE_NOTICE_NL.title, /minimaal 2 jaar/);
  assert.match(LEGAL_GUARANTEE_NOTICE_NL.body, /minimaal twee jaar/);

  const product = read("../src/routes/product.$id.tsx");
  assert.match(product, /LegalGuaranteeNotice/);
  // Notice sits before the quantity/cart controls (before contracting).
  const before = product.indexOf("<LegalGuaranteeNotice");
  assert.ok(
    before > 0 && before < product.indexOf("ui.quantity") && before < product.indexOf("ui.basket"),
  );
  assert.equal(listingLabels.nl.basket, "In winkelwagen");
  assert.match(
    product,
    /<LegalGuaranteeNotice\s+[^>]*country=\{market.country\}\s+language=\{market.language\}/,
  );

  const component = read("../src/components/legal-guarantee-notice.tsx");
  assert.match(component, /LEGAL_GUARANTEE_NOTICE_NL\.title/);
  assert.match(component, /isGaranEligible\(producerGuarantee\)/);
});

test("no evidence means no GARAN label", () => {
  assert.equal(isGaranEligible(undefined), false);
  assert.equal(isGaranEligible(null), false);
});

test("partial evidence means no GARAN label", () => {
  // Exactly two years is the legal minimum, not a GARAN durability guarantee.
  assert.equal(isGaranEligible({ ...complete, durationYears: 2 }), false);
  // Paid producer guarantee does not qualify.
  assert.equal(isGaranEligible({ ...complete, freeOfCharge: false }), false);
  // Partial coverage does not qualify.
  assert.equal(isGaranEligible({ ...complete, coversWholeProduct: false }), false);
  // Unproven claim without an evidence reference does not qualify.
  assert.equal(isGaranEligible({ ...complete, evidenceReference: "  " }), false);
  assert.equal(isGaranEligible({ ...complete, durationYears: Number.NaN }), false);
});

test("complete evidence over two years, free, whole product shows GARAN", () => {
  assert.equal(isGaranEligible(complete), true);
  assert.equal(isGaranEligible({ ...complete, durationYears: 5 }), true);
});
