import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, ok, err } from "../supabase";
import { requireRole, logAudit } from "../context";
import { changeShopItem } from "../../order-privacy";
import { carriers } from "../../carrier-tracking";

export default defineTool({
  name: "update_order_status",
  title: "Bestelstatus bijwerken",
  description:
    "Werkt de status van één eigen bestelregel bij. Geef bij verzending de vervoerder en verzendcode samen op. BORVAT bepaalt de volgpagina. Voeg geen link of contactgegevens toe.",
  inputSchema: {
    order_item_id: z.string().uuid(),
    status: z.enum(["processing", "shipped", "delivered", "cancelled"]),
    tracking_carrier: z.enum(carriers).optional(),
    tracking_code: z.string().min(4).max(48).optional(),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    const userId = ctx.isAuthenticated() ? ctx.getUserId() : undefined;
    if (!userId?.trim()) return err("Niet ingelogd");
    const role = await requireRole(ctx, "seller", "admin");
    if (!role) {
      await logAudit(ctx, "update_order_status", "denied");
      return err("Alleen verkopers kunnen orderstatus bijwerken");
    }
    const { tracking_carrier: carrier, tracking_code: code } = input;
    if (Object.hasOwn(input, "tracking_url") || !!carrier !== !!code)
      return err("Vul alleen de vervoerder en de verzendcode in.");
    const data = await changeShopItem(supabaseForUser(ctx), userId, {
      itemId: input.order_item_id,
      status: input.status,
      ...(carrier && code && { tracking: { carrier, code } }),
    }).catch(() => null);
    if (!data) {
      await logAudit(ctx, "update_order_status", "error", { role, error: "STATUS_UPDATE_FAILED" });
      return err("Controleer de bestelregel, de vervoerder en de verzendcode.");
    }
    await logAudit(ctx, "update_order_status", "success", {
      role,
      output: { id: data.id, status: data.status },
    });
    return ok(`Status → ${input.status}`, { item: data });
  },
});
