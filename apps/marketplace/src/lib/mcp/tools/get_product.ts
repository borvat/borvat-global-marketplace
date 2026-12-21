import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { catalogueRead, selection, priceWarning } from "../account-catalogue";

export default defineTool({
  name: "get_product",
  title: "Productinformatie",
  description:
    "Bekijk één gepubliceerd artikel en de openbare winkelnaam. De prijs is exclusief eventuele bezorgkosten.",
  inputSchema: { product_id: z.string().uuid().describe("Product-ID (UUID).") },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: ({ product_id }, ctx) =>
    catalogueRead(ctx, "get_product", async (db) => {
      const [product] = await selection(db, [product_id]);
      return product
        ? { text: "Artikel gevonden. " + priceWarning, count: 1, content: { product } }
        : null;
    }),
});
