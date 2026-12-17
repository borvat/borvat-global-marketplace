-- BORVAT transparent internal ads. Additive only; NOT applied by this PR.
-- Ranking: quality 40 + delivered sales 25 + low returns 25 + budget 10.
-- Budget is a display cap only: there is no active status, spend ledger,
-- payment or launch path in this migration. Campaigns can only be
-- draft / pending_review / approved_paused / paused / rejected.
-- Quality metrics are server aggregates; sellers cannot write them.

create table if not exists public.seller_ad_campaigns (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null,
  commerce_seller_id text not null check (length(trim(commerce_seller_id)) > 0),
  product_id text not null check (length(trim(product_id)) > 0),
  offer_id text not null check (length(trim(offer_id)) > 0),
  daily_budget_cents integer not null
    check (daily_budget_cents >= 0 and daily_budget_cents <= 50000),
  currency text not null default 'EUR' check (currency = 'EUR'),
  status text not null default 'draft'
    check (status in ('draft','pending_review','approved_paused','paused','rejected')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (seller_id, offer_id)
    references public.offer_inventory_snapshots (seller_id, offer_id)
    on delete cascade
);

create index if not exists seller_ad_campaigns_seller_idx
  on public.seller_ad_campaigns (seller_id, status, created_at desc);
create index if not exists seller_ad_campaigns_offer_idx
  on public.seller_ad_campaigns (offer_id, status);

create table if not exists public.seller_ad_quality_metrics (
  seller_id uuid not null,
  commerce_seller_id text not null check (length(trim(commerce_seller_id)) > 0),
  rating_average numeric(3,2) check (rating_average is null or (rating_average >= 1 and rating_average <= 5)),
  review_count integer not null default 0 check (review_count >= 0),
  delivered_orders integer not null default 0 check (delivered_orders >= 0),
  returned_orders integer not null default 0 check (returned_orders >= 0),
  source text not null default 'server_aggregate' check (source = 'server_aggregate'),
  computed_at timestamptz not null default now(),
  primary key (seller_id, commerce_seller_id),
  check (returned_orders <= delivered_orders)
);

alter table public.seller_ad_campaigns enable row level security;
alter table public.seller_ad_campaigns force row level security;
alter table public.seller_ad_quality_metrics enable row level security;
alter table public.seller_ad_quality_metrics force row level security;

drop policy if exists seller_ad_campaigns_select_own on public.seller_ad_campaigns;
create policy seller_ad_campaigns_select_own
  on public.seller_ad_campaigns for select to authenticated
  using (seller_id = auth.uid());
drop policy if exists seller_ad_quality_metrics_select_own
  on public.seller_ad_quality_metrics;
create policy seller_ad_quality_metrics_select_own
  on public.seller_ad_quality_metrics for select to authenticated
  using (seller_id = auth.uid());

revoke all on public.seller_ad_campaigns, public.seller_ad_quality_metrics
  from public, anon, authenticated;
grant select on public.seller_ad_campaigns, public.seller_ad_quality_metrics
  to authenticated;
grant all on public.seller_ad_campaigns, public.seller_ad_quality_metrics
  to service_role;

-- Seller creates a draft for their own linked, published, in-stock offer.
-- Identity/product are derived from the server inventory snapshot; the
-- client supplies only offer_id and a display budget cap.
create or replace function public.create_seller_ad_campaign_draft(
  p_offer_id text,
  p_daily_budget_cents integer
)
returns public.seller_ad_campaigns
language plpgsql security definer set search_path = public as $$
declare
  v_snapshot public.offer_inventory_snapshots;
  v_row public.seller_ad_campaigns;
begin
  if auth.uid() is null then raise exception 'ad_campaign_auth_required'; end if;
  if p_daily_budget_cents is null or p_daily_budget_cents < 0
     or p_daily_budget_cents > 50000 then
    raise exception 'ad_campaign_budget_invalid';
  end if;
  select * into v_snapshot from public.offer_inventory_snapshots
   where seller_id = auth.uid() and offer_id = p_offer_id;
  if v_snapshot.offer_id is null then raise exception 'ad_campaign_offer_not_owned'; end if;
  if not exists (
    select 1 from public.seller_commerce_identities identity
     where identity.seller_id = auth.uid()
       and identity.commerce_seller_id = v_snapshot.commerce_seller_id
       and identity.active
  ) then raise exception 'ad_campaign_identity_not_linked'; end if;
  if v_snapshot.offer_state <> 'published'
     or v_snapshot.on_hand_quantity - v_snapshot.reserved_quantity <= 0 then
    raise exception 'ad_campaign_offer_not_sellable';
  end if;
  insert into public.seller_ad_campaigns (
    seller_id, commerce_seller_id, product_id, offer_id, daily_budget_cents
  ) values (
    auth.uid(), v_snapshot.commerce_seller_id, v_snapshot.product_id,
    v_snapshot.offer_id, p_daily_budget_cents
  ) returning * into v_row;
  return v_row;
end;
$$;
revoke execute on function public.create_seller_ad_campaign_draft(text, integer)
  from public, anon;
grant execute on function public.create_seller_ad_campaign_draft(text, integer)
  to authenticated;

-- Seller may submit/pause only their own campaign; approval is admin-only
-- and lands in approved_paused, never active.
create or replace function public.transition_seller_ad_campaign(
  p_campaign_id uuid,
  p_action text,
  p_reason text default null
)
returns public.seller_ad_campaigns
language plpgsql security definer set search_path = public as $$
declare v_row public.seller_ad_campaigns;
begin
  select * into v_row from public.seller_ad_campaigns
   where id = p_campaign_id for update;
  if v_row.id is null then raise exception 'ad_campaign_not_found'; end if;
  if p_action in ('submit', 'pause') then
    if v_row.seller_id is distinct from auth.uid() then
      raise exception 'ad_campaign_forbidden';
    end if;
    if p_action = 'submit' and v_row.status not in ('draft', 'paused') then
      raise exception 'ad_campaign_transition_invalid';
    end if;
    update public.seller_ad_campaigns
       set status = case when p_action = 'submit' then 'pending_review' else 'paused' end,
           updated_at = now()
     where id = p_campaign_id returning * into v_row;
  elsif p_action in ('approve_paused', 'reject') then
    if auth.role() <> 'service_role' and not public.reels_is_admin() then
      raise exception 'ad_campaign_review_forbidden';
    end if;
    if v_row.status <> 'pending_review' then
      raise exception 'ad_campaign_transition_invalid';
    end if;
    update public.seller_ad_campaigns
       set status = case when p_action = 'approve_paused'
                         then 'approved_paused' else 'rejected' end,
           reviewed_by = auth.uid(), reviewed_at = now(),
           review_reason = p_reason, updated_at = now()
     where id = p_campaign_id returning * into v_row;
  else
    raise exception 'ad_campaign_action_invalid';
  end if;
  return v_row;
end;
$$;
revoke execute on function public.transition_seller_ad_campaign(uuid, text, text)
  from public, anon;
grant execute on function public.transition_seller_ad_campaign(uuid, text, text)
  to authenticated, service_role;

-- Server aggregate writer. Service-role only; sellers cannot inflate
-- quality, sales or returns inputs.
create or replace function public.upsert_seller_ad_quality_metrics(p_record jsonb)
returns public.seller_ad_quality_metrics
language plpgsql security definer set search_path = public as $$
declare v_row public.seller_ad_quality_metrics;
begin
  if auth.role() <> 'service_role' then
    raise exception 'ad_metrics_server_only';
  end if;
  insert into public.seller_ad_quality_metrics (
    seller_id, commerce_seller_id, rating_average, review_count,
    delivered_orders, returned_orders, source, computed_at
  ) values (
    (p_record ->> 'seller_id')::uuid,
    p_record ->> 'commerce_seller_id',
    nullif(p_record ->> 'rating_average', '')::numeric,
    coalesce((p_record ->> 'review_count')::integer, 0),
    coalesce((p_record ->> 'delivered_orders')::integer, 0),
    coalesce((p_record ->> 'returned_orders')::integer, 0),
    'server_aggregate', now()
  )
  on conflict (seller_id, commerce_seller_id) do update set
    rating_average = excluded.rating_average,
    review_count = excluded.review_count,
    delivered_orders = excluded.delivered_orders,
    returned_orders = excluded.returned_orders,
    source = 'server_aggregate', computed_at = now()
  returning * into v_row;
  return v_row;
end;
$$;
revoke execute on function public.upsert_seller_ad_quality_metrics(jsonb)
  from public, anon, authenticated;
grant execute on function public.upsert_seller_ad_quality_metrics(jsonb)
  to service_role;

-- Ranking preview for the order/ads server. Service-role only, returns
-- score components (no private order rows) and can_serve=false always
-- until a separate launch gate is approved and implemented.
create or replace function public.rank_seller_ad_campaigns(p_limit integer default 20)
returns table (
  campaign_id uuid, offer_id text, product_id text, sponsored boolean,
  total_score numeric, quality_score numeric, sales_score numeric,
  returns_score numeric, budget_score numeric, can_serve boolean
)
language plpgsql security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' then
    raise exception 'ad_ranking_server_only';
  end if;
  return query
  select c.id, c.offer_id, c.product_id, true,
    round(q.score + s.score + r.score + b.score, 2),
    round(q.score, 2), round(s.score, 2), round(r.score, 2), round(b.score, 2),
    false
  from public.seller_ad_campaigns c
  join public.offer_inventory_snapshots snap
    on snap.seller_id = c.seller_id and snap.offer_id = c.offer_id
  left join public.seller_ad_quality_metrics m
    on m.seller_id = c.seller_id and m.commerce_seller_id = c.commerce_seller_id
  cross join lateral (select case
    when m.rating_average is not null and m.review_count >= 5
    then 40 * (m.rating_average / 5) else 0 end as score) q
  cross join lateral (select case
    when coalesce(m.delivered_orders, 0) >= 10
    then 25 * least(1, ln(1 + m.delivered_orders) / ln(1001)) else 0 end as score) s
  cross join lateral (select case
    when coalesce(m.delivered_orders, 0) >= 10
    then 25 * (1 - m.returned_orders::numeric / m.delivered_orders) else 0 end as score) r
  cross join lateral (select
    10 * (ln(1 + least(c.daily_budget_cents, 50000)) / ln(50001)) as score) b
  where c.status = 'approved_paused'
    and snap.offer_state = 'published'
    and snap.on_hand_quantity - snap.reserved_quantity > 0
  order by 5 desc, 6 desc, c.id
  limit greatest(1, least(coalesce(p_limit, 20), 100));
end;
$$;
revoke execute on function public.rank_seller_ad_campaigns(integer)
  from public, anon, authenticated;
grant execute on function public.rank_seller_ad_campaigns(integer) to service_role;
