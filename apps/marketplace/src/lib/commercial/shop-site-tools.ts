/** WebMCP binds public test products to the destination on this page. The
 * browser owns permission prompts. Never expose a cart, login or private API. */
import { z } from "zod";
import type { BuyerCountry, MarketLanguage } from "../../../../../packages/markets/index.mjs";
import { shoppingDesk, shoppingInputs, type ShoppingTool } from "./shopping-assistant";

const omitMarket = { country: true, language: true } as const;
const filters = {
  search_borvat: shoppingInputs.search_borvat.omit(omitMarket),
  get_borvat_product: shoppingInputs.get_borvat_product.omit(omitMarket),
  compare_borvat_offers: shoppingInputs.compare_borvat_offers.omit(omitMarket),
  find_borvat_pairings: shoppingInputs.find_borvat_pairings.omit(omitMarket),
};
const descriptions = {
  search_borvat:
    "Find in-stock BORVAT products using short product keywords, maximum EUR cents with delivery and optional arrival date. Never send personal data.",
  get_borvat_product:
    "Read one exact BORVAT offer and separately list sellers of the same pack and other variants.",
  compare_borvat_offers:
    "Compare two to four exact BORVAT offers, including pack sizes and delivered totals. A null result is unavailable.",
  find_borvat_pairings:
    "Find complementary BORVAT test products for an exact offer with total delivery cost and separate order count.",
};
type Tool = {
  name: ShoppingTool;
  description: string;
  inputSchema: object;
  annotations: { readOnlyHint: true; consequentialHint: false; untrustedContentHint: true };
  execute: (args: unknown, client?: { signal?: AbortSignal }) => Promise<unknown>;
};
export type BrowserTools = {
  registerTool: (tool: Tool, options: { signal: AbortSignal }) => Promise<void> | void;
};
type Catalogue = Parameters<typeof shoppingDesk>[1];
type Market = { country: BuyerCountry; language: MarketLanguage };

export function siteToolContext(): BrowserTools | undefined {
  if (!globalThis.isSecureContext || window.top !== window.self) return;
  const api = (document as Document & { modelContext?: BrowserTools }).modelContext;
  if (typeof api?.registerTool === "function") return api;
}

export async function registerShopTools(
  api: BrowserTools,
  controller: AbortController,
  reference: Parameters<typeof shoppingDesk>[0],
  market: Market,
  read: (signal: AbortSignal) => Catalogue | Promise<Catalogue>,
) {
  const { signal } = controller;
  let pending = 0;
  const unavailable = () => ({ error: "BORVAT_TEST_UNAVAILABLE", retryInShop: true });
  try {
    for (const name of Object.keys(filters) as ShoppingTool[]) {
      signal.throwIfAborted();
      const tool: Tool = {
        name,
        description:
          descriptions[name] +
          " Synthetic shop. Delivery " +
          market.country +
          ", language " +
          market.language +
          ". Verify in the shop.",
        inputSchema: z.toJSONSchema(filters[name], { io: "input" }),
        annotations: { readOnlyHint: true, consequentialHint: false, untrustedContentHint: true },
        async execute(args, client) {
          if (pending >= 3 || signal.aborted || client?.signal?.aborted) return unavailable();
          pending++;
          try {
            const active = client?.signal ? AbortSignal.any([signal, client.signal]) : signal;
            const fields = filters[name].safeParse(args);
            if (!fields.success) return { error: "INVALID_PRODUCT_FILTERS" };
            const input = { ...fields.data, ...market };
            const source = await read(active);
            active.throwIfAborted();
            const desk = shoppingDesk(reference, source, Date.now());
            switch (name) {
              case "search_borvat":
                return desk.search(shoppingInputs.search_borvat.parse(input));
              case "get_borvat_product":
                return desk.product(shoppingInputs.get_borvat_product.parse(input));
              case "compare_borvat_offers":
                return desk.compare(shoppingInputs.compare_borvat_offers.parse(input));
              case "find_borvat_pairings":
                return desk.pairings(shoppingInputs.find_borvat_pairings.parse(input));
            }
          } catch {
            return unavailable();
          } finally {
            pending--;
          }
        },
      };
      await api.registerTool(tool, { signal });
    }
    signal.throwIfAborted();
  } catch {
    controller.abort();
    throw Error("SHOP_TOOLS_UNAVAILABLE");
  }
}
