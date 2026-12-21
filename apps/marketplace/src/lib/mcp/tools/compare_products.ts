import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { catalogueRead, selection, priceWarning } from "../account-catalogue";

export default defineTool({
  name: "compare_products",
  title: "Producten vergelijken",
  description:
    "Vergelijk twee tot vijf verschillende gepubliceerde artikelen in de opgegeven volgorde. Bezorgkosten en exacte verpakkingen zijn nog niet bevestigd.",
  inputSchema: {
    ids: z.array(z.string().uuid()).min(2).max(5).describe("Verschillende product-ID’s."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: ({ ids }, ctx) =>
    catalogueRead(ctx, "compare_products", async (db) => {
      if (!Array.isArray(ids) || ids.length < 2) return null;
      const products = await selection(db, ids);
      return products.length === ids.length
        ? {
            text: products.length + " artikelen vergeleken. " + priceWarning,
            count: products.length,
            content: { products },
          }
        : null;
    }),
});
