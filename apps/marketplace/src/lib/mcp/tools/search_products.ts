import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { catalogueRead, search, priceWarning } from "../account-catalogue";

export default defineTool({
  name: "search_products",
  title: "Producten zoeken",
  description:
    "Zoek een letterlijke term in gepubliceerde producttitels. Het resultaat is geen reservering of volledige bezorgprijs.",
  inputSchema: {
    query: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .regex(/^[^*]+$/u)
      .describe("Zoekterm zonder jokertekens."),
    limit: z.number().int().min(1).max(50).optional().describe("Standaard 20."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: ({ query, limit }, ctx) =>
    catalogueRead(ctx, "search_products", async (db) => {
      const products = await search(db, query, limit);
      return {
        text: products.length + " artikel(en) gevonden. " + priceWarning,
        count: products.length,
        content: { products },
      };
    }),
});
