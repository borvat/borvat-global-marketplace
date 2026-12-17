import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, ok, err } from "../supabase";
import { logAudit } from "../context";
import { publicSellerName } from "../../catalog/public-product-claims";

export default defineTool({
  name: "get_shop_information",
  title: "Winkelinformatie",
  description: "Publieke informatie over een verkoper: winkelnaam en aantal actieve producten.",
  inputSchema: { seller_id: z.string().uuid() },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ seller_id }, ctx) => {
    const sb = supabaseForUser(ctx);
    const [{ data: profile }, { data: products }] = await Promise.all([
      sb.from("profiles").select("id,seller_shop_name").eq("id", seller_id).maybeSingle(),
      sb.from("products").select("id").eq("seller_id", seller_id).eq("is_active", true),
    ]);
    if (!profile) return err("Verkoper niet gevonden");
    const count = products?.length ?? 0;
    const shopName = publicSellerName(profile.seller_shop_name);
    await logAudit(ctx, "get_shop_information", "success", { input: { seller_id } });
    return ok(`Winkel: ${shopName ?? "Verkoper op BORVAT"}`, {
      shop: {
        id: profile.id,
        name: shopName,
        active_products: count,
        avg_rating: null,
      },
    });
  },
});
