import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { catalogueRead, publicShop } from "../account-catalogue";

export default defineTool({
  name: "get_shop_information",
  title: "Winkelinformatie",
  description:
    "Bekijk de openbare winkelnaam en het aantal gepubliceerde producten van een winkel.",
  inputSchema: { seller_id: z.string().uuid() },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: ({ seller_id }, ctx) =>
    catalogueRead(ctx, "get_shop_information", async (db) => {
      const shop = await publicShop(db, seller_id);
      return shop
        ? {
            text: shop.active_products + " gepubliceerde producten.",
            count: shop.active_products,
            content: { shop },
          }
        : null;
    }),
});
