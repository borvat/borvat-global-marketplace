/**
 * Server-only bridge from the commerce order server to the unified
 * inventory reservation RPCs (Supabase, service role). Browser clients
 * never see this module or its credentials; the SQL functions themselves
 * also reject every non-service-role caller.
 *
 * Disabled unless BORVAT_INVENTORY_RESERVATIONS=supabase is set explicitly
 * (staging, after the inventory migration is applied there). When enabled
 * but misconfigured, startup fails closed instead of silently selling
 * without a stock hold.
 */
export function createSupabaseInventoryReservations({
  url,
  serviceRoleKey,
  publishableKey = null,
  fetchImpl = fetch,
}) {
  if (!url || !serviceRoleKey)
    throw new Error(
      "BORVAT_INVENTORY_RESERVATIONS=supabase requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY",
    );
  const base = url.replace(/\/$/, "");
  async function rpc(name, body) {
    const headers = { "content-type": "application/json" };
    if (serviceRoleKey.startsWith("sb_secret_")) {
      headers.apikey = serviceRoleKey;
    } else {
      // Legacy service-role JWT: publishable key as apikey, service JWT as
      // the bearer credential (the combination Supabase accepts).
      headers.apikey = publishableKey || serviceRoleKey;
      headers.authorization = `Bearer ${serviceRoleKey}`;
    }
    const response = await fetchImpl(`${base}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    const value = await response.json().catch(() => null);
    if (!response.ok) {
      const message =
        value?.message || value?.error || `inventory_rpc_${response.status}`;
      throw new Error(String(message));
    }
    const row = Array.isArray(value) ? value[0] : value;
    if (!row?.id) throw new Error("inventory_reservation_missing");
    return {
      id: String(row.id),
      orderId: String(row.order_id),
      offerId: String(row.offer_id),
      quantity: Number(row.quantity),
      status: row.status,
      priceCents: Number(row.price_cents),
      expiresAt: String(row.expires_at),
    };
  }
  return {
    reserve: ({ orderId, buyerId, offerId, quantity, expectedPriceCents, ttlSeconds }) =>
      rpc("reserve_offer_inventory", {
        p_order_id: orderId,
        p_buyer_id: buyerId ?? null,
        p_offer_id: offerId,
        p_quantity: quantity,
        p_expected_price_cents: expectedPriceCents,
        p_idempotency_key: `order:${orderId}:${offerId}`,
        p_ttl_seconds: ttlSeconds ?? 900,
      }),
    commit: (reservationId) =>
      rpc("commit_offer_inventory_reservation", {
        p_reservation_id: reservationId,
      }),
    release: (reservationId) =>
      rpc("release_offer_inventory_reservation", {
        p_reservation_id: reservationId,
      }),
  };
}

export function inventoryReservationsFromEnv(env = process.env) {
  if (env.BORVAT_INVENTORY_RESERVATIONS !== "supabase") return null;
  return createSupabaseInventoryReservations({
    url: env.SUPABASE_URL,
    serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
    publishableKey: env.SUPABASE_PUBLISHABLE_KEY || null,
  });
}
