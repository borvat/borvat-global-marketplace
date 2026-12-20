import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LegalGuaranteeNotice } from "../src/components/legal-guarantee-notice";
import { noticeFor, noticeImage } from "../src/lib/catalog/legal-guarantee";
import { COUNTRIES, LANGUAGES } from "../../../packages/markets/index.mjs";

const checksums = {
  nl: "5b154e76ecd3b38c60f0f3d895336dee8a437f3a2f62a4f827af48d0d2502a7d",
  de: "1a9a521cca675709ddf0ec341d9d3d40b18dfb47756754b29cbfe38a5d6027b8",
  fr: "ab882f710545493e2fcbf47f3fe2a509b8b6c093c4a864c92ffc8d9b4ea2bdb1",
};

test("the three full-colour files match the Commission archive and each link matches its QR", () => {
  for (const language of ["nl", "de", "fr"] as const) {
    const file = noticeImage(language);
    const bytes = readFileSync(new URL("../public" + file.path, import.meta.url));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), checksums[language]);
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20), bytes[25]], [1654, 2339, 2]);
    assert.equal(
      file.href,
      `https://europa.eu/youreurope/citizens/consumers/shopping/guarantees-returns/index_${language}.htm`,
    );
  }
});

test("each country has its own notice in all five interface languages", () => {
  for (const country of COUNTRIES) {
    for (const language of LANGUAGES) {
      const expected =
        country === "DE"
          ? "de"
          : country === "FR"
            ? "fr"
            : country === "BE" && (language === "de" || language === "fr")
              ? language
              : "nl";
      const result = noticeFor(country, language);
      assert.equal(result.official, expected);
      assert.equal(Boolean(result.localNote), country === "NL");
      const html = renderToStaticMarkup(
        createElement(LegalGuaranteeNotice, {
          language,
          country,
          productId: "example",
          producerGuarantee: {
            durationYears: 4,
            freeOfCharge: true,
            coversWholeProduct: true,
            evidenceReference: "unverified-reference",
          },
        }),
      );
      assert.ok(html.includes('aria-haspopup="dialog"'));
      assert.ok(html.includes(result.title));
      assert.ok(html.includes(result.open));
      assert.match(html, /type="button"/);
      assert.doesNotMatch(html, /GARAN\b|unverified-reference|<form|<script/);
    }
  }
  assert.match(noticeFor("NL", "nl").localNote, /geen vaste einddatum/);
  assert.match(noticeFor("FR", "fr").body, /livraison/);
  assert.match(noticeFor("DE", "de").body, /Lieferung/);
});
