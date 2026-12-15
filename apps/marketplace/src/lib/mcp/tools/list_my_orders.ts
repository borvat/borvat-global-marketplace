import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser, ok, err } from "../supabase";
import { readOwnOrders } from "../../order-privacy";

export default defineTool({
  name: "list_my_orders",
  title: "Mijn bestellingen (koper)",
  description:
    "Geeft alle bestellingen van de ingelogde koper, inclusief items met status en tracking-info.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    if (!ctx.isAuthenticated()) return err("Niet ingelogd");
    const userId = ctx.getUserId();
    if (!userId?.trim()) return err("Niet ingelogd");
    const orders = await readOwnOrders(supabaseForUser(ctx), userId);
    if (!orders) return err("Bestellingen konden niet worden geladen.");
    return ok(`${orders.length} bestelling(en)`, { orders });
  },
});
