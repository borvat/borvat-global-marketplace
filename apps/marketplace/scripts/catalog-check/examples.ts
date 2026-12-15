// Make local contract examples. None of the .test URLs is a real property.
import {
  createCommercialDemoAdapter,
  type DemoSnapshot,
} from "../../src/lib/commercial/demo-adapter";
import { launchViews } from "../../src/lib/commercial/discovery-review";
import { checked, registry } from "./fixtures";
import { fixtureProfile, previewCatalog } from "./ucp";

export const at = Date.parse("2026-12-15T12:00:00Z");
export const reference = createCommercialDemoAdapter().getServerSnapshot();
export type Market = (typeof launchViews)[number];
export const ids = [
  "demo-offer-1",
  "demo-offer-alternative",
  "demo-offer-pack-2",
  "demo-offer-2",
  "demo-offer-2-zandbeige",
  "demo-offer-25",
  "demo-offer-bottle-b",
  "demo-offer-15",
  "demo-offer-headphones-b",
];
export function examples(view: Market, source: DemoSnapshot = structuredClone(reference)) {
  const evidence = new Map(
    ids.map((id) => {
      const f = checked(source, id, view);
      // Verified only within this example. Deliberately keep the leading zero.
      if (f.productId === "prd_025")
        f.assignment = { status: "assigned", gtin: "09506000134352", verifiedForSku: f.skuId };
      if (f.productId === "prd_002") f.variant = { color: f.variant!.size };
      return [id, f];
    }),
  );
  const config = { reference, source, view, evidence, registry, at };
  const context = {
    address_country: view.country,
    language: view.language + "-" + view.country,
    currency: "EUR",
  };
  function request(fields: object) {
    return { meta: { "ucp-agent": { profile: fixtureProfile } }, catalog: { context, ...fields } };
  }
  return { config, api: previewCatalog(config), request };
}

export function records(view: Market) {
  const { request, api } = examples(view);
  const items: { name: keyof Omit<typeof api, "controls">; args: object; response: object }[] = [];
  function record(name: (typeof items)[number]["name"], fields: object) {
    const args = request(fields),
      response = api[name](args);
    items.push({ name, args, response });
  }
  const filters = { price: { min: 1 } };
  let cursor: string | undefined;
  do {
    const args = request({ filters, pagination: { limit: 2, ...(cursor ? { cursor } : {}) } });
    const response = api.search_catalog(args);
    items.push({ name: "search_catalog", args, response });
    cursor = response.pagination.cursor;
    if (items.length > 8) throw Error("PAGINATION_LOOP");
  } while (cursor);
  record("search_catalog", { query: "thermos", filters: { price: { max: 2000 } } });
  record("search_catalog", { query: "zandbeige" });
  record("search_catalog", { filters: { categories: ["__no_category__"] } });
  record("lookup_catalog", {
    ids: ["prd_025", "demo-offer-25", "demo-offer-bottle-b", "demo-offer-25", "absent"],
  });
  record("lookup_catalog", { ids: ["prd_001", "demo-offer-pack-2"] });
  record("lookup_catalog", { ids: ["absent"] });
  for (const id of [...ids, "prd_001", "absent"]) record("get_product", { id });
  return { view, controls: api.controls, items };
}
if (process.argv.includes("--print-catalog-examples")) {
  console.log(JSON.stringify(launchViews.map(records)));
}
