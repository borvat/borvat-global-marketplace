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

create table if not exists public.product_reels (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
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
  rights_consent boolean not null default false,
  moderation_reasons text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'published' or (media_url is not null and rights_consent))
);

create table if not exists public.reel_events (
  id uuid primary key default gen_random_uuid(),
  reel_id uuid not null references public.product_reels(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (event_type in ('view','complete','product_click','add_to_cart','purchase','return')),
  channel text not null default 'borvat' check (channel in ('borvat','facebook','instagram','youtube','tiktok')),
  session_id text not null,
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.reel_sync_jobs (
  id uuid primary key default gen_random_uuid(),
  reel_id uuid not null references public.product_reels(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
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

drop policy if exists product_reels_public_select on public.product_reels;
create policy product_reels_public_select
on public.product_reels for select to anon, authenticated
using (
  status = 'published'
  and exists (
    select 1 from public.products p
    where p.id = product_reels.product_id
      and p.seller_id = product_reels.seller_id
      and p.is_active
      and p.stock > 0
      and p.price_cents = product_reels.price_cents_snapshot
  )
);

drop policy if exists product_reels_seller_select_own on public.product_reels;
create policy product_reels_seller_select_own
on public.product_reels for select to authenticated
using (seller_id = auth.uid());

drop policy if exists product_reels_seller_insert_own on public.product_reels;
create policy product_reels_seller_insert_own
on public.product_reels for insert to authenticated
with check (
  seller_id = auth.uid()
  and exists (
    select 1 from public.products p
    where p.id = product_reels.product_id and p.seller_id = auth.uid()
  )
);

drop policy if exists product_reels_seller_update_own on public.product_reels;
create policy product_reels_seller_update_own
on public.product_reels for update to authenticated
using (seller_id = auth.uid())
with check (
  seller_id = auth.uid()
  and exists (
    select 1 from public.products p
    where p.id = product_reels.product_id and p.seller_id = auth.uid()
  )
);

drop policy if exists reel_events_public_insert on public.reel_events;
create policy reel_events_public_insert
on public.reel_events for insert to anon, authenticated
with check (
  exists (
    select 1 from public.product_reels r
    where r.id = reel_events.reel_id
      and r.product_id = reel_events.product_id
      and r.seller_id = reel_events.seller_id
      and r.status = 'published'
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

-- No client insert/update/delete policies for entitlements or sync jobs:
-- VIP grants and external publishing remain server/service-role operations.
