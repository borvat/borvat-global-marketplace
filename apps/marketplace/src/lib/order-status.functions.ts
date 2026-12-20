import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sendTemplateEmail } from "@/lib/email-templates/send-email";
import type { OrderEmailData } from "./email-templates/order-copy";
import { formatEur } from "@/lib/format";

import { readTransition, sellerTransition } from "./seller-operations";

const TEMPLATE_BY_STATUS: Record<string, string> = {
  processing: "order-processing",
  shipped: "order-shipped",
};

export const updateOrderItemStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(readTransition)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const receipt = await sellerTransition(supabase, userId, data).catch(() => null);
    if (!receipt) throw Error("De bestelstatus kon niet worden bevestigd.");

    // A replay, a recovered receipt or a local trial cannot initiate mail.
    // A separate deployment decision is required for customer notification.
    if (!receipt.changed || process.env.BORVAT_TRANSACTIONAL_ORDER_MAIL !== "enabled")
      return receipt;
    const templateName = TEMPLATE_BY_STATUS[receipt.status];
    if (!templateName) return receipt;
    try {
      const { data: item, error } = await supabase
        .from("order_items")
        .select(
          "id,title,quantity,price_cents,order_id,status,tracking_carrier,tracking_code,orders(user_id)",
        )
        .eq("seller_id", userId)
        .eq("id", receipt.id)
        .eq("updated_at", receipt.updated_at)
        .eq("status", receipt.status)
        .maybeSingle();
      if (error || !item || item.id !== receipt.id || item.status !== receipt.status)
        return receipt;
      const order = item.orders;
      if (!order) return receipt;

      // Buyer profile for email + name
      const { data: profile } = await supabase
        .from("profiles")
        .select("email,full_name")
        .eq("id", order.user_id)
        .maybeSingle();

      if (!profile?.email) return receipt;

      const siteUrl =
        process.env.SITE_URL || process.env.PUBLIC_SITE_URL || "https://borvatshop.com";

      const orderNumber = `ORD-${String(item.order_id).slice(0, 8).toUpperCase()}`;
      const templateData: OrderEmailData = {
        siteUrl,
        orderNumber,
        customerName: profile.full_name || "klant",
        items: [{ title: item.title, quantity: item.quantity }],
        orderTotal: formatEur(item.price_cents * item.quantity),
      };

      if (data.status === "shipped") {
        templateData.trackingCarrier = item.tracking_carrier ?? "";
        templateData.trackingCode = item.tracking_code ?? "";
      }

      await sendTemplateEmail(templateName, profile.email, {
        templateData,
        idempotencyKey: `order-item-${item.id}-${data.status}`,
      });
    } catch {
      console.error("[order-status email] Could not deliver order status.");
    }
    return receipt;
  });
