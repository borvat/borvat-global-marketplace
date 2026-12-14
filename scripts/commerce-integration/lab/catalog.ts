/** Build a catalog snapshot from the same strict, isolated fixture contract as the browser. */
import { LANGUAGES } from "../../../packages/markets/index.mjs";
import { catalogText } from "../../../apps/marketplace/src/lib/commercial/catalog-locale";
import { createCommercialDemoAdapter } from "../../../apps/marketplace/src/lib/commercial/demo-adapter";
import { rehearsalCatalog } from "../../../apps/marketplace/src/lib/commercial/catalog-rehearsal";
const snapshot = createCommercialDemoAdapter().getServerSnapshot();
const catalog = rehearsalCatalog(snapshot);
if (
  catalog.mode !== "synthetic-memory-only" ||
  catalog.skus.some((s) => s.references.length) ||
  catalog.products.some((p) => p.media.length)
)
  throw Error(
    "The lab requires synthetic fixtures without external identifiers or media",
  );
const receiptLabels = Object.fromEntries(
  [
    ...new Set([
      ...catalog.products.map((p) => p.title),
      ...catalog.skus.map((s) => s.variant),
    ]),
  ]
    .filter((value): value is string => !!value)
    .map((value) => [
      value,
      Object.fromEntries(
        LANGUAGES.map((lang) => [lang, catalogText(value, lang)]),
      ),
    ]),
);
process.stdout.write(JSON.stringify({ ...catalog, receiptLabels }));
