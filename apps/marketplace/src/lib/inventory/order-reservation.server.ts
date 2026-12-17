import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertCommitAllowed } from "./domain";

// Order-server-only inventory reservations. This module must never be
// imported by browser/client code: it uses the service-role client, and the
// underlying SQL functions grant execute to service_role only. Cart and
// reel surfaces only read the public snapshot; stock is reserved when the
// order server places the order, then committed on confirmation.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabaseAdmin as any;

export interface OrderInventoryReservation {
  id: string;
  orderId: string;
  offerId: string;
  quantity: number;
  status: "active" | "committed" | "released" | "expired";
  priceCents: number;
  expiresAt: string;
}

function mapReservation(row: Record<string, unknown>): OrderInventoryReservation {
  return {
    id: String(row.id),
    orderId: String(row.order_id),
    offerId: String(row.offer_id),
    quantity: Number(row.quantity),
    status: row.status as OrderInventoryReservation["status"],
    priceCents: Number(row.price_cents),
    expiresAt: String(row.expires_at),
  };
}

export async function reserveInventoryForOrder(input: {
  orderId: string;
  buyerId: string | null;
  offerId: string;
  quantity: number;
  expectedPriceCents: number;
  ttlSeconds?: number;
}): Promise<OrderInventoryReservation> {
  if (!input.orderId.trim()) throw new Error("inventory_reservation_order_required");
  const { data, error } = await db.rpc("reserve_offer_inventory", {
    p_order_id: input.orderId,
    p_buyer_id: input.buyerId,
    p_offer_id: input.offerId,
    p_quantity: input.quantity,
    p_expected_price_cents: input.expectedPriceCents,
    p_idempotency_key: `order:${input.orderId}:${input.offerId}`,
    p_ttl_seconds: input.ttlSeconds ?? 900,
  });
  if (error) throw new Error(String(error.message ?? error));
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  if (!row) throw new Error("inventory_reservation_missing");
  const reservation = mapReservation(row);
  if (reservation.status !== "active") {
    throw new Error(`inventory_reservation_${reservation.status}`);
  }
  return reservation;
}

export async function commitInventoryForOrder(
  reservationId: string,
): Promise<OrderInventoryReservation> {
  const { data, error } = await db.rpc("commit_offer_inventory_reservation", {
    p_reservation_id: reservationId,
  });
  if (error) throw new Error(String(error.message ?? error));
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  if (!row) throw new Error("inventory_reservation_missing");
  const reservation = mapReservation(row);
  // SQL frees an active-but-expired hold and returns it as expired instead
  // of committing; that is a rejection here, never a sale.
  assertCommitAllowed({ ...reservation, status: reservation.status });
  if (reservation.status !== "committed") {
    throw new Error(`inventory_reservation_${reservation.status}`);
  }
  return reservation;
}

export async function releaseInventoryForOrder(
  reservationId: string,
): Promise<OrderInventoryReservation> {
  const { data, error } = await db.rpc("release_offer_inventory_reservation", {
    p_reservation_id: reservationId,
  });
  if (error) throw new Error(String(error.message ?? error));
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  if (!row) throw new Error("inventory_reservation_missing");
  return mapReservation(row);
}
