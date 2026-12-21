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
  requireBoundLine = false,
}) {
  if (!url || typeof serviceRoleKey !== "string" || !serviceRoleKey.trim())
    throw new Error(
      "BORVAT_INVENTORY_RESERVATIONS=supabase requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY",
    );
  const endpoint = new URL(url);
  if (
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    endpoint.pathname !== "/" ||
    (endpoint.protocol !== "https:" &&
      !(
        endpoint.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)
      ))
  )
    throw new Error("inventory_endpoint_invalid");
  const base = endpoint.origin;
  async function rpc(name, body, lookup = false) {
    const headers = { "content-type": "application/json" };
    if (serviceRoleKey.startsWith("sb_secret_")) {
      headers.apikey = serviceRoleKey;
    } else {
      // Legacy service-role JWT: publishable key as apikey, service JWT as
      // the bearer credential (the combination Supabase accepts).
      headers.apikey = publishableKey || serviceRoleKey;
      headers.authorization = `Bearer ${serviceRoleKey}`;
    }
    let response, value;
    try {
      response = await fetchImpl(`${base}/rest/v1/rpc/${name}`, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers,
        body: JSON.stringify(body),
      });
      value = await response.json();
    } catch {
      throw new Error("inventory_rpc_unavailable");
    }
    if (!response.ok) {
      const known = [
        "out_of_stock",
        "price_changed",
        "inventory_snapshot_missing",
        "offer_unpublished",
        "inventory_binding_changed",
        "inventory_identity_not_linked",
      ];
      throw new Error(
        known.includes(value?.message)
          ? value.message
          : "inventory_rpc_unavailable",
      );
    }
    if (name === "order_inventory_v2" && body.p_action === "close") {
      // Even absence of a hold requires a durable, line-specific close.
      // A plain null acknowledgement could be a lookup racing a late reserve.
      if (
        value?.closed !== true ||
        !value.line ||
        Object.keys(value.line).length !== Object.keys(body.p_line).length ||
        Object.entries(body.p_line).some(([k, v]) => value.line[k] !== v) ||
        !Object.hasOwn(value, "receipt")
      )
        throw new Error("inventory_reservation_mismatch");
      value = value.receipt;
      if (value === null) return null;
    }
    if (lookup && value === null) return null;
    if (Array.isArray(value) && value.length !== 1)
      throw new Error("inventory_reservation_missing");
    const row = Array.isArray(value) ? value[0] : value;
    if (
      ![row?.id, row?.order_id, row?.offer_id, row?.expires_at].every(
        (v) => typeof v === "string" && v.trim(),
      ) ||
      !Number.isSafeInteger(row.quantity) ||
      row.quantity <= 0 ||
      !Number.isSafeInteger(row.price_cents) ||
      row.price_cents < 0 ||
      !Number.isFinite(Date.parse(row.expires_at)) ||
      !["active", "committed", "released", "expired"].includes(row.status)
    )
      throw new Error("inventory_reservation_missing");
    return {
      id: row.id,
      orderId: row.order_id,
      offerId: row.offer_id,
      quantity: row.quantity,
      status: row.status,
      priceCents: row.price_cents,
      expiresAt: row.expires_at,
      ...(name === "order_inventory_v2" && {
        sellerId: row.commerce_seller_id,
        productId: row.product_id,
        skuId: row.sku_id,
        packQuantity: row.pack_quantity,
      }),
    };
  }
  async function scoped(action, line, id = null) {
    if (
      ![
        line?.orderId,
        line?.offerId,
        line?.sellerId,
        line?.productId,
        line?.skuId,
      ].every((v) => typeof v === "string" && v.trim()) ||
      !Number.isSafeInteger(line.packQuantity) ||
      line.packQuantity < 1 ||
      !Number.isSafeInteger(line.quantity) ||
      line.quantity < 1 ||
      line.quantity > 10 ||
      !Number.isSafeInteger(line.expectedPriceCents) ||
      line.expectedPriceCents < 0 ||
      line.buyerId != null
    )
      throw new Error("inventory_binding_changed");
    const {
      orderId,
      offerId,
      sellerId,
      productId,
      skuId,
      packQuantity,
      quantity,
      expectedPriceCents,
    } = line;
    const bound = {
      orderId,
      offerId,
      sellerId,
      productId,
      skuId,
      packQuantity,
      quantity,
    };
    const row = await rpc(
      "order_inventory_v2",
      {
        p_action: action,
        p_reservation_id: id,
        p_line: { ...bound, expectedPriceCents },
        p_ttl_seconds: line.ttlSeconds ?? 900,
      },
      action === "lookup",
    );
    if (
      row &&
      ((id !== null && row.id !== id) ||
        row.priceCents !== expectedPriceCents ||
        Object.entries(bound).some(([k, v]) => row[k] !== v))
    )
      throw new Error("inventory_reservation_mismatch");
    return row;
  }
  // The runtime always requires the bound RPC. The original low-level
  // protocol remains available for isolated compatibility checks only.
  return {
    lookup: (line) => scoped("lookup", line),
    close: (line) => scoped("close", line),
    reserve: (line) => {
      if (
        requireBoundLine ||
        ["sellerId", "productId", "skuId", "packQuantity"].some(
          (k) => k in line,
        )
      )
        return scoped("reserve", line);
      const {
        orderId,
        buyerId,
        offerId,
        quantity,
        expectedPriceCents,
        ttlSeconds,
      } = line;
      return rpc("reserve_offer_inventory", {
        p_order_id: orderId,
        p_buyer_id: buyerId ?? null,
        p_offer_id: offerId,
        p_quantity: quantity,
        p_expected_price_cents: expectedPriceCents,
        p_idempotency_key: `order:${orderId}:${offerId}`,
        p_ttl_seconds: ttlSeconds ?? 900,
      });
    },
    commit: (reservationId, line) =>
      line || requireBoundLine
        ? scoped("commit", line, reservationId)
        : rpc("commit_offer_inventory_reservation", {
            p_reservation_id: reservationId,
          }),
    release: (reservationId, line) =>
      line || requireBoundLine
        ? scoped("release", line, reservationId)
        : rpc("release_offer_inventory_reservation", {
            p_reservation_id: reservationId,
          }),
  };
}

export function inventoryReservationsFromEnv(env = process.env) {
  const mode = env.BORVAT_INVENTORY_RESERVATIONS;
  if (mode == null || ["", "off", "disabled"].includes(mode)) return null;
  if (mode !== "supabase") throw new Error("INVALID_INVENTORY_RESERVATIONS");
  return createSupabaseInventoryReservations({
    url: env.SUPABASE_URL,
    serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
    publishableKey: env.SUPABASE_PUBLISHABLE_KEY || null,
    requireBoundLine: true,
  });
}
