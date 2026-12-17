import assert from "node:assert/strict";
import test from "node:test";
import { formatPrice, moderationReasons, wrapText } from "./vip-render-worker.mjs";

test("vip render worker formats price and wraps approved copy", () => {
  assert.equal(formatPrice(2995), "€29.95");
  assert.deepEqual(wrapText("شوف المنتج على بورفات", 10), ["شوف المنتج", "على بورفات"]);
});

test("vip render moderation rejects external contact and missing rights", () => {
  assert.deepEqual(
    moderationReasons({
      title: "منتج معتمد",
      caption: "ميزة معتمدة. شوف المنتج على بورفات.",
      script: "منتج معتمد. شوف المنتج على بورفات.",
      rightsConsent: true,
    }),
    [],
  );
  assert.ok(
    moderationReasons({
      title: "منتج",
      caption: "تواصل واتساب https://example.com",
      script: "",
      rightsConsent: false,
    }).includes("external_contact_forbidden"),
  );
});
