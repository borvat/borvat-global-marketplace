import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, ok, err } from "../supabase";
import { readShopItems } from "../../order-privacy";

export default defineTool({
  name: "list_seller_orders",
  title: "Inkomende bestellingen (verkoper)",
  description:
    "Geeft de order-items terug van producten die door de ingelogde verkoper zijn verkocht, optioneel gefilterd op status.",
  inputSchema: {
    status: z.enum(["new", "processing", "shipped", "delivered", "cancelled"]).optional(),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ status }, ctx) => {
    if (!ctx.isAuthenticated()) return err("Niet ingelogd");
    const userId = ctx.getUserId();
    if (!userId?.trim()) return err("Niet ingelogd");
    const items = await readShopItems(supabaseForUser(ctx), userId, status);
    if (!items) return err("Bestelregels konden niet worden geladen.");
    return ok(`${items.length} item(s)`, { items });
  },
});
