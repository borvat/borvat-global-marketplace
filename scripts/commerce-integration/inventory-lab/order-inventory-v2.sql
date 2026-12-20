-- Review candidate only. Deliberately outside hosted migrations.
-- Requires the reviewed Dec 17 inventory functions and privacy correction.
-- No tables, data rewrite, browser grants or changes to the earlier RPCs.
create function public.order_inventory_v2(
  p_action text, p_line jsonb, p_reservation_id uuid, p_ttl_seconds integer
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  snapshot public.offer_inventory_snapshots;
  hold public.offer_inventory_reservations;
  ticket text := p_line->>'orderId';
  offer text := p_line->>'offerId';
  item_count integer := (p_line->>'quantity')::integer;
  cents integer := (p_line->>'expectedPriceCents')::integer;
  op_key text := 'order:' || ticket || ':' || offer;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'inventory_reservation_order_server_only';
  end if;
  if p_action is null or p_action not in ('reserve','commit','release','lookup')
     or (p_action in ('commit','release')) is distinct from (p_reservation_id is not null)
     or nullif(trim(ticket), '') is null or nullif(trim(offer), '') is null
     or item_count is null or item_count not between 1 and 10
     or cents is null or cents < 0 or p_line->>'buyerId' is not null
     or p_ttl_seconds is null or p_ttl_seconds not between 60 and 900 then
    raise exception 'inventory_request_invalid';
  end if;

  -- Same lock order for each path. The identity belongs to the frozen line,
  -- including when two shops sell the same SKU or packs cost the same.
  select * into snapshot from public.offer_inventory_snapshots
    where offer_id = offer for update;
  if not found then raise exception 'inventory_snapshot_missing'; end if;
  if snapshot.commerce_seller_id is distinct from (p_line->>'sellerId')
     or snapshot.product_id is distinct from (p_line->>'productId')
     or snapshot.sku_id is distinct from (p_line->>'skuId')
     or snapshot.pack_quantity is distinct from (p_line->>'packQuantity')::integer then
    raise exception 'inventory_binding_changed';
  end if;

  if p_action = 'reserve' then
    if not exists (
      select 1 from public.seller_commerce_identities i
      where i.seller_id = snapshot.seller_id and i.commerce_seller_id = snapshot.commerce_seller_id
        and i.active
    ) then raise exception 'inventory_identity_not_linked'; end if;
    if snapshot.offer_state <> 'published' then raise exception 'offer_unpublished'; end if;
    if snapshot.price_cents <> cents then raise exception 'price_changed'; end if;
    hold := public.reserve_offer_inventory(ticket, null, offer, item_count, cents, op_key, p_ttl_seconds);
  else
    select * into hold from public.offer_inventory_reservations
      where order_id = ticket and offer_id = offer
        and case when p_reservation_id is null then idempotency_key = op_key
                 else id = p_reservation_id end
      for update;
    if not found then
      if p_action = 'lookup' then return null; end if;
      raise exception 'inventory_reservation_not_found';
    end if;
  end if;
  if hold.seller_id is distinct from snapshot.seller_id
     or hold.commerce_seller_id is distinct from snapshot.commerce_seller_id
     or hold.product_id is distinct from snapshot.product_id
     or hold.sku_id is distinct from snapshot.sku_id
     or hold.order_id is distinct from ticket or hold.offer_id is distinct from offer
     or hold.quantity is distinct from item_count or hold.price_cents is distinct from cents
     or hold.buyer_id is not null then
    raise exception 'inventory_reservation_key_conflict';
  end if;

  if p_action = 'commit' then
    hold := public.commit_offer_inventory_reservation(hold.id);
  elsif p_action = 'release' then
    hold := public.release_offer_inventory_reservation(hold.id);
  end if;
  return jsonb_build_object(
    'id',hold.id,'order_id',hold.order_id,'offer_id',hold.offer_id,
    'commerce_seller_id',hold.commerce_seller_id,'product_id',hold.product_id,
    'sku_id',hold.sku_id,'pack_quantity',snapshot.pack_quantity,
    'quantity',hold.quantity,'price_cents',hold.price_cents,
    'status',hold.status,'expires_at',hold.expires_at
  );
end;
$$;
revoke all on function public.order_inventory_v2(text,jsonb,uuid,integer)
  from public, anon, authenticated;
grant execute on function public.order_inventory_v2(text,jsonb,uuid,integer) to service_role;
