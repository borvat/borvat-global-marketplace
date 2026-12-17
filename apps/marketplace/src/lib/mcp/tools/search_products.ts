import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, ok, err } from "../supabase";
import { attachPublicSellerNames } from "../../catalog/public-product-claims";

export default defineTool({
  name: "search_products",
  title: "Zoek producten",
  description:
    "Zoek actieve producten in de Borvat-marketplace op titel. Geeft id, titel, prijs (in centen), voorraad en verkoper terug.",
  inputSchema: {
    query: z.string().min(1).describe("Zoekterm die in productitels moet voorkomen."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(50)
      .optional()
      .describe("Maximum aantal resultaten (standaard 20)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ query, limit }, ctx) => {
    if (!ctx.isAuthenticated()) return err("Niet ingelogd");
    const sb = supabaseForUser(ctx);
    const { data, error } = await sb
      .from("products")
      .select("id,title,price_cents,stock,seller_id")
      .ilike("title", `%${query}%`)
      .eq("is_active", true)
      .limit(limit ?? 20);
    if (error) return err(error.message);
    const sellerIds = [...new Set(data.map((product) => product.seller_id))];
    const { data: profiles } = sellerIds.length
      ? await sb.from("profiles").select("id,seller_shop_name").in("id", sellerIds)
      : { data: [] };
    return ok(`${data.length} product(en) gevonden`, {
      products: attachPublicSellerNames(data, profiles ?? []),
    });
  },
});
