import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sendTemplateEmail } from "@/lib/email-templates/send-email";
import type { OrderEmailData } from "./email-templates/order-copy";
import { formatEur } from "@/lib/format";

import { statusUpdate, statusFields } from "./order-privacy";

const TEMPLATE_BY_STATUS: Record<string, string> = {
  processing: "order-processing",
  shipped: "order-shipped",
  delivered: "order-delivered",
};

export const updateOrderItemStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(statusUpdate)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: item, error } = await supabase
      .from("order_items")
      .update(statusFields(data))
      .eq("id", data.itemId)
      .eq("seller_id", userId)
      .select(
        "id,title,quantity,price_cents,order_id,status,tracking_carrier,tracking_code,orders(user_id)",
      )
      .single();

    if (error) throw new Error("De bestelstatus kon niet worden bijgewerkt.");
    if (!item) throw new Error("Item niet gevonden");

    const templateName = TEMPLATE_BY_STATUS[data.status];
    // Report the status update only. Existence of a mailbox, suppression
    // and delivery results are private to the platform.
    if (!templateName) return { ok: true };

    const order = item.orders;
    if (!order) return { ok: true };

    // Buyer profile for email + name
    const { data: profile } = await supabase
      .from("profiles")
      .select("email,full_name")
      .eq("id", order.user_id)
      .maybeSingle();

    if (!profile?.email) return { ok: true };

    const siteUrl = process.env.SITE_URL || process.env.PUBLIC_SITE_URL || "https://borvatshop.com";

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

    try {
      await sendTemplateEmail(templateName, profile.email, {
        templateData,
        idempotencyKey: `order-item-${item.id}-${data.status}`,
      });
    } catch {
      console.error("[order-status email] Could not deliver order status.");
    }
    return { ok: true };
  });
