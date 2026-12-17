-- BORVAT unified inventory MVP. Additive only; NOT applied by this PR.
-- One server-owned price/stock snapshot per offer/variant drives product,
-- reel promotion and cart. Sellers read only their own rows and cannot write
-- tables directly; mutations go through the functions below. Reservations
-- lock the snapshot row so concurrent buyers cannot oversell.

create table if not exists public.offer_inventory_snapshots (
  seller_id uuid not null references auth.users(id) on delete cascade,
  commerce_seller_id text not null check (length(trim(commerce_seller_id)) > 0),
  product_id text not null check (length(trim(product_id)) > 0),
  offer_id text not null check (length(trim(offer_id)) > 0),
  sku_id text not null check (length(trim(sku_id)) > 0),
  variant_name text not null check (length(trim(variant_name)) > 0),
  pack_quantity integer not null check (pack_quantity > 0),
  price_cents integer not null check (price_cents >= 0),
  on_hand_quantity integer not null check (on_hand_quantity >= 0),
  reserved_quantity integer not null default 0 check (reserved_quantity >= 0),
  low_stock_threshold integer not null default 3 check (low_stock_threshold >= 0),
  offer_state text not null check (offer_state in ('published','draft','review')),
  version bigint not null default 1 check (version > 0),
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (seller_id, offer_id),
  unique (commerce_seller_id, offer_id),
  unique (offer_id),
  check (reserved_quantity <= on_hand_quantity)
);

create table if not exists public.offer_inventory_reservations (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references auth.users(id) on delete cascade,
  commerce_seller_id text not null,
  product_id text not null,
  offer_id text not null,
  sku_id text not null,
  quantity integer not null check (quantity > 0),
  price_cents integer not null check (price_cents >= 0),
  status text not null default 'active'
    check (status in ('active','committed','released','expired')),
  buyer_id uuid references auth.users(id) on delete set null,
  order_id text not null check (length(trim(order_id)) > 0),
  idempotency_key text not null check (length(trim(idempotency_key)) > 0),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (idempotency_key)
);

create table if not exists public.offer_inventory_alerts (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references auth.users(id) on delete cascade,
  commerce_seller_id text not null,
  offer_id text not null,
  sku_id text not null,
  alert_type text not null check (alert_type in ('low_stock','out_of_stock')),
  available_quantity integer not null check (available_quantity >= 0),
  threshold integer not null check (threshold >= 0),
  acknowledged_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.reel_promotion_pauses (
  reel_id uuid primary key references public.product_reels(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  offer_id text not null,
  reason text not null check (reason in ('out_of_stock','price_changed','offer_unpublished')),
  active boolean not null default true,
  paused_at timestamptz not null default now(),
  resumed_at timestamptz,
  updated_at timestamptz not null default now(),
  check (active or resumed_at is not null)
);

create index if not exists offer_inventory_snapshots_seller_idx
  on public.offer_inventory_snapshots (seller_id, commerce_seller_id, offer_state);
create index if not exists offer_inventory_reservations_offer_idx
  on public.offer_inventory_reservations (offer_id, status, expires_at);
create index if not exists offer_inventory_alerts_seller_idx
  on public.offer_inventory_alerts (seller_id, created_at desc);
create index if not exists reel_promotion_pauses_offer_idx
  on public.reel_promotion_pauses (offer_id, active);

alter table public.offer_inventory_snapshots enable row level security;
alter table public.offer_inventory_snapshots force row level security;
alter table public.offer_inventory_reservations enable row level security;
alter table public.offer_inventory_reservations force row level security;
alter table public.offer_inventory_alerts enable row level security;
alter table public.offer_inventory_alerts force row level security;
alter table public.reel_promotion_pauses enable row level security;
alter table public.reel_promotion_pauses force row level security;

drop policy if exists offer_inventory_snapshots_select_own on public.offer_inventory_snapshots;
create policy offer_inventory_snapshots_select_own
on public.offer_inventory_snapshots for select to authenticated
using (seller_id = auth.uid());
drop policy if exists offer_inventory_reservations_select_own on public.offer_inventory_reservations;
create policy offer_inventory_reservations_select_own
on public.offer_inventory_reservations for select to authenticated
using (seller_id = auth.uid() or buyer_id = auth.uid());
drop policy if exists offer_inventory_alerts_select_own on public.offer_inventory_alerts;
create policy offer_inventory_alerts_select_own
on public.offer_inventory_alerts for select to authenticated
using (seller_id = auth.uid());
drop policy if exists reel_promotion_pauses_select_own on public.reel_promotion_pauses;
create policy reel_promotion_pauses_select_own
on public.reel_promotion_pauses for select to authenticated
using (seller_id = auth.uid());

revoke insert, update, delete on public.offer_inventory_snapshots from anon, authenticated;
revoke insert, update, delete on public.offer_inventory_reservations from anon, authenticated;
revoke insert, update, delete on public.offer_inventory_alerts from anon, authenticated;
revoke insert, update, delete on public.reel_promotion_pauses from anon, authenticated;
revoke select on public.offer_inventory_snapshots, public.offer_inventory_reservations,
  public.offer_inventory_alerts, public.reel_promotion_pauses from anon;
grant select on public.offer_inventory_snapshots, public.offer_inventory_reservations,
  public.offer_inventory_alerts, public.reel_promotion_pauses to authenticated;
grant all on public.offer_inventory_snapshots, public.offer_inventory_reservations,
  public.offer_inventory_alerts, public.reel_promotion_pauses to service_role;

-- Public projection: price and availability only, no seller-private detail.
create or replace view public.offer_inventory_public
with (security_invoker = false) as
select seller_id, commerce_seller_id, product_id, offer_id, sku_id,
       variant_name, pack_quantity, price_cents, on_hand_quantity,
       reserved_quantity,
       greatest(0, on_hand_quantity - reserved_quantity) as available_quantity,
       low_stock_threshold, offer_state, version, updated_at
from public.offer_inventory_snapshots;

revoke all on public.offer_inventory_public from public;
grant select on public.offer_inventory_public to anon, authenticated, service_role;

-- Refresh reel promotion from the snapshot: pause on out-of-stock, price
-- change or unpublish; resume automatically when sellable at reel price.
create or replace function public.refresh_reel_promotion_for_offer(p_offer_id text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_snapshot public.offer_inventory_snapshots;
  v_reel public.product_reels;
  v_reason text;
begin
  select * into v_snapshot from public.offer_inventory_snapshots where offer_id = p_offer_id;
  if v_snapshot.offer_id is null then return; end if;
  perform set_config('app.reels_server_write', 'on', true);
  for v_reel in
    select * from public.product_reels
    where offer_id = p_offer_id and seller_id = v_snapshot.seller_id
      and status = 'published'
  loop
    v_reason := case
      when v_snapshot.offer_state <> 'published' then 'offer_unpublished'
      when v_snapshot.on_hand_quantity - v_snapshot.reserved_quantity < 1 then 'out_of_stock'
      when v_snapshot.price_cents <> v_reel.price_cents_snapshot then 'price_changed'
      else null
    end;
    update public.product_reels
       set offer_state = case when v_snapshot.offer_state = 'published'
                              then 'published' else 'unpublished' end,
           current_price_cents = v_snapshot.price_cents,
           stock_quantity = greatest(0, v_snapshot.on_hand_quantity - v_snapshot.reserved_quantity),
           offer_state_checked_at = now()
     where id = v_reel.id;
    if v_reason is null then
      update public.reel_promotion_pauses
         set active = false, resumed_at = now(), updated_at = now()
       where reel_id = v_reel.id and active;
    else
      insert into public.reel_promotion_pauses (reel_id, seller_id, offer_id, reason, active)
      values (v_reel.id, v_reel.seller_id, p_offer_id, v_reason, true)
      on conflict (reel_id) do update set
        reason = excluded.reason, active = true,
        paused_at = case when reel_promotion_pauses.active
                         then reel_promotion_pauses.paused_at else now() end,
        resumed_at = null, updated_at = now();
    end if;
  end loop;
end;
$$;
revoke execute on function public.refresh_reel_promotion_for_offer(text) from public, anon, authenticated;
grant execute on function public.refresh_reel_promotion_for_offer(text) to service_role;

create or replace function public.record_inventory_alert(p_offer_id text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_snapshot public.offer_inventory_snapshots;
  v_available integer;
  v_type text;
begin
  select * into v_snapshot from public.offer_inventory_snapshots where offer_id = p_offer_id;
  if v_snapshot.offer_id is null or v_snapshot.offer_state <> 'published' then return; end if;
  v_available := greatest(0, v_snapshot.on_hand_quantity - v_snapshot.reserved_quantity);
  v_type := case
    when v_available < 1 then 'out_of_stock'
    when v_available <= v_snapshot.low_stock_threshold then 'low_stock'
    else null
  end;
  if v_type is null then return; end if;
  -- One open alert per offer/type until acknowledged or stock recovers.
  if exists (
    select 1 from public.offer_inventory_alerts
    where offer_id = p_offer_id and alert_type = v_type and acknowledged_at is null
      and created_at > now() - interval '24 hours'
  ) then return; end if;
  insert into public.offer_inventory_alerts (
    seller_id, commerce_seller_id, offer_id, sku_id, alert_type,
    available_quantity, threshold
  ) values (
    v_snapshot.seller_id, v_snapshot.commerce_seller_id, p_offer_id,
    v_snapshot.sku_id, v_type, v_available, v_snapshot.low_stock_threshold
  );
end;
$$;
revoke execute on function public.record_inventory_alert(text) from public, anon, authenticated;
grant execute on function public.record_inventory_alert(text) to service_role;

-- Seller (own linked identity only) or admin/service upserts the snapshot.
-- Reserved quantity is server-maintained and never accepted from the caller.
create or replace function public.upsert_offer_inventory_snapshot(p_record jsonb)
returns public.offer_inventory_snapshots
language plpgsql security definer set search_path = public as $$
declare
  v_row public.offer_inventory_snapshots;
  v_seller uuid := (p_record ->> 'seller_id')::uuid;
begin
  if auth.role() <> 'service_role' and not public.reels_is_admin()
     and auth.uid() is distinct from v_seller then
    raise exception 'inventory_snapshot_forbidden';
  end if;
  if not exists (
    select 1 from public.seller_commerce_identities identity
    where identity.seller_id = v_seller
      and identity.commerce_seller_id = p_record ->> 'commerce_seller_id'
      and identity.active
  ) then
    raise exception 'inventory_identity_not_linked';
  end if;

  insert into public.offer_inventory_snapshots (
    seller_id, commerce_seller_id, product_id, offer_id, sku_id,
    variant_name, pack_quantity, price_cents, on_hand_quantity,
    low_stock_threshold, offer_state, updated_by, updated_at
  ) values (
    v_seller, p_record ->> 'commerce_seller_id', p_record ->> 'product_id',
    p_record ->> 'offer_id', p_record ->> 'sku_id', p_record ->> 'variant_name',
    (p_record ->> 'pack_quantity')::integer, (p_record ->> 'price_cents')::integer,
    (p_record ->> 'on_hand_quantity')::integer,
    coalesce((p_record ->> 'low_stock_threshold')::integer, 3),
    p_record ->> 'offer_state', auth.uid(), now()
  )
  on conflict (seller_id, offer_id) do update set
    commerce_seller_id = excluded.commerce_seller_id,
    product_id = excluded.product_id,
    sku_id = excluded.sku_id,
    variant_name = excluded.variant_name,
    pack_quantity = excluded.pack_quantity,
    price_cents = excluded.price_cents,
    on_hand_quantity = greatest(excluded.on_hand_quantity,
                               offer_inventory_snapshots.reserved_quantity),
    low_stock_threshold = excluded.low_stock_threshold,
    offer_state = excluded.offer_state,
    version = offer_inventory_snapshots.version + 1,
    updated_by = excluded.updated_by,
    updated_at = now()
  returning * into v_row;

  perform public.refresh_reel_promotion_for_offer(v_row.offer_id);
  perform public.record_inventory_alert(v_row.offer_id);
  return v_row;
end;
$$;
revoke execute on function public.upsert_offer_inventory_snapshot(jsonb) from public, anon;
grant execute on function public.upsert_offer_inventory_snapshot(jsonb) to authenticated, service_role;

-- Atomic reservation: lock the snapshot, expire stale holds, then check
-- availability. Idempotent on the caller key.
create or replace function public.reserve_offer_inventory(
  p_order_id text,
  p_buyer_id uuid,
  p_offer_id text,
  p_quantity integer,
  p_expected_price_cents integer,
  p_idempotency_key text,
  p_ttl_seconds integer default 900
)
returns public.offer_inventory_reservations
language plpgsql security definer set search_path = public as $$
declare
  v_snapshot public.offer_inventory_snapshots;
  v_reservation public.offer_inventory_reservations;
begin
  -- Reservations are created only by the order server (service role) as
  -- part of placing an order. Browser/buyer/seller clients cannot call this.
  if auth.role() <> 'service_role' then
    raise exception 'inventory_reservation_order_server_only';
  end if;
  if p_order_id is null or length(trim(p_order_id)) = 0 then
    raise exception 'inventory_reservation_order_required';
  end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception 'inventory_reservation_quantity_invalid';
  end if;
  if p_idempotency_key is null or length(trim(p_idempotency_key)) = 0 then
    raise exception 'inventory_reservation_key_required';
  end if;
  -- Lock first: concurrent order-server calls for the last unit serialize
  -- here, so only the first can reserve it and the second sees available=0.
  select * into v_snapshot from public.offer_inventory_snapshots
  where offer_id = p_offer_id for update;
  if v_snapshot.offer_id is null then raise exception 'inventory_snapshot_missing'; end if;

  select * into v_reservation from public.offer_inventory_reservations
  where idempotency_key = p_idempotency_key;
  if v_reservation.id is not null then
    if v_reservation.order_id <> p_order_id
       or v_reservation.offer_id <> p_offer_id
       or v_reservation.quantity <> p_quantity then
      raise exception 'inventory_reservation_key_conflict';
    end if;
    if v_reservation.status in ('active', 'committed')
       and not (v_reservation.status = 'active' and v_reservation.expires_at <= now()) then
      return v_reservation;
    end if;
    -- Released/expired hold for the same order+offer (e.g. retry after a
    -- partial failure released it): retire its key and reserve afresh
    -- below instead of resurrecting the dead hold.
    update public.offer_inventory_reservations
       set status = case when status = 'active' then 'expired' else status end,
           idempotency_key = idempotency_key || ':retired:' || id::text,
           updated_at = now()
     where id = v_reservation.id;
  end if;

  update public.offer_inventory_reservations
     set status = 'expired', updated_at = now()
   where offer_id = p_offer_id and status = 'active' and expires_at <= now();
  update public.offer_inventory_snapshots snapshot
     set reserved_quantity = coalesce((
           select sum(quantity) from public.offer_inventory_reservations
           where offer_id = p_offer_id and status = 'active'), 0),
         updated_at = now()
   where snapshot.offer_id = p_offer_id
   returning * into v_snapshot;

  if v_snapshot.offer_state <> 'published' then raise exception 'offer_unpublished'; end if;
  if p_expected_price_cents is not null and p_expected_price_cents <> v_snapshot.price_cents then
    raise exception 'price_changed';
  end if;
  if p_quantity > v_snapshot.on_hand_quantity - v_snapshot.reserved_quantity then
    raise exception 'out_of_stock';
  end if;

  insert into public.offer_inventory_reservations (
    seller_id, commerce_seller_id, product_id, offer_id, sku_id, quantity,
    price_cents, buyer_id, order_id, idempotency_key, expires_at
  ) values (
    v_snapshot.seller_id, v_snapshot.commerce_seller_id, v_snapshot.product_id,
    p_offer_id, v_snapshot.sku_id, p_quantity, v_snapshot.price_cents,
    p_buyer_id, p_order_id, p_idempotency_key,
    now() + make_interval(secs => least(greatest(coalesce(p_ttl_seconds, 900), 60), 86400))
  ) returning * into v_reservation;

  update public.offer_inventory_snapshots
     set reserved_quantity = reserved_quantity + p_quantity,
         version = version + 1, updated_at = now()
   where offer_id = p_offer_id;
  perform public.refresh_reel_promotion_for_offer(p_offer_id);
  perform public.record_inventory_alert(p_offer_id);
  return v_reservation;
end;
$$;
revoke execute on function public.reserve_offer_inventory(text, uuid, text, integer, integer, text, integer)
  from public, anon, authenticated;
grant execute on function public.reserve_offer_inventory(text, uuid, text, integer, integer, text, integer)
  to service_role;

create or replace function public.release_offer_inventory_reservation(p_reservation_id uuid)
returns public.offer_inventory_reservations
language plpgsql security definer set search_path = public as $$
declare
  v_reservation public.offer_inventory_reservations;
  v_prior_status text;
begin
  select * into v_reservation from public.offer_inventory_reservations
  where id = p_reservation_id for update;
  if v_reservation.id is null then raise exception 'inventory_reservation_not_found'; end if;
  if auth.role() <> 'service_role' then
    raise exception 'inventory_reservation_order_server_only';
  end if;
  if v_reservation.status not in ('active', 'committed') then
    return v_reservation;
  end if;
  v_prior_status := v_reservation.status;
  update public.offer_inventory_reservations
     set status = 'released', updated_at = now()
   where id = p_reservation_id returning * into v_reservation;
  if v_prior_status = 'active' then
    update public.offer_inventory_snapshots
       set reserved_quantity = greatest(0, reserved_quantity - v_reservation.quantity),
           version = version + 1, updated_at = now()
     where offer_id = v_reservation.offer_id;
  else
    -- Committed hold released by an unpaid cancellation, payment failure
    -- or expiry: commit already deducted on-hand, so restock it.
    update public.offer_inventory_snapshots
       set on_hand_quantity = on_hand_quantity + v_reservation.quantity,
           version = version + 1, updated_at = now()
     where offer_id = v_reservation.offer_id;
  end if;
  perform public.refresh_reel_promotion_for_offer(v_reservation.offer_id);
  perform public.record_inventory_alert(v_reservation.offer_id);
  return v_reservation;
end;
$$;
revoke execute on function public.release_offer_inventory_reservation(uuid)
  from public, anon, authenticated;
grant execute on function public.release_offer_inventory_reservation(uuid)
  to service_role;

-- Commit on confirmed order only (order server/service role): stock leaves on-hand.
create or replace function public.commit_offer_inventory_reservation(p_reservation_id uuid)
returns public.offer_inventory_reservations
language plpgsql security definer set search_path = public as $$
declare
  v_reservation public.offer_inventory_reservations;
begin
  if auth.role() <> 'service_role' then
    raise exception 'inventory_reservation_order_server_only';
  end if;
  select * into v_reservation from public.offer_inventory_reservations
  where id = p_reservation_id for update;
  if v_reservation.id is null then raise exception 'inventory_reservation_not_found'; end if;
  if v_reservation.status <> 'active' then return v_reservation; end if;
  if v_reservation.expires_at <= now() then
    -- Still marked active but past its deadline: never commit. Free the
    -- hold and return the expired row; the order-server helper treats any
    -- non-committed result as a rejection. (Raising here would roll back
    -- the expiry cleanup in the same transaction.)
    update public.offer_inventory_reservations
       set status = 'expired', updated_at = now()
     where id = p_reservation_id returning * into v_reservation;
    update public.offer_inventory_snapshots
       set reserved_quantity = greatest(0, reserved_quantity - v_reservation.quantity),
           version = version + 1, updated_at = now()
     where offer_id = v_reservation.offer_id;
    perform public.refresh_reel_promotion_for_offer(v_reservation.offer_id);
    perform public.record_inventory_alert(v_reservation.offer_id);
    return v_reservation;
  end if;
  update public.offer_inventory_reservations
     set status = 'committed', updated_at = now()
   where id = p_reservation_id returning * into v_reservation;
  update public.offer_inventory_snapshots
     set on_hand_quantity = greatest(0, on_hand_quantity - v_reservation.quantity),
         reserved_quantity = greatest(0, reserved_quantity - v_reservation.quantity),
         version = version + 1, updated_at = now()
   where offer_id = v_reservation.offer_id;
  perform public.refresh_reel_promotion_for_offer(v_reservation.offer_id);
  perform public.record_inventory_alert(v_reservation.offer_id);
  return v_reservation;
end;
$$;
revoke execute on function public.commit_offer_inventory_reservation(uuid)
  from public, anon, authenticated;
grant execute on function public.commit_offer_inventory_reservation(uuid)
  to service_role;
