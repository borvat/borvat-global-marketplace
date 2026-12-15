/** The shopping pilot has no access to the marketplace MCP router or a
 * credential. Only the public grouped catalogue can be supplied by Team Lab. */
import { z } from "zod";
import { COUNTRIES, LANGUAGES } from "../../../packages/markets/index.mjs";
import { readGroupedCatalog, type GroupedCatalog } from "../src/lib/commercial/grouped-catalog";
import {
  shoppingDesk,
  shoppingInputs,
  type ShoppingTool,
} from "../src/lib/commercial/shopping-assistant";

declare const __BORVAT_REVIEWED_SHOP__: Parameters<typeof shoppingDesk>[0];
const reference = __BORVAT_REVIEWED_SHOP__;
export const origin = "http://127.0.0.1:4175";
export const serverInfo = {
  name: "borvat-shopping",
  title: "BORVAT Kompas · Test shop",
  version: "0.1.0",
};
export const instructions =
  "Synthetic BORVAT test products only. Report prices in EUR for the chosen delivery country. Confirm the exact seller and pack on the shop page. No checkout or private account tools.";
const id = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
const cost = z.int().nonnegative();
const text = z.string().min(1).max(900);
const common = {
  source: z.enum(["offline-example", "team-lab"]),
  shopBase: z.enum(["BORVAT-Kompas.html#", origin]),
  mode: z.literal("synthetic-read-only"),
  country: z.enum(COUNTRIES),
  language: z.enum(LANGUAGES),
  currency: z.literal("EUR"),
  observedAt: z.iso.datetime(),
  pricing: z.literal("one-pack-standard-delivery"),
  estimatesOnly: z.literal(true),
  verifyInShop: z.literal(true),
};
const entry = {
  productId: id,
  title: text,
  skuId: id,
  offerId: id,
  variant: text.nullable(),
  packQuantity: z.int().positive(),
  seller: text,
  packCents: cost,
  deliveryCents: cost,
  deliveredCents: cost,
  estimatedArrival: z.strictObject({ from: z.iso.date(), to: z.iso.date() }),
  productPath: z
    .string()
    .regex(
      /^\/product\/[A-Za-z0-9_-]+\?country=(?:NL|BE|DE|FR)&lang=(?:nl|fr|de|en|ar)&sku=[A-Za-z0-9_-]+&offer=[A-Za-z0-9_-]+&price=delivered$/,
    ),
};
const simple = z.strictObject(entry);
const full = z.strictObject({
  ...entry,
  description: text,
  specifications: z.array(z.strictObject({ name: text, value: text })),
});
const results = {
  search_borvat: z.strictObject({
    ...common,
    matchCount: z.int().nonnegative(),
    results: z.array(
      z.strictObject({
        ...entry,
        matchingOffers: z.int().positive(),
        matchingVariants: z.int().positive(),
      }),
    ),
  }),
  get_borvat_product: z.strictObject({
    ...common,
    selected: full.nullable(),
    otherSellers: z.array(simple),
    otherVariants: z.array(simple),
  }),
  compare_borvat_offers: z.strictObject({
    ...common,
    samePack: z.boolean(),
    results: z.array(full.nullable()),
  }),
  find_borvat_pairings: z.strictObject({
    ...common,
    selected: simple.nullable(),
    combinations: z.array(
      z.strictObject({
        companion: simple,
        reason: text,
        pairDeliveredCents: cost,
        pairDeliveryCents: cost,
        orders: z.int().min(1).max(2),
        sellers: z.int().min(1).max(2),
      }),
    ),
  }),
} satisfies Record<ShoppingTool, z.ZodObject>;
const definitions = {
  search_borvat: [
    "Search BORVAT test offers",
    "Find in-stock BORVAT products for the chosen delivery country. Use product keywords in Dutch, German, French, English or Arabic. One offer per product ranked by delivered price, cheapest first. Never send personal information.",
  ],
  get_borvat_product: [
    "Read a BORVAT test offer",
    "Read an exact offer, its specifications, offers for the same SKU, and separately labelled other variants. A null selection is unavailable. Recheck before sharing an exact product path.",
  ],
  compare_borvat_offers: [
    "Compare exact BORVAT offers",
    "Compare two to four BORVAT test offers in the supplied order, including delivery and pack size. A missing offer is null. Do not rank unlike packs as identical.",
  ],
  find_borvat_pairings: [
    "Find products to go with an offer",
    "Find complementary test items for an exact BORVAT offer. Return a reason, number of orders and delivered total for one pack of each, excluding an existing basket.",
  ],
} satisfies Record<ShoppingTool, [string, string]>;

export const tools = (Object.keys(definitions) as ShoppingTool[]).map((name) => ({
  name,
  title: definitions[name][0],
  description: definitions[name][1],
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  inputSchema: z.toJSONSchema(shoppingInputs[name], { io: "input" }),
  outputSchema: z.toJSONSchema(results[name]),
}));

async function teamCatalog(signal: AbortSignal) {
  const res = await fetch(origin + "/api/commerce/catalog?view=grouped", {
    method: "GET",
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
    headers: { accept: "application/json" },
    signal: AbortSignal.any([signal, AbortSignal.timeout(4500)]),
  });
  const reader = res.body?.getReader();
  if (
    !reader ||
    res.status !== 200 ||
    !/^application\/json(?:\s*;|$)/i.test(res.headers.get("content-type") ?? "")
  ) {
    if (reader) await reader.cancel();
    throw Error("CATALOGUE_UNAVAILABLE");
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 1_048_576) {
      await reader.cancel();
      throw Error("CATALOGUE_UNAVAILABLE");
    }
    chunks.push(Buffer.from(value));
  }
  const data = JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
  ) as GroupedCatalog;
  if (!data.offers.every((o) => Array.isArray(o.countries) && o.countries.length > 0))
    throw Error("CATALOGUE_UNAVAILABLE");
  return readGroupedCatalog(data);
}

function rejected(message: string) {
  return { content: [{ type: "text", text: message }], isError: true };
}
export function knownTool(name: unknown): name is ShoppingTool {
  return typeof name === "string" && Object.hasOwn(definitions, name);
}

export async function callTool(
  name: ShoppingTool,
  args: unknown,
  team: boolean,
  signal: AbortSignal,
) {
  if (!shoppingInputs[name].safeParse(args).success)
    return rejected(
      "Invalid shopping filters. Check the destination, exact offer IDs, date and integer amounts in EUR cents. Do not include personal data.",
    );
  try {
    const source = team ? await teamCatalog(signal) : reference;
    const desk = shoppingDesk(reference, source, Date.now());
    const result = (() => {
      switch (name) {
        case "search_borvat":
          return desk.search(shoppingInputs.search_borvat.parse(args));
        case "get_borvat_product":
          return desk.product(shoppingInputs.get_borvat_product.parse(args));
        case "compare_borvat_offers":
          return desk.compare(shoppingInputs.compare_borvat_offers.parse(args));
        case "find_borvat_pairings":
          return desk.pairings(shoppingInputs.find_borvat_pairings.parse(args));
      }
    })();
    const structuredContent = results[name].parse({
      ...result,
      source: team ? "team-lab" : "offline-example",
      shopBase: team ? origin : "BORVAT-Kompas.html#",
    });
    return {
      content: [{ type: "text", text: JSON.stringify(structuredContent) }],
      structuredContent,
      isError: false,
    };
  } catch {
    return rejected(
      "The BORVAT test catalogue is unavailable. Retry the same read later. Do not use an old price or substitute a product.",
    );
  }
}
