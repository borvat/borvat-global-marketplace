import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, ok, err } from "../supabase";
import { logAudit } from "../context";
import { attachPublicSellerNames } from "../../catalog/public-product-claims";

export default defineTool({
  name: "compare_products",
  title: "Producten vergelijken",
  description: "Vergelijk 2-5 producten op prijs, voorraad en verkoper.",
  inputSchema: {
    ids: z.array(z.string().uuid()).min(2).max(5).describe("Product-IDs om te vergelijken."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ ids }, ctx) => {
    const sb = supabaseForUser(ctx);
    const { data, error } = await sb
      .from("products")
      .select("id,title,price_cents,stock,seller_id,description")
      .in("id", ids);
    if (error) return err(error.message);
    await logAudit(ctx, "compare_products", "success", {
      input: { ids },
      output: { count: data.length },
    });
    const sellerIds = [...new Set(data.map((product) => product.seller_id))];
    const { data: profiles } = sellerIds.length
      ? await sb.from("profiles").select("id,seller_shop_name").in("id", sellerIds)
      : { data: [] };
    return ok(`${data.length} product(en) vergeleken`, {
      products: attachPublicSellerNames(data, profiles ?? []),
    });
  },
});
