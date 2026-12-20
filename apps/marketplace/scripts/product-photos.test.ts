import { test } from "node:test";
import assert from "node:assert/strict";
import { cataloguePhoto, cataloguePhotos } from "../src/lib/catalog/product-photos";

test("local photographs retain source order, cap the gallery and drop missing or repeated entries", () => {
  const a = "/demo/prd_001.jpg",
    b = "/images/products/mug-1.webp";
  assert.deepEqual(cataloguePhotos(a, [b, a, null, " ", b]), [a, b]);
  assert.deepEqual(cataloguePhotos(null, [b, b]), [b]);
  assert.deepEqual(cataloguePhotos(null, "a"), []);
  assert.equal(
    cataloguePhotos(
      null,
      Array.from({ length: 50 }, (_, i) => `/assets/photo-${i}.avif`),
    ).length,
    12,
  );
});
test("third-party, non-image, mixed and ambiguous references are not fetched", () => {
  const base = "https://project.example.invalid";
  const path = "/storage/v1/object/sign/product-images/seller-1/cup.jpg";
  const signed = base + path + "?token=sample";
  assert.equal(cataloguePhoto(signed, base), signed);
  assert.equal(
    cataloguePhoto(base + path.replace("/sign/", "/public/"), base),
    base + path.replace("/sign/", "/public/"),
  );
  for (const raw of [
    null,
    false,
    1,
    {},
    base + "/storage/v1/object/sign/private/a/b.jpg",
    base + "/demo/a.jpg",
    "https://another.invalid" + path,
    "//example.invalid/a.jpg",
    "/demo/../demo/a.jpg",
    "/demo/a.svg",
    "/demo/a.jpg?test=1",
    "https://name@project.example.invalid" + path,
    "http://project.example.invalid" + path,
    "file:///demo/a.jpg",
    "data:text/plain,nothing",
    " javascript:alert(1)",
    "/demo/a.jpg\n",
    "/api/account.png",
  ])
    assert.equal(cataloguePhoto(raw, base), null);
  assert.equal(cataloguePhoto(signed, ""), null);
});
