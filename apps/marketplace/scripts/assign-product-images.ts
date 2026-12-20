/**
 * Historical command retained as a read-only check. Titles do not identify
 * rows, and matching a title and path cannot prove that a seller created
 * a seed row. Display the placeholder at read time instead of clearing data.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { missingSeedNames } from "../src/lib/catalog/seed-media";
import { cataloguePhoto } from "../src/lib/catalog/product-photos";

const manifest = new URL("../../../docs/source-recovery/manifest.json", import.meta.url);
const { records }: { records: { source: string; status: string }[] } = JSON.parse(
  readFileSync(manifest, "utf8"),
);
const paths = records
  .filter(
    (row) =>
      row.status === "BINARY_NOT_RECOVERED" && row.source.startsWith("public/images/products/"),
  )
  .map(({ source }) => source)
  .sort();
assert.equal(paths.length, 38);
assert.deepEqual(missingSeedNames.map((name) => "public/images/products/" + name).sort(), paths);
for (const source of paths) {
  assert.equal(
    existsSync(new URL("../" + source, import.meta.url)),
    false,
    "Inspect restored media and its provenance before changing the fallback list",
  );
  assert.equal(cataloguePhoto(source.slice("public".length)), null);
}
console.log(
  JSON.stringify({ mode: "local-review", missingSeedPhotos: paths.length, productRowsWritten: 0 }),
);
