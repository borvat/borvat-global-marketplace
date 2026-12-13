/** Build a catalog snapshot from the same strict, isolated fixture contract as the browser. */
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
process.stdout.write(JSON.stringify(catalog));
