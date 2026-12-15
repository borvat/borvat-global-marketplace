/** The shopping pilot has no access to the marketplace MCP router or a
 * credential. Only the public grouped catalogue can be supplied by Team Lab. */
import { z } from "zod";
import { selectionInput, selection } from "./shopping-cards/selection";
import { COUNTRIES, LANGUAGES } from "../../../packages/markets/index.mjs";
import { anonymousCatalog } from "../src/lib/commercial/public-assistant-catalog";
import { referencePattern } from "../src/lib/commercial/offer-reference";
import {
  shoppingDesk,
  shoppingInputs,
  type ShoppingTool,
} from "../src/lib/commercial/shopping-assistant";

declare const __BORVAT_REVIEWED_SHOP__: Parameters<typeof shoppingDesk>[0];
declare const __BORVAT_DESKTOP_BUNDLE__: boolean;
const reference = __BORVAT_REVIEWED_SHOP__;
export const origin = "http://127.0.0.1:4175";
export const serverInfo = {
  name: "borvat-shopping",
  title: "BORVAT Kompas · Test shop",
  version: "0.2.0",
};
export const instructions =
  "Synthetic BORVAT test products only. Report prices in EUR for the chosen delivery country. For handoff include the exact returned shopCode. The buyer can paste it in the main search box of BORVAT-Kompas.html and review the current seller, pack, price and date. No checkout or private account tools.";
const id = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
const cost = z.int().nonnegative();
const text = z.string().min(1).max(900);
const common = {
  source: __BORVAT_DESKTOP_BUNDLE__
    ? z.literal("offline-example")
    : z.enum(["offline-example", "team-lab"]),
  shopBase: __BORVAT_DESKTOP_BUNDLE__
    ? z.literal("BORVAT-Kompas.html#")
    : z.enum(["BORVAT-Kompas.html#", origin]),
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
  shopCode: z
    .string()
    .regex(referencePattern)
    .describe(
      "Public offer reference. Copy exactly into the main BORVAT search bar. No price lock.",
    ),
  estimatedArrival: z.strictObject({ from: z.iso.date(), to: z.iso.date() }),
  productPath: z
    .string()
    .regex(
      /^\/product\/[A-Za-z0-9_-]+\?country=(?:NL|BE|DE|FR)&lang=(?:nl|fr|de|en|ar)&sku=[A-Za-z0-9_-]+&offer=[A-Za-z0-9_-]+&price=delivered$/,
    ),
};
const simple = z.strictObject(entry);
const cards = z.strictObject({
  ...common,
  offers: z.array(simple).max(4),
  samePack: z.boolean(),
  omitted: z.int().min(0).max(4),
  maxDeliveredCents: cost.nullable(),
  arriveBy: z.iso.date().nullable(),
});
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
        matchingOfferIds: z.array(id).min(1),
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
export const renderTool = {
  name: "show_borvat_selection" as const,
  title: "Show a BORVAT comparison",
  description:
    "Show the final selection of one to four BORVAT test offers in a visual card. Call after search and comparison, using only exact offer IDs from those results. Preserve the buyer's destination, language, budget in EUR cents and latest arrival date. Rechecks availability. No orders.",
  annotations: tools[0].annotations,
  inputSchema: z.toJSONSchema(selectionInput, { io: "input" }),
  outputSchema: z.toJSONSchema(cards),
};
const inputs = { ...shoppingInputs, show_borvat_selection: selectionInput };
const outputs = { ...results, show_borvat_selection: cards };

function rejected(message: string) {
  return { content: [{ type: "text", text: message }], isError: true };
}
export function knownTool(name: unknown): name is ShoppingTool {
  return typeof name === "string" && Object.hasOwn(definitions, name);
}

export async function callTool(
  name: keyof typeof inputs,
  args: unknown,
  team: boolean,
  signal: AbortSignal,
) {
  if (!inputs[name].safeParse(args).success)
    return rejected(
      "Invalid shopping filters. Check the destination, exact offer IDs, date and integer amounts in EUR cents. Do not include personal data.",
    );
  try {
    const connected = !__BORVAT_DESKTOP_BUNDLE__ && team;
    const source =
      !__BORVAT_DESKTOP_BUNDLE__ && team ? await anonymousCatalog(signal, origin) : reference;
    const desk = shoppingDesk(reference, source, Date.now());
    const result = (() => {
      switch (name) {
        case "show_borvat_selection":
          return selection(desk, selectionInput.parse(args));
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
    const structuredContent = outputs[name].parse({
      ...result,
      source: connected ? "team-lab" : "offline-example",
      shopBase: connected ? origin : "BORVAT-Kompas.html#",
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
