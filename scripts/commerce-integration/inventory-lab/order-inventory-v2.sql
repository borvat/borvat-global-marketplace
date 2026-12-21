-- Review candidate only, outside hosted migrations. Apply only as a unit in
-- a fresh local lab after the two checksum-pinned inventory inputs. Requires
-- the same controlled owner as the stock functions with full row visibility.
-- No data rewrite or change to the original RPCs or their permissions.

-- A cancellation can arrive before the first reservation, even when both
-- workers have recorded their intentions. Retain the decision for each
-- attempted order/offer pair, separate from a temporary release for retry.
create schema inventory_private_v2;
revoke all on schema inventory_private_v2 from public, anon, authenticated, service_role;
create table inventory_private_v2.keys (
  order_id text not null,
  offer_id text not null,
  line jsonb not null,
  closed_at timestamptz,
  primary key (order_id, offer_id)
);
revoke all on inventory_private_v2.keys from public, anon, authenticated, service_role;
alter table inventory_private_v2.keys enable row level security;
alter table inventory_private_v2.keys force row level security;

-- The legacy stock editor can change a pack on an existing offer. Earlier
-- reservations did not store pack size. Keep the original target usable for
-- a reversal even if an offer is withdrawn or the seller link is revoked.
create function public.guard_order_inventory_binding_v2()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_op = 'UPDATE' then
    if row(new.offer_id, new.seller_id, new.commerce_seller_id, new.product_id,
           new.sku_id, new.pack_quantity) is not distinct from
       row(old.offer_id, old.seller_id, old.commerce_seller_id, old.product_id,
           old.sku_id, old.pack_quantity) then return new; end if;
  end if;
  if row_security_active('public.offer_inventory_reservations') or exists (
    select 1 from public.offer_inventory_reservations
    where offer_id = old.offer_id and status in ('active','committed')
  ) then raise exception 'inventory_binding_in_use'; end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.guard_order_inventory_binding_v2()
  from public, anon, authenticated, service_role;
create trigger order_inventory_binding_v2
  before delete or update of offer_id,seller_id,commerce_seller_id,product_id,sku_id,pack_quantity
  on public.offer_inventory_snapshots
  for each row execute function public.guard_order_inventory_binding_v2();

create function public.order_inventory_v2(
  p_action text, p_line jsonb, p_reservation_id uuid, p_ttl_seconds integer
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  snapshot public.offer_inventory_snapshots;
  hold public.offer_inventory_reservations;
  ticket text := p_line->>'orderId';
  offer text := p_line->>'offerId';
  item_count integer;
  cents integer;
  keys constant text[] := array['orderId','offerId','sellerId','productId','skuId'];
  amounts constant text[] := array['quantity','packQuantity','expectedPriceCents'];
  -- A versioned pair disambiguates IDs containing colons and keeps older
  -- workflows outside the retry and compensation scope.
  op_key text := 'order-v2:' || jsonb_build_array(ticket,offer)::text;
  checked_at timestamptz;
  prior uuid;
  expired_count integer;
  binding inventory_private_v2.keys;
  receipt jsonb;
begin
  if auth.role() is distinct from 'service_role'
     or row_security_active('inventory_private_v2.keys')
     or row_security_active('public.offer_inventory_reservations')
     or row_security_active('public.offer_inventory_snapshots') then
    raise exception 'inventory_reservation_order_server_only';
  end if;
  if p_action is null or p_action not in ('reserve','commit','release','lookup','close')
     or (p_action in ('commit','release')) is distinct from (p_reservation_id is not null)
     or p_ttl_seconds is null or p_ttl_seconds not between 60 and 900
     or jsonb_typeof(p_line) is distinct from 'object' then
    raise exception 'inventory_request_invalid';
  end if;
  if (p_line - (keys || amounts)) <> '{}'::jsonb
     or exists (
       select from unnest(keys) k where jsonb_typeof(p_line->k) is distinct from 'string'
         or length(p_line->>k) not between 1 and 128
         or (p_line->>k) <> btrim(p_line->>k) or (p_line->>k) ~ '[[:cntrl:]]'
     ) or exists (
       select from unnest(amounts) k where jsonb_typeof(p_line->k) is distinct from 'number'
         or (p_line->>k) !~ '^[0-9]{1,10}$'
     ) then raise exception 'inventory_request_invalid'; end if;
  if (p_line->>'quantity')::bigint not between 1 and 10
     or (p_line->>'packQuantity')::bigint not between 1 and 2147483647
     or (p_line->>'expectedPriceCents')::bigint > 2147483647 then
    raise exception 'inventory_request_invalid';
  end if;
  item_count := (p_line->>'quantity')::integer;
  cents := (p_line->>'expectedPriceCents')::integer;

  -- The pair serializes creation with permanent cancellation. Always lock
  -- the pair before the offer, then the receipt and relevant seller link.
  if p_action in ('reserve','close') then
    insert into inventory_private_v2.keys(order_id, offer_id, line)
      values (ticket, offer, p_line) on conflict do nothing;
  end if;
  select * into binding from inventory_private_v2.keys
    where order_id = ticket and offer_id = offer for update;
  if not found then
    if p_action = 'lookup' then return null; end if;
    raise exception 'inventory_reservation_not_found';
  end if;
  if binding.line <> p_line then raise exception 'inventory_reservation_key_conflict'; end if;
  if binding.closed_at is not null and p_action in ('reserve','commit') then
    raise exception 'inventory_order_closed';
  end if;
  if p_action = 'close' then
    if binding.closed_at is null then
      update inventory_private_v2.keys set closed_at = clock_timestamp()
        where order_id = ticket and offer_id = offer;
    end if;
    -- This order attempted a write which never reached this key. It is
    -- valid to close even before a snapshot exists. Never acquire to undo.
    if not exists (
      select 1 from public.offer_inventory_reservations where idempotency_key = op_key
    ) then
      return jsonb_build_object('closed',true,'line',p_line,'receipt',null);
    end if;
  end if;

  select * into snapshot from public.offer_inventory_snapshots
    where offer_id = offer for update;
  if not found then raise exception 'inventory_snapshot_missing'; end if;
  if snapshot.commerce_seller_id is distinct from (p_line->>'sellerId')
     or snapshot.product_id is distinct from (p_line->>'productId')
     or snapshot.sku_id is distinct from (p_line->>'skuId')
     or snapshot.pack_quantity is distinct from (p_line->>'packQuantity')::integer then
    raise exception 'inventory_binding_changed';
  end if;

  select * into hold from public.offer_inventory_reservations
    where order_id = ticket and offer_id = offer
      and case when p_reservation_id is null then idempotency_key = op_key
               else id = p_reservation_id end
    for update;
  if not found and p_action <> 'reserve' then
    if p_action = 'lookup' then return null; end if;
    raise exception 'inventory_reservation_not_found';
  end if;
  if hold.id is not null and (
       hold.seller_id is distinct from snapshot.seller_id
       or hold.commerce_seller_id is distinct from snapshot.commerce_seller_id
       or hold.product_id is distinct from snapshot.product_id
       or hold.sku_id is distinct from snapshot.sku_id
       or hold.buyer_id is not null
       or (hold.idempotency_key <> op_key and not (
         hold.status in ('released','expired') and
         hold.idempotency_key = op_key || ':retired:' || hold.id::text))
       or hold.quantity <> item_count or hold.price_cents <> cents
     ) then raise exception 'inventory_reservation_key_conflict'; end if;

  -- Resolving an existing receipt and undoing it must remain possible when
  -- the shop is suspended. New effects serialize with a concurrent revocation.
  if p_action = 'reserve' or (p_action = 'commit' and hold.status = 'active') then
    perform 1 from public.seller_commerce_identities i
      where i.seller_id = snapshot.seller_id and i.commerce_seller_id = snapshot.commerce_seller_id
        and i.active for share;
    if not found then raise exception 'inventory_identity_not_linked'; end if;
  end if;

  -- now() is fixed at transaction start. A lock wait can cross the deadline.
  -- Expire under the same offer lock before asking the older RPC to act.
  checked_at := clock_timestamp();
  with expired as (
    update public.offer_inventory_reservations
      set status = 'expired', updated_at = checked_at
      where offer_id = offer and status = 'active' and expires_at <= checked_at
        and (p_action = 'reserve' or id = hold.id)
      returning quantity
  ) select coalesce(sum(quantity),0)::integer into expired_count from expired;
  if expired_count > 0 then
    update public.offer_inventory_snapshots
      set reserved_quantity = reserved_quantity - expired_count,
          version = version + 1, updated_at = checked_at
      where offer_id = offer;
    perform public.refresh_reel_promotion_for_offer(offer);
    perform public.record_inventory_alert(offer);
    if hold.status = 'active' and hold.expires_at <= checked_at then hold.status := 'expired'; end if;
  end if;

  if p_action = 'reserve' then
    if snapshot.offer_state <> 'published' then raise exception 'offer_unpublished'; end if;
    if snapshot.price_cents <> cents then raise exception 'price_changed'; end if;
    if exists (
      select from public.offer_inventory_reservations
      where order_id = ticket and offer_id = offer and idempotency_key <> op_key
        and status in ('active','committed')
    ) then raise exception 'inventory_reservation_key_conflict'; end if;
    prior := hold.id;
    hold := public.reserve_offer_inventory(ticket, null, offer, item_count, cents, op_key, p_ttl_seconds);
    if hold.id is distinct from prior then
      -- Give only a newly acquired hold its full lifetime from the decision.
      update public.offer_inventory_reservations
        set created_at = checked_at, updated_at = checked_at,
            expires_at = checked_at + make_interval(secs => p_ttl_seconds)
        where id = hold.id and status = 'active' returning * into strict hold;
    end if;
  elsif p_action = 'commit' and hold.status = 'active' then
    hold := public.commit_offer_inventory_reservation(hold.id);
  elsif p_action = 'release' and hold.status in ('active','committed') then
    hold := public.release_offer_inventory_reservation(hold.id);
  end if;
  receipt := jsonb_build_object(
    'id',hold.id,'order_id',hold.order_id,'offer_id',hold.offer_id,
    'commerce_seller_id',hold.commerce_seller_id,'product_id',hold.product_id,
    'sku_id',hold.sku_id,'pack_quantity',snapshot.pack_quantity,
    'quantity',hold.quantity,'price_cents',hold.price_cents,
    'status',hold.status,'expires_at',hold.expires_at
  );
  if p_action = 'close' then
    return jsonb_build_object('closed',true,'line',p_line,'receipt',receipt);
  end if;
  return receipt;
end;
$$;
revoke all on function public.order_inventory_v2(text,jsonb,uuid,integer)
  from public, anon, authenticated;
grant execute on function public.order_inventory_v2(text,jsonb,uuid,integer) to service_role;
