import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, ok, err } from "../supabase";
import { requireRole, logAudit } from "../context";
import { historyFields, readBuyerPage } from "../../buyer-account";

export default defineTool({
  name: "list_my_orders",
  title: "Mijn bestellingen",
  description:
    "Eigen bestellingen per 20 vanaf pagina 1 of één order_id. Gebruik has_more voor de volgende pagina. Status per regel, zonder adressen of contactgegevens. Een bezorgmelding is geen ontvangstbewijs.",
  inputSchema: historyFields,
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    if (!ctx.isAuthenticated()) return err("Niet ingelogd");
    try {
      const owner = ctx.getUserId();
      if (!owner || !z.uuid().safeParse(owner).success || !ctx.getToken()?.trim())
        return err("Niet ingelogd");
      const role = await requireRole(ctx, "buyer", "seller", "admin");
      if (!role || ctx.getUserId() !== owner) return err("Geen toegang tot deze bestellingen.");
      const data = await readBuyerPage(supabaseForUser(ctx), owner, input);
      if (
        ctx.getUserId() !== owner ||
        !ctx.isAuthenticated() ||
        data.orders.some((r) => r.order_items.some((i) => i.title === null))
      )
        return err("Open je bestelling in je account voor meer informatie.");
      await logAudit(ctx, "list_my_orders", "success", {
        role,
        output: { count: data.orders.length },
      });
      return ok(`Pagina ${data.page}, ${data.orders.length} van ${data.total} bestellingen.`, data);
    } catch {
      await logAudit(ctx, "list_my_orders", "error", { error: "ORDER_HISTORY_UNAVAILABLE" });
      return err("Bestellingen konden niet worden gecontroleerd. Probeer het later opnieuw.");
    }
  },
});
