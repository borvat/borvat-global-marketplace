-- BORVAT bundle / quantity offers. Additive only; NOT applied by this PR.
-- Seller-defined quantity tiers are bound to the server-owned inventory
-- snapshot for the same seller+offer. A tier can only lower (or equal) the
-- snapshot unit price; the client never supplies a discount. Shipping is
-- quoted once per seller group (unified within a seller), never merged
-- across sellers, so one seller cannot subsidise another's parcel.

create table if not exists public.offer_quantity_tiers (
  seller_id uuid not null,
  commerce_seller_id text not null check (length(trim(commerce_seller_id)) > 0),
  offer_id text not null check (length(trim(offer_id)) > 0),
  min_quantity integer not null check (min_quantity >= 2 and min_quantity <= 10),
  unit_price_cents integer not null check (unit_price_cents > 0),
  active boolean not null default true,
  version bigint not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (seller_id, offer_id, min_quantity),
  foreign key (seller_id, offer_id)
    references public.offer_inventory_snapshots (seller_id, offer_id)
    on delete cascade
);

create index if not exists offer_quantity_tiers_offer_idx
  on public.offer_quantity_tiers (offer_id, active, min_quantity);

alter table public.offer_quantity_tiers enable row level security;
alter table public.offer_quantity_tiers force row level security;

drop policy if exists offer_quantity_tiers_select_own on public.offer_quantity_tiers;
create policy offer_quantity_tiers_select_own
on public.offer_quantity_tiers for select to authenticated
using (seller_id = auth.uid());

revoke all on public.offer_quantity_tiers from public, anon, authenticated;
grant select on public.offer_quantity_tiers to authenticated;
grant all on public.offer_quantity_tiers to service_role;

-- Public projection: only tiers on published, in-stock snapshots, with the
-- base snapshot price so any saving shown is arithmetic, not a claim.
create or replace view public.offer_quantity_tiers_public
with (security_barrier = true, security_invoker = false) as
select
  t.commerce_seller_id,
  s.product_id,
  t.offer_id,
  s.sku_id,
  s.pack_quantity,
  s.price_cents as base_unit_price_cents,
  t.min_quantity,
  t.unit_price_cents as tier_unit_price_cents,
  greatest(0, s.on_hand_quantity - s.reserved_quantity) as available_quantity,
  (greatest(0, s.on_hand_quantity - s.reserved_quantity) > 0
    and greatest(0, s.on_hand_quantity - s.reserved_quantity) <= s.low_stock_threshold)
    as is_low_stock
from public.offer_quantity_tiers t
join public.offer_inventory_snapshots s
  on s.seller_id = t.seller_id and s.offer_id = t.offer_id
where t.active
  and s.offer_state = 'published'
  and s.on_hand_quantity - s.reserved_quantity > 0
  and t.unit_price_cents <= s.price_cents;

revoke all on public.offer_quantity_tiers_public from public, anon, authenticated, service_role;
grant select on public.offer_quantity_tiers_public to anon, authenticated, service_role;

-- Seller (own linked identity only) or admin/service defines a tier.
-- Monotonicity is enforced against neighbouring tiers of the same offer:
-- a higher quantity threshold may never carry a higher unit price.
create or replace function public.upsert_offer_quantity_tier(p_record jsonb)
returns public.offer_quantity_tiers
language plpgsql security definer set search_path = public as $$
declare
  v_row public.offer_quantity_tiers;
  v_seller uuid := (p_record ->> 'seller_id')::uuid;
  v_offer text := p_record ->> 'offer_id';
  v_min integer := (p_record ->> 'min_quantity')::integer;
  v_price integer := (p_record ->> 'unit_price_cents')::integer;
  v_snapshot public.offer_inventory_snapshots;
begin
  if auth.role() <> 'service_role' and not public.reels_is_admin()
     and auth.uid() is distinct from v_seller then
    raise exception 'bundle_tier_forbidden';
  end if;
  if v_min is null or v_min < 2 or v_min > 10 then
    raise exception 'bundle_tier_min_quantity_invalid';
  end if;
  if v_price is null or v_price < 1 then
    raise exception 'bundle_tier_price_invalid';
  end if;
  select * into v_snapshot from public.offer_inventory_snapshots
  where seller_id = v_seller and offer_id = v_offer for update;
  if v_snapshot.offer_id is null then raise exception 'inventory_snapshot_missing'; end if;
  if v_snapshot.commerce_seller_id is distinct from (p_record ->> 'commerce_seller_id') then
    raise exception 'bundle_tier_identity_mismatch';
  end if;
  if not exists (
    select 1 from public.seller_commerce_identities identity
    where identity.seller_id = v_seller
      and identity.commerce_seller_id = v_snapshot.commerce_seller_id
      and identity.active
  ) then
    raise exception 'inventory_identity_not_linked';
  end if;
  if v_price > v_snapshot.price_cents then
    raise exception 'bundle_tier_price_above_base';
  end if;
  if exists (
    select 1 from public.offer_quantity_tiers t
    where t.seller_id = v_seller and t.offer_id = v_offer and t.active
      and ((t.min_quantity < v_min and t.unit_price_cents < v_price)
        or (t.min_quantity > v_min and t.unit_price_cents > v_price))
  ) then
    raise exception 'bundle_tier_not_monotonic';
  end if;

  insert into public.offer_quantity_tiers (
    seller_id, commerce_seller_id, offer_id, min_quantity, unit_price_cents, active, updated_at
  ) values (
    v_seller, v_snapshot.commerce_seller_id, v_offer, v_min, v_price, true, now()
  )
  on conflict (seller_id, offer_id, min_quantity) do update set
    commerce_seller_id = excluded.commerce_seller_id,
    unit_price_cents = excluded.unit_price_cents,
    active = true,
    version = offer_quantity_tiers.version + 1,
    updated_at = now()
  returning * into v_row;
  return v_row;
end;
$$;
revoke execute on function public.upsert_offer_quantity_tier(jsonb) from public, anon;
grant execute on function public.upsert_offer_quantity_tier(jsonb) to authenticated, service_role;

create or replace function public.deactivate_offer_quantity_tier(
  p_offer_id text,
  p_min_quantity integer
)
returns public.offer_quantity_tiers
language plpgsql security definer set search_path = public as $$
declare
  v_row public.offer_quantity_tiers;
begin
  update public.offer_quantity_tiers
     set active = false, version = version + 1, updated_at = now()
   where offer_id = p_offer_id and min_quantity = p_min_quantity
     and (auth.role() = 'service_role' or public.reels_is_admin() or seller_id = auth.uid())
  returning * into v_row;
  if v_row.offer_id is null then raise exception 'bundle_tier_not_found'; end if;
  return v_row;
end;
$$;
revoke execute on function public.deactivate_offer_quantity_tier(text, integer) from public, anon;
grant execute on function public.deactivate_offer_quantity_tier(text, integer)
  to authenticated, service_role;

-- Server-authoritative bundle quote. Order server (service role) only.
-- Locks every snapshot, rechecks publication/stock, applies the best tier
-- the quantity actually reaches, and charges shipping once per seller
-- group under the current test tariff (standaard free from EUR 50).
create or replace function public.quote_bundle_cart(
  p_lines jsonb,
  p_shipping_method text default 'standaard'
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_line jsonb;
  v_snapshot public.offer_inventory_snapshots;
  v_quantity integer;
  v_unit integer;
  v_tier_min integer;
  v_lines jsonb := '[]'::jsonb;
  v_groups jsonb;
  v_subtotal integer := 0;
  v_shipping integer := 0;
  v_seen text[] := '{}';
begin
  if auth.role() <> 'service_role' then
    raise exception 'bundle_quote_order_server_only';
  end if;
  if p_shipping_method not in ('standaard', 'express') then
    raise exception 'bundle_quote_shipping_method_invalid';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array'
     or jsonb_array_length(p_lines) < 1 or jsonb_array_length(p_lines) > 30 then
    raise exception 'bundle_quote_lines_invalid';
  end if;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_quantity := (v_line ->> 'quantity')::integer;
    if v_quantity is null or v_quantity < 1 or v_quantity > 10 then
      raise exception 'bundle_quote_quantity_invalid';
    end if;
    if (v_line ->> 'offer_id') = any (v_seen) then
      raise exception 'bundle_quote_duplicate_offer';
    end if;
    v_seen := v_seen || (v_line ->> 'offer_id');

    select * into v_snapshot from public.offer_inventory_snapshots
    where offer_id = v_line ->> 'offer_id' for update;
    if v_snapshot.offer_id is null then raise exception 'inventory_snapshot_missing'; end if;
    if v_snapshot.offer_state <> 'published' then raise exception 'offer_unpublished'; end if;
    if v_quantity > v_snapshot.on_hand_quantity - v_snapshot.reserved_quantity then
      raise exception 'out_of_stock';
    end if;

    select t.unit_price_cents, t.min_quantity into v_unit, v_tier_min
    from public.offer_quantity_tiers t
    where t.seller_id = v_snapshot.seller_id and t.offer_id = v_snapshot.offer_id
      and t.active and t.min_quantity <= v_quantity
      and t.unit_price_cents <= v_snapshot.price_cents
    order by t.min_quantity desc
    limit 1;
    v_unit := coalesce(v_unit, v_snapshot.price_cents);

    v_subtotal := v_subtotal + v_unit * v_quantity;
    v_lines := v_lines || jsonb_build_object(
      'offer_id', v_snapshot.offer_id,
      'product_id', v_snapshot.product_id,
      'sku_id', v_snapshot.sku_id,
      'commerce_seller_id', v_snapshot.commerce_seller_id,
      'pack_quantity', v_snapshot.pack_quantity,
      'quantity', v_quantity,
      'base_unit_price_cents', v_snapshot.price_cents,
      'unit_price_cents', v_unit,
      'tier_min_quantity', v_tier_min,
      'line_total_cents', v_unit * v_quantity,
      'saving_cents', (v_snapshot.price_cents - v_unit) * v_quantity
    );
  end loop;

  select coalesce(jsonb_agg(group_row order by group_row ->> 'commerce_seller_id'), '[]'::jsonb),
         coalesce(sum((group_row ->> 'shipping_cents')::integer), 0)
    into v_groups, v_shipping
  from (
    select jsonb_build_object(
      'commerce_seller_id', seller,
      'subtotal_cents', seller_subtotal,
      'shipping_cents', case
        when p_shipping_method = 'express' then 795
        when seller_subtotal >= 5000 then 0
        else 495
      end
    ) as group_row
    from (
      select line ->> 'commerce_seller_id' as seller,
             sum((line ->> 'line_total_cents')::integer) as seller_subtotal
      from jsonb_array_elements(v_lines) line
      group by line ->> 'commerce_seller_id'
    ) grouped
  ) groups;

  return jsonb_build_object(
    'lines', v_lines,
    'seller_groups', v_groups,
    'shipping_method', p_shipping_method,
    'shipping_policy', 'borvat-eur-test-v1',
    'subtotal_cents', v_subtotal,
    'shipping_cents', v_shipping,
    'total_cents', v_subtotal + v_shipping,
    'saving_cents', (select coalesce(sum((line ->> 'saving_cents')::integer), 0)
                     from jsonb_array_elements(v_lines) line)
  );
end;
$$;
revoke execute on function public.quote_bundle_cart(jsonb, text)
  from public, anon, authenticated;
grant execute on function public.quote_bundle_cart(jsonb, text) to service_role;
