-- Local PostgreSQL candidate, outside the migration tree. No backfill.
-- Scope is an explicitly chosen name for a legacy selling account. A named
-- merchant store and a verified legal issuer are distinct entities.
begin;

create table public.seller_name_choices_v1 (
  id uuid primary key references public.profiles(id) on delete cascade,
  chosen text check (char_length(chosen) between 3 and 80),
  revision integer not null check (revision > 0)
);
alter table public.seller_name_choices_v1 enable row level security;
revoke all on public.seller_name_choices_v1 from public, anon, authenticated, service_role;

-- The legacy catalogue permits some older accounts by role only. Publishing
-- a new public label also requires an active membership and reviewed identity.
create function public.seller_name_eligible_v1(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.seller_is_approved_for_publication(p_id)
    and exists (
      select 1 from public.user_roles u
       where u.user_id = p_id and u.role = 'seller'::public.app_role
    )
    and exists (
      select 1 from public.company_members m
      join public.seller_applications a on a.company_id = m.company_id
      join public.company_legal_identities l on l.company_id = m.company_id
      where m.user_id = p_id and m.status = 'active'
        and a.status = 'approved' and l.verification_status = 'approved'
    )
$$;
revoke all on function public.seller_name_eligible_v1(uuid)
  from public, anon, authenticated, service_role;

create function public.public_seller_names_v1(p_ids uuid[])
returns table(id uuid, seller_shop_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_ids is null or cardinality(p_ids) not between 1 and 50
     or array_ndims(p_ids) <> 1
     or (select count(distinct k) from unnest(p_ids) k) <> cardinality(p_ids) then
    raise exception 'invalid_selection' using errcode = '22023';
  end if;
  return query
    select c.id, c.chosen
      from unnest(p_ids) with ordinality q(seller, position)
      join public.seller_name_choices_v1 c on c.id = q.seller
      join public.profiles p on p.id = c.id and p.seller_shop_name = c.chosen
     where c.chosen is not null
       and public.seller_name_eligible_v1(c.id)
       and exists (
         select 1 from public.products r
          where r.seller_id = c.id and r.is_active and not r.is_draft
       )
     order by q.position;
end;
$$;
revoke all on function public.public_seller_names_v1(uuid[])
  from public, anon, authenticated, service_role;
grant execute on function public.public_seller_names_v1(uuid[]) to anon, authenticated;

-- Private state is accessible to its owner even after the right to sell has
-- ended. A saved name may have no public product yet, or no longer qualify.
create function public.seller_name_state_v1()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  entry public.seller_name_choices_v1%rowtype;
begin
  if actor is null or auth.role() is distinct from 'authenticated' then
    raise exception 'account_required' using errcode = '42501';
  end if;
  select * into entry from public.seller_name_choices_v1 where id = actor;
  return jsonb_build_object(
    'id', actor, 'chosen', entry.chosen, 'revision', coalesce(entry.revision, 0),
    'eligible', public.seller_name_eligible_v1(actor),
    'visible', exists(select from public.public_seller_names_v1(array[actor]))
  );
end;
$$;
revoke all on function public.seller_name_state_v1()
  from public, anon, authenticated, service_role;
grant execute on function public.seller_name_state_v1() to authenticated;

-- Confirm the exact private row and the separate consent revision. An owner
-- may withdraw a choice even when a role, application or membership lapses.
create function public.seller_set_public_name_v1(
  p_actor uuid, p_previous text, p_seen timestamptz, p_revision integer, p_display jsonb
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  profile public.profiles%rowtype;
  entry public.seller_name_choices_v1%rowtype;
  label text;
  next_revision integer;
begin
  if actor is null or actor is distinct from p_actor
     or auth.role() is distinct from 'authenticated' then
    raise exception 'account_required' using errcode = '42501';
  end if;
  if jsonb_typeof(p_display) is distinct from 'object'
     or not (p_display ? 'seller_shop_name')
     or p_display - 'seller_shop_name' <> '{}'::jsonb
     or jsonb_typeof(p_display -> 'seller_shop_name') not in ('string', 'null') then
    raise exception 'invalid_choice' using errcode = '22023';
  end if;
  label := p_display ->> 'seller_shop_name';
  select * into profile from public.profiles where id = actor for update;
  if not found or profile.updated_at is distinct from p_seen
     or profile.seller_shop_name is distinct from p_previous then
    raise exception 'changed' using errcode = '40001';
  end if;
  select * into entry from public.seller_name_choices_v1 where id = actor for update;
  if coalesce(entry.revision, 0) is distinct from p_revision then
    raise exception 'changed' using errcode = '40001';
  end if;
  if label is null then
    if entry.chosen is null then
      raise exception 'no_active_choice' using errcode = '22023';
    end if;
  else
    if not public.seller_name_eligible_v1(actor) then
      raise exception 'approval_required' using errcode = '42501';
    end if;
    if char_length(label) not between 3 and 80
       or label <> btrim(label) or label like '%  %'
       or label <> normalize(label, NFKC)
       or label !~ '^[[:alpha:]0-9 &.''’+-]+$'
       or label !~ '[[:alpha:]]'
       or label ~* '(borvat|www[.]|[.][a-z]{2,}|([0-9][ .+-]*){7})'
       or label ~* '(^| )(at|arrobase|arobase|apenstaartje|ät|ات|آت) [^ ]+ (dot|punt|punkt|point|نقطة) [[:alpha:]]{2,}'
       or lower(label) = lower(regexp_replace(btrim(profile.full_name), '[[:space:]]+', ' ', 'g')) then
      raise exception 'invalid_trading_name' using errcode = '22023';
    end if;
  end if;
  next_revision := p_revision + 1;
  insert into public.seller_name_choices_v1(id, chosen, revision)
    values (actor, label, next_revision)
    on conflict(id) do update set chosen = excluded.chosen, revision = excluded.revision;
  if label is not null or profile.seller_shop_name = entry.chosen then
    update public.profiles set seller_shop_name = label, updated_at = clock_timestamp()
     where id = actor;
  end if;
  return next_revision;
end;
$$;
revoke all on function public.seller_set_public_name_v1(uuid,text,timestamptz,integer,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.seller_set_public_name_v1(uuid,text,timestamptz,integer,jsonb)
  to authenticated;
commit;
