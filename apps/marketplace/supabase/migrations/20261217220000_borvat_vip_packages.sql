-- BORVAT VIP packages. Additive only; NOT applied by this PR.
-- Pricing rows are display assumptions (price_is_assumption=true) until Sam
-- approves real prices. No payment or subscription checkout is created here.
-- Entitlement assignment is service-role only and derives tier/limit from
-- the plan catalog, never from client-supplied values.

create table if not exists public.seller_vip_plans (
  code text primary key check (code in ('standard', 'vip', 'vip_plus')),
  display_name text not null,
  monthly_generation_limit integer not null check (monthly_generation_limit >= 0),
  variants_per_batch integer not null default 3 check (variants_per_batch = 3),
  display_price_cents integer not null default 0 check (display_price_cents >= 0),
  currency text not null default 'EUR' check (currency = 'EUR'),
  price_is_assumption boolean not null default true,
  active boolean not null default true,
  sort_order integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.seller_vip_plans
  (code, display_name, monthly_generation_limit, display_price_cents, sort_order)
values
  ('standard', 'Standard', 0, 0, 1),
  ('vip', 'VIP', 30, 1999, 2),
  ('vip_plus', 'VIP Plus', 90, 4999, 3)
on conflict (code) do nothing;

alter table public.seller_vip_plans enable row level security;
alter table public.seller_vip_plans force row level security;
drop policy if exists seller_vip_plans_select_active on public.seller_vip_plans;
create policy seller_vip_plans_select_active
  on public.seller_vip_plans for select to anon, authenticated
  using (active);
revoke all on public.seller_vip_plans from public, anon, authenticated;
grant select on public.seller_vip_plans to anon, authenticated;
grant all on public.seller_vip_plans to service_role;

alter table public.seller_reel_entitlements
  add column if not exists plan_code text references public.seller_vip_plans(code),
  add column if not exists current_period_start timestamptz,
  add column if not exists current_period_end timestamptz;

update public.seller_reel_entitlements
   set plan_code = tier
 where plan_code is null;

-- Plan/limit consistency + period expiry, enforced on every entitlement
-- write including the generation-reservation update path. tier stays
-- 'standard'|'vip' so existing generation RPCs keep working for both
-- paid plans; plan_code distinguishes vip from vip_plus.
create or replace function public.guard_seller_vip_entitlement()
returns trigger
language plpgsql security definer set search_path = public as $$
declare v_plan public.seller_vip_plans;
begin
  if new.plan_code is not null then
    select * into v_plan from public.seller_vip_plans where code = new.plan_code;
    if v_plan.code is null or not v_plan.active then
      raise exception 'vip_plan_not_active';
    end if;
    if new.monthly_generation_limit <> v_plan.monthly_generation_limit then
      raise exception 'vip_plan_limit_mismatch';
    end if;
    if (new.plan_code = 'standard') <> (new.tier = 'standard') then
      raise exception 'vip_plan_tier_mismatch';
    end if;
  end if;
  if tg_op = 'UPDATE'
     and new.generations_used_this_month > old.generations_used_this_month then
    if not new.active or new.tier <> 'vip' then
      raise exception 'reel_vip_entitlement_required';
    end if;
    if new.current_period_end is not null and new.current_period_end <= now() then
      raise exception 'vip_entitlement_period_expired';
    end if;
    if new.generations_used_this_month > new.monthly_generation_limit then
      raise exception 'vip_monthly_limit_reached';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists seller_reel_entitlements_vip_guard
  on public.seller_reel_entitlements;
create trigger seller_reel_entitlements_vip_guard
  before insert or update on public.seller_reel_entitlements
  for each row execute function public.guard_seller_vip_entitlement();

-- Assign a plan. Service-role only; tier and limit are derived from the
-- catalog row. Usage already consumed in the current period is preserved
-- so upgrading mid-period cannot reset the counter.
create or replace function public.assign_seller_vip_plan(
  p_seller_id uuid,
  p_plan_code text,
  p_period_end timestamptz default null
)
returns public.seller_reel_entitlements
language plpgsql security definer set search_path = public as $$
declare
  v_plan public.seller_vip_plans;
  v_row public.seller_reel_entitlements;
begin
  if auth.role() <> 'service_role' then
    raise exception 'vip_plan_assign_server_only';
  end if;
  select * into v_plan from public.seller_vip_plans
   where code = p_plan_code and active;
  if v_plan.code is null then raise exception 'vip_plan_not_active'; end if;
  if p_plan_code <> 'standard'
     and (p_period_end is null or p_period_end <= now()) then
    raise exception 'vip_plan_period_end_required';
  end if;
  insert into public.seller_reel_entitlements (
    seller_id, tier, plan_code, monthly_generation_limit,
    generations_used_this_month, active,
    current_period_start, current_period_end, updated_at
  ) values (
    p_seller_id,
    case when p_plan_code = 'standard' then 'standard' else 'vip' end,
    p_plan_code, v_plan.monthly_generation_limit, 0,
    p_plan_code <> 'standard', now(), p_period_end, now()
  )
  on conflict (seller_id) do update set
    tier = excluded.tier,
    plan_code = excluded.plan_code,
    monthly_generation_limit = excluded.monthly_generation_limit,
    active = excluded.active,
    current_period_start = excluded.current_period_start,
    current_period_end = excluded.current_period_end,
    updated_at = now()
  returning * into v_row;
  return v_row;
end;
$$;

revoke execute on function public.assign_seller_vip_plan(uuid, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.assign_seller_vip_plan(uuid, text, timestamptz)
  to service_role;
