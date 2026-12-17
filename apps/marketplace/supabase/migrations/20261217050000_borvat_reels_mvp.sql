-- BORVAT Reels MVP. Additive only; does not alter existing product/checkout tables.
create table if not exists public.seller_reel_entitlements (
  seller_id uuid primary key references auth.users(id) on delete cascade,
  tier text not null default 'standard' check (tier in ('standard','vip')),
  monthly_generation_limit integer not null default 0 check (monthly_generation_limit >= 0),
  generations_used_this_month integer not null default 0 check (generations_used_this_month >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Server-provisioned mapping from an authenticated seller to the commerce
-- seller identity used by the #39 offer surface. Clients can read their own
-- mapping but cannot create or change it; without it, reel inserts fail closed.
create table if not exists public.seller_commerce_identities (
  seller_id uuid not null references auth.users(id) on delete cascade,
  commerce_seller_id text not null check (length(trim(commerce_seller_id)) > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (seller_id, commerce_seller_id)
);

create table if not exists public.product_reels (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references auth.users(id) on delete cascade,
  commerce_seller_id text not null,
  product_id text not null,
  offer_id text not null,
  sku_id text not null,
  variant_name text not null,
  pack_quantity integer not null default 1 check (pack_quantity >= 1),
  source text not null check (source in ('seller_upload','vip_generated')),
  variant text check (variant is null or variant in ('introduction','real_use','pre_purchase_question')),
  status text not null default 'pending_review'
    check (status in ('draft','queued_generation','pending_review','published','paused','rejected')),
  title text not null check (length(trim(title)) > 0),
  caption text not null check (length(trim(caption)) > 0),
  media_url text,
  poster_url text,
  duration_seconds numeric check (duration_seconds is null or duration_seconds > 0),
  width integer check (width is null or width > 0),
  height integer check (height is null or height > 0),
  price_cents_snapshot integer not null check (price_cents_snapshot >= 0),
  -- Server-maintained offer state. Public visibility fails closed until the
  -- commerce sync confirms the bound offer is published, in stock and still
  -- at the snapshot price.
  offer_state text not null default 'unknown'
    check (offer_state in ('unknown','published','unpublished')),
  current_price_cents integer check (current_price_cents is null or current_price_cents >= 0),
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  offer_state_checked_at timestamptz,
  rights_consent boolean not null default false,
  moderation_reasons text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'published' or (media_url is not null and rights_consent))
);

create table if not exists public.reel_events (
  id uuid primary key default gen_random_uuid(),
  reel_id uuid not null references public.product_reels(id) on delete cascade,
  product_id text not null,
  offer_id text not null,
  seller_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (event_type in ('view','complete','product_click','add_to_cart')),
  channel text not null default 'borvat' check (channel in ('borvat','facebook','instagram','youtube','tiktok')),
  session_id text not null,
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.reel_sync_jobs (
  id uuid primary key default gen_random_uuid(),
  reel_id uuid not null references public.product_reels(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  product_id text not null,
  offer_id text not null,
  channel text not null check (channel in ('facebook','instagram','youtube','tiktok')),
  status text not null default 'queued' check (status in ('queued','skipped','published','failed')),
  tracking_code text not null,
  product_url text not null,
  caption text not null,
  idempotency_key text not null unique,
  external_id text,
  external_url text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists product_reels_published_created_idx
  on public.product_reels (status, created_at desc);
create index if not exists product_reels_product_status_idx
  on public.product_reels (product_id, status, created_at desc);
create index if not exists product_reels_seller_created_idx
  on public.product_reels (seller_id, created_at desc);
create index if not exists product_reels_offer_status_idx
  on public.product_reels (offer_id, status, created_at desc);
create index if not exists reel_events_reel_type_created_idx
  on public.reel_events (reel_id, event_type, created_at desc);
create index if not exists reel_sync_jobs_status_channel_idx
  on public.reel_sync_jobs (status, channel, created_at);

create or replace function public.reels_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists product_reels_set_updated_at on public.product_reels;
create trigger product_reels_set_updated_at
before update on public.product_reels
for each row execute function public.reels_set_updated_at();

drop trigger if exists reel_sync_jobs_set_updated_at on public.reel_sync_jobs;
create trigger reel_sync_jobs_set_updated_at
before update on public.reel_sync_jobs
for each row execute function public.reels_set_updated_at();

alter table public.seller_reel_entitlements enable row level security;
alter table public.seller_reel_entitlements force row level security;
alter table public.seller_commerce_identities enable row level security;
alter table public.seller_commerce_identities force row level security;
alter table public.product_reels enable row level security;
alter table public.product_reels force row level security;
alter table public.reel_events enable row level security;
alter table public.reel_events force row level security;
alter table public.reel_sync_jobs enable row level security;
alter table public.reel_sync_jobs force row level security;

drop policy if exists seller_reel_entitlements_select_own on public.seller_reel_entitlements;
create policy seller_reel_entitlements_select_own
on public.seller_reel_entitlements for select to authenticated
using (seller_id = auth.uid());

drop policy if exists seller_commerce_identities_select_own on public.seller_commerce_identities;
create policy seller_commerce_identities_select_own
on public.seller_commerce_identities for select to authenticated
using (seller_id = auth.uid());

drop policy if exists product_reels_public_select on public.product_reels;
create policy product_reels_public_select
on public.product_reels for select to anon, authenticated
using (
  status = 'published'
  and offer_state = 'published'
  and stock_quantity > 0
  and current_price_cents = price_cents_snapshot
  and offer_state_checked_at is not null
);

drop policy if exists product_reels_seller_select_own on public.product_reels;
create policy product_reels_seller_select_own
on public.product_reels for select to authenticated
using (seller_id = auth.uid());

-- Upload is submission only. Sellers cannot self-publish: insert is forced to
-- pending_review and moderation_reasons are server-owned (trigger below).
drop policy if exists product_reels_seller_insert_own on public.product_reels;
create policy product_reels_seller_insert_own
on public.product_reels for insert to authenticated
with check (seller_id = auth.uid() and status = 'pending_review');

-- Sellers may edit copy/media of their own reel, but the guard trigger makes
-- status, offer identity, price snapshot and moderation fields immutable to
-- clients and returns edited published reels to pending_review.
drop policy if exists product_reels_seller_update_own on public.product_reels;
create policy product_reels_seller_update_own
on public.product_reels for update to authenticated
using (seller_id = auth.uid())
with check (seller_id = auth.uid());

create or replace function public.reels_is_admin()
returns boolean
language sql stable as $$
  select coalesce(
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or (auth.jwt() -> 'app_metadata' ->> 'reels_admin') = 'true',
    false
  );
$$;
revoke execute on function public.reels_is_admin() from public, anon;
grant execute on function public.reels_is_admin() to authenticated, service_role;

create or replace function public.reels_guard_client_writes()
returns trigger language plpgsql as $$
begin
  -- Server functions set this transaction-local flag only after their own
  -- service-role/admin authorization check. It lets an authorized admin
  -- decision update status/moderation without opening direct client writes.
  if auth.role() = 'service_role'
     or current_user in ('postgres', 'supabase_admin')
     or current_setting('app.reels_server_write', true) = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.seller_id <> auth.uid() then
      raise exception 'reel_seller_mismatch';
    end if;
    if not exists (
      select 1
      from public.seller_commerce_identities identity
      where identity.seller_id = new.seller_id
        and identity.commerce_seller_id = new.commerce_seller_id
        and identity.active
    ) then
      raise exception 'reel_commerce_identity_not_provisioned';
    end if;
    if new.source = 'vip_generated' and not exists (
      select 1
      from public.seller_reel_entitlements entitlement
      where entitlement.seller_id = new.seller_id
        and entitlement.tier = 'vip'
        and entitlement.active
        and entitlement.generations_used_this_month < entitlement.monthly_generation_limit
    ) then
      raise exception 'reel_vip_entitlement_required';
    end if;
    new.status := 'pending_review';
    new.moderation_reasons := '{}';
    new.offer_state := 'unknown';
    new.current_price_cents := null;
    new.stock_quantity := 0;
    new.offer_state_checked_at := null;
    return new;
  end if;
  if new.seller_id <> old.seller_id
     or new.commerce_seller_id <> old.commerce_seller_id
     or new.product_id <> old.product_id
     or new.offer_id <> old.offer_id
     or new.sku_id <> old.sku_id
     or new.variant_name <> old.variant_name
     or new.pack_quantity <> old.pack_quantity
     or new.price_cents_snapshot <> old.price_cents_snapshot
     or new.offer_state <> old.offer_state
     or new.current_price_cents is distinct from old.current_price_cents
     or new.stock_quantity <> old.stock_quantity
     or new.offer_state_checked_at is distinct from old.offer_state_checked_at
     or new.moderation_reasons <> old.moderation_reasons
     or new.source <> old.source
     or new.variant is distinct from old.variant then
    raise exception 'reel_server_owned_field_immutable';
  end if;
  -- Any client edit requires fresh server review; clients cannot set status.
  new.status := 'pending_review';
  return new;
end;
$$;
revoke execute on function public.reels_guard_client_writes() from public, anon, authenticated;

drop trigger if exists product_reels_guard_client_writes on public.product_reels;
create trigger product_reels_guard_client_writes
before insert or update on public.product_reels
for each row execute function public.reels_guard_client_writes();

-- Publication decision: service role, or an authorized admin JWT claim only.
create or replace function public.decide_product_reel(
  p_reel_id uuid,
  p_decision text,
  p_reasons text[] default '{}'
)
returns public.product_reels
language plpgsql security definer set search_path = public as $$
declare
  v_reel public.product_reels;
begin
  if auth.role() <> 'service_role' and not public.reels_is_admin() then
    raise exception 'reel_publication_forbidden';
  end if;
  if p_decision not in ('published','rejected','paused') then
    raise exception 'reel_decision_invalid';
  end if;
  perform set_config('app.reels_server_write', 'on', true);
  update public.product_reels
     set status = p_decision,
         moderation_reasons = coalesce(p_reasons, '{}')
   where id = p_reel_id
   returning * into v_reel;
  if v_reel.id is null then raise exception 'reel_not_found'; end if;
  return v_reel;
end;
$$;
revoke execute on function public.decide_product_reel(uuid, text, text[]) from public, anon;
grant execute on function public.decide_product_reel(uuid, text, text[]) to authenticated, service_role;

-- Commerce sync (service role or authorized admin) maintains the sellable
-- state used by public RLS. Sellers and visitors cannot refresh it.
create or replace function public.refresh_product_reel_offer_state(
  p_reel_id uuid,
  p_offer_state text,
  p_current_price_cents integer,
  p_stock_quantity integer
)
returns public.product_reels
language plpgsql security definer set search_path = public as $$
declare
  v_reel public.product_reels;
begin
  if auth.role() <> 'service_role' and not public.reels_is_admin() then
    raise exception 'reel_offer_state_forbidden';
  end if;
  if p_offer_state not in ('published','unpublished')
     or p_current_price_cents is null or p_current_price_cents < 0
     or p_stock_quantity is null or p_stock_quantity < 0 then
    raise exception 'reel_offer_state_invalid';
  end if;
  perform set_config('app.reels_server_write', 'on', true);
  update public.product_reels
     set offer_state = p_offer_state,
         current_price_cents = p_current_price_cents,
         stock_quantity = p_stock_quantity,
         offer_state_checked_at = now()
   where id = p_reel_id
   returning * into v_reel;
  if v_reel.id is null then raise exception 'reel_not_found'; end if;
  return v_reel;
end;
$$;
revoke execute on function public.refresh_product_reel_offer_state(uuid, text, integer, integer)
  from public, anon;
grant execute on function public.refresh_product_reel_offer_state(uuid, text, integer, integer)
  to authenticated, service_role;

-- Visitor events are engagement only. Sales/returns are never accepted here.
drop policy if exists reel_events_public_insert on public.reel_events;
create policy reel_events_public_insert
on public.reel_events for insert to anon, authenticated
with check (
  event_type in ('view','complete','product_click','add_to_cart')
  and exists (
    select 1 from public.product_reels r
    where r.id = reel_events.reel_id
      and r.product_id = reel_events.product_id
      and r.offer_id = reel_events.offer_id
      and r.seller_id = reel_events.seller_id
      and r.status = 'published'
      and r.offer_state = 'published'
      and r.stock_quantity > 0
      and r.current_price_cents = r.price_cents_snapshot
      and r.offer_state_checked_at is not null
  )
);

drop policy if exists reel_events_seller_select_own on public.reel_events;
create policy reel_events_seller_select_own
on public.reel_events for select to authenticated
using (seller_id = auth.uid());

drop policy if exists reel_sync_jobs_seller_select_own on public.reel_sync_jobs;
create policy reel_sync_jobs_seller_select_own
on public.reel_sync_jobs for select to authenticated
using (seller_id = auth.uid());

-- Confirmed sales/returns attribution is written only by server order
-- reconciliation (service role). Clients can read their own aggregates but
-- cannot insert or mutate sales facts.
create table if not exists public.reel_order_attributions (
  id uuid primary key default gen_random_uuid(),
  reel_id uuid not null references public.product_reels(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  product_id text not null,
  offer_id text not null,
  order_id text not null,
  units integer not null default 0 check (units >= 0),
  returned_units integer not null default 0 check (returned_units >= 0),
  recorded_at timestamptz not null default now(),
  unique (reel_id, order_id)
);
alter table public.reel_order_attributions enable row level security;
alter table public.reel_order_attributions force row level security;
drop policy if exists reel_order_attributions_seller_select_own on public.reel_order_attributions;
create policy reel_order_attributions_seller_select_own
on public.reel_order_attributions for select to authenticated
using (seller_id = auth.uid());

-- Explicit client privileges: no client writes to entitlements, sync jobs,
-- sales attribution, or event history beyond visitor-event insert.
revoke insert, update, delete on public.seller_reel_entitlements from anon, authenticated;
revoke insert, update, delete on public.seller_commerce_identities from anon, authenticated;
revoke insert, update, delete on public.reel_sync_jobs from anon, authenticated;
revoke insert, update, delete on public.reel_order_attributions from anon, authenticated;
revoke select, update, delete on public.reel_events from anon;
revoke update, delete on public.reel_events from authenticated;
revoke select on public.seller_reel_entitlements, public.seller_commerce_identities,
  public.reel_sync_jobs, public.reel_order_attributions from anon;
revoke delete on public.product_reels from anon, authenticated;
grant select on public.product_reels to anon, authenticated;
grant insert, update on public.product_reels to authenticated;
grant insert on public.reel_events to anon, authenticated;
grant select on public.reel_events, public.reel_sync_jobs,
  public.seller_reel_entitlements, public.seller_commerce_identities,
  public.reel_order_attributions to authenticated;
grant all on public.seller_reel_entitlements, public.seller_commerce_identities,
  public.product_reels, public.reel_events, public.reel_sync_jobs,
  public.reel_order_attributions to service_role;
