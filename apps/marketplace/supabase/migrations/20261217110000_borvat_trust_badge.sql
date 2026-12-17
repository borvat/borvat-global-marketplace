-- BORVAT trust badge MVP. Additive only; NOT applied by this PR.
-- Evidence is private. The badge decision is server-owned: sellers can
-- read their own evidence state but cannot verify, award, extend or
-- revoke anything. Public surfaces read only the active-badge view.

create table if not exists public.seller_trust_evidence (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references auth.users(id) on delete cascade,
  commerce_seller_id text not null check (length(trim(commerce_seller_id)) > 0),
  criterion text not null check (criterion in (
    'identity','stock','shipping','returns','compliance_documents'
  )),
  status text not null default 'pending'
    check (status in ('pending','verified','rejected','revoked')),
  -- Private reference to the checked document/record. Never exposed publicly.
  evidence_ref text,
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  revoked_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (seller_id, commerce_seller_id, criterion),
  check (status <> 'verified' or (
    evidence_ref is not null and verified_by is not null
    and verified_at is not null and expires_at is not null
    and expires_at > verified_at and revoked_at is null
  ))
);

create table if not exists public.seller_trust_badges (
  seller_id uuid not null references auth.users(id) on delete cascade,
  commerce_seller_id text not null check (length(trim(commerce_seller_id)) > 0),
  active boolean not null default false,
  criteria text[] not null default '{}',
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  revoked_reason text,
  revocation_active boolean not null default false,
  reactivated_by uuid references auth.users(id) on delete set null,
  reactivated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (seller_id, commerce_seller_id),
  check (not active or (expires_at is not null and revoked_at is null
    and not revocation_active and cardinality(criteria) = 5)),
  check (not revocation_active or (not active and revoked_at is not null))
);

create index if not exists seller_trust_evidence_seller_idx
  on public.seller_trust_evidence (seller_id, commerce_seller_id, status);
create index if not exists seller_trust_badges_active_idx
  on public.seller_trust_badges (active, expires_at);

alter table public.seller_trust_evidence enable row level security;
alter table public.seller_trust_evidence force row level security;
alter table public.seller_trust_badges enable row level security;
alter table public.seller_trust_badges force row level security;

drop policy if exists seller_trust_evidence_select_own on public.seller_trust_evidence;
create policy seller_trust_evidence_select_own
on public.seller_trust_evidence for select to authenticated
using (seller_id = auth.uid());

drop policy if exists seller_trust_badges_select_own on public.seller_trust_badges;
create policy seller_trust_badges_select_own
on public.seller_trust_badges for select to authenticated
using (seller_id = auth.uid());

-- Sellers and visitors cannot write evidence or badges at all.
revoke insert, update, delete on public.seller_trust_evidence from anon, authenticated;
revoke insert, update, delete on public.seller_trust_badges from anon, authenticated;
revoke select on public.seller_trust_evidence, public.seller_trust_badges from anon;
grant select on public.seller_trust_evidence, public.seller_trust_badges to authenticated;
grant all on public.seller_trust_evidence, public.seller_trust_badges to service_role;

-- Public projection: only currently active, unexpired badges and the
-- criteria names. No evidence references, reviewers or reasons leak.
create or replace view public.seller_trust_badge_public
with (security_invoker = false) as
select seller_id, commerce_seller_id, active, criteria, expires_at
from public.seller_trust_badges
where active and not revocation_active and revoked_at is null and expires_at > now();

revoke all on public.seller_trust_badge_public from public;
grant select on public.seller_trust_badge_public to anon, authenticated, service_role;

-- Server decision: recompute from evidence. Admin JWT or service role only.
create or replace function public.decide_seller_trust_badge(
  p_seller_id uuid,
  p_commerce_seller_id text
)
returns public.seller_trust_badges
language plpgsql security definer set search_path = public as $$
declare
  v_criteria text[];
  v_expires timestamptz;
  v_badge public.seller_trust_badges;
  v_revocation_active boolean := false;
  v_revoked_at timestamptz;
  v_revoked_reason text;
begin
  if auth.role() <> 'service_role' and not public.reels_is_admin() then
    raise exception 'trust_badge_decision_forbidden';
  end if;
  if not exists (
    select 1 from public.seller_commerce_identities identity
    where identity.seller_id = p_seller_id
      and identity.commerce_seller_id = p_commerce_seller_id
      and identity.active
  ) then
    raise exception 'trust_badge_identity_not_linked';
  end if;

  select revocation_active, revoked_at, revoked_reason
    into v_revocation_active, v_revoked_at, v_revoked_reason
  from public.seller_trust_badges
  where seller_id = p_seller_id and commerce_seller_id = p_commerce_seller_id;
  v_revocation_active := coalesce(v_revocation_active, false);

  select array_agg(criterion order by criterion), min(expires_at)
    into v_criteria, v_expires
  from public.seller_trust_evidence
  where seller_id = p_seller_id
    and commerce_seller_id = p_commerce_seller_id
    and status = 'verified'
    and revoked_at is null
    and expires_at > now();

  insert into public.seller_trust_badges (
    seller_id, commerce_seller_id, active, criteria,
    decided_by, decided_at, expires_at, revoked_at, revoked_reason, updated_at
  ) values (
    p_seller_id, p_commerce_seller_id,
    coalesce(cardinality(v_criteria), 0) = 5 and not v_revocation_active,
    coalesce(v_criteria, '{}'),
    auth.uid(), now(),
    case when coalesce(cardinality(v_criteria), 0) = 5 and not v_revocation_active then v_expires end,
    v_revoked_at, v_revoked_reason, now()
  )
  on conflict (seller_id, commerce_seller_id) do update set
    active = excluded.active,
    criteria = excluded.criteria,
    decided_by = excluded.decided_by,
    decided_at = excluded.decided_at,
    expires_at = excluded.expires_at,
    revoked_at = case when seller_trust_badges.revocation_active then seller_trust_badges.revoked_at else null end,
    revoked_reason = case when seller_trust_badges.revocation_active then seller_trust_badges.revoked_reason else null end,
    updated_at = now()
  returning * into v_badge;
  return v_badge;
end;
$$;
revoke execute on function public.decide_seller_trust_badge(uuid, text) from public, anon;
grant execute on function public.decide_seller_trust_badge(uuid, text)
  to authenticated, service_role;

-- Admin/service records a verification outcome for one criterion, then
-- the badge is recomputed in the same call.
create or replace function public.verify_seller_trust_evidence(
  p_seller_id uuid,
  p_commerce_seller_id text,
  p_criterion text,
  p_status text,
  p_evidence_ref text default null,
  p_expires_at timestamptz default null
)
returns public.seller_trust_badges
language plpgsql security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' and not public.reels_is_admin() then
    raise exception 'trust_evidence_verification_forbidden';
  end if;
  if p_criterion not in ('identity','stock','shipping','returns','compliance_documents') then
    raise exception 'trust_criterion_invalid';
  end if;
  if p_status not in ('verified','rejected','revoked') then
    raise exception 'trust_evidence_status_invalid';
  end if;
  if p_status = 'verified' and (p_evidence_ref is null or p_expires_at is null
      or p_expires_at <= now()) then
    raise exception 'trust_evidence_incomplete';
  end if;

  insert into public.seller_trust_evidence (
    seller_id, commerce_seller_id, criterion, status, evidence_ref,
    verified_by, verified_at, expires_at, revoked_at, updated_at
  ) values (
    p_seller_id, p_commerce_seller_id, p_criterion, p_status, p_evidence_ref,
    case when p_status = 'verified' then auth.uid() end,
    case when p_status = 'verified' then now() end,
    case when p_status = 'verified' then p_expires_at end,
    case when p_status = 'revoked' then now() end,
    now()
  )
  on conflict (seller_id, commerce_seller_id, criterion) do update set
    status = excluded.status,
    evidence_ref = excluded.evidence_ref,
    verified_by = excluded.verified_by,
    verified_at = excluded.verified_at,
    expires_at = excluded.expires_at,
    revoked_at = excluded.revoked_at,
    updated_at = now();

  return public.decide_seller_trust_badge(p_seller_id, p_commerce_seller_id);
end;
$$;
revoke execute on function public.verify_seller_trust_evidence(uuid, text, text, text, text, timestamptz)
  from public, anon;
grant execute on function public.verify_seller_trust_evidence(uuid, text, text, text, text, timestamptz)
  to authenticated, service_role;

-- Immediate revocation, admin/service only.
create or replace function public.revoke_seller_trust_badge(
  p_seller_id uuid,
  p_commerce_seller_id text,
  p_reason text default null
)
returns public.seller_trust_badges
language plpgsql security definer set search_path = public as $$
declare
  v_badge public.seller_trust_badges;
begin
  if auth.role() <> 'service_role' and not public.reels_is_admin() then
    raise exception 'trust_badge_revocation_forbidden';
  end if;
  update public.seller_trust_badges
     set active = false, revoked_at = now(), revoked_reason = p_reason,
         revocation_active = true, reactivated_by = null, reactivated_at = null,
         decided_by = auth.uid(), decided_at = now(), updated_at = now()
   where seller_id = p_seller_id and commerce_seller_id = p_commerce_seller_id
   returning * into v_badge;
  if v_badge.seller_id is null then raise exception 'trust_badge_not_found'; end if;
  return v_badge;
end;
$$;
revoke execute on function public.revoke_seller_trust_badge(uuid, text, text) from public, anon;
grant execute on function public.revoke_seller_trust_badge(uuid, text, text)
  to authenticated, service_role;


-- Explicit reactivation decision. Recompute/evidence verification never
-- clears an active revocation; only this admin/service decision does.
create or replace function public.reactivate_seller_trust_badge(
  p_seller_id uuid,
  p_commerce_seller_id text,
  p_reason text default null
)
returns public.seller_trust_badges
language plpgsql security definer set search_path = public as $$
declare
  v_badge public.seller_trust_badges;
begin
  if auth.role() <> 'service_role' and not public.reels_is_admin() then
    raise exception 'trust_badge_reactivation_forbidden';
  end if;
  update public.seller_trust_badges
     set revocation_active = false, revoked_at = null, revoked_reason = null,
         reactivated_by = auth.uid(), reactivated_at = now(),
         decided_by = auth.uid(), decided_at = now(), updated_at = now()
   where seller_id = p_seller_id and commerce_seller_id = p_commerce_seller_id
     and revocation_active
   returning * into v_badge;
  if v_badge.seller_id is null then
    raise exception 'trust_badge_not_revoked';
  end if;
  return public.decide_seller_trust_badge(p_seller_id, p_commerce_seller_id);
end;
$$;
revoke execute on function public.reactivate_seller_trust_badge(uuid, text, text)
  from public, anon;
grant execute on function public.reactivate_seller_trust_badge(uuid, text, text)
  to authenticated, service_role;
