-- First-merchant approval gate.
--
-- Fixes two blockers found by the full isolated Marketplace preview:
-- 1. seller_submit_application referenced company_legal_identifiers.revoked_at,
--    a column that does not exist. Active identifiers are status='active'.
-- 2. A newly registered, unapproved account could insert an active,
--    non-draft product that a separate buyer could immediately read.
--
-- No seller is approved by this migration. Approval remains an independent
-- administrator/reviewer decision through admin_review_seller_application.

create or replace function public.seller_is_approved_for_publication(p_seller_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.seller_applications sa
    join public.company_members cm
      on cm.company_id = sa.company_id
     and cm.user_id = p_seller_id
     and cm.status = 'active'
    where sa.status = 'approved'
  )
  or (
    exists (
      select 1
      from public.user_roles ur
      where ur.user_id = p_seller_id
        and ur.role = 'seller'::public.app_role
    )
    and not exists (
      select 1
      from public.seller_applications sa
      join public.company_members cm
        on cm.company_id = sa.company_id
       and cm.user_id = p_seller_id
       and cm.status = 'active'
    )
  );
$$;

revoke execute on function public.seller_is_approved_for_publication(uuid)
  from public;
grant execute on function public.seller_is_approved_for_publication(uuid)
  to anon, authenticated, service_role;

create or replace function public.guard_product_publication_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Server sync and platform administrators keep their existing authority.
  if auth.role() = 'service_role' then
    return new;
  end if;
  if auth.uid() is not null
     and public.has_role(auth.uid(), 'admin'::public.app_role) then
    return new;
  end if;

  -- A merchant may prepare a first offer before approval, but it stays a
  -- hidden draft until an independent approval exists. After approval the
  -- merchant must explicitly publish it.
  if not public.seller_is_approved_for_publication(new.seller_id) then
    new.is_active := false;
    new.is_draft := true;
  end if;
  return new;
end;
$$;

revoke execute on function public.guard_product_publication_approval()
  from public, anon, authenticated;

drop trigger if exists products_guard_publication_approval on public.products;
create trigger products_guard_publication_approval
before insert or update of seller_id, is_active, is_draft on public.products
for each row execute function public.guard_product_publication_approval();

drop policy if exists "products_public_read_published" on public.products;
create policy "products_public_read_published"
on public.products
for select
to anon, authenticated
using (
  is_active = true
  and is_draft = false
  and public.seller_is_approved_for_publication(seller_id)
);

create or replace function public.seller_submit_application(p_company_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid    uuid := auth.uid();
  v_id     uuid;
  v_status text;
  v_app    public.seller_applications%rowtype;
  v_li     public.company_legal_identities%rowtype;
  v_kvk    boolean;
  v_vat    boolean;
begin
  if v_uid is null or not public.is_company_member(p_company_id, v_uid) then
    raise exception 'not_authorised' using errcode = '42501';
  end if;

  select * into v_app from public.seller_applications
   where company_id = p_company_id for update;
  if v_app.id is null then
    raise exception 'application_missing' using errcode = '22023';
  end if;
  v_id := v_app.id; v_status := v_app.status;

  if v_status not in ('draft','information_required') then
    raise exception 'not_submittable' using errcode = '22023';
  end if;

  if coalesce(btrim(v_app.contact_name),'') = ''
     or coalesce(btrim(v_app.contact_email),'') = ''
     or array_length(v_app.intended_categories, 1) is null then
    raise exception 'application_incomplete' using errcode = '22023';
  end if;

  select * into v_li from public.company_legal_identities where company_id = p_company_id;
  if v_li.company_id is null
     or coalesce(btrim(v_li.legal_name),'') = ''
     or coalesce(btrim(v_li.registration_country),'') = ''
     or coalesce(btrim(v_li.address_line1),'') = ''
     or coalesce(btrim(v_li.city),'') = '' then
    raise exception 'legal_identity_incomplete' using errcode = '22023';
  end if;

  select exists (
           select 1 from public.company_legal_identifiers i
           where i.company_id = p_company_id
             and i.identifier_type = 'kvk'
             and i.status = 'active'
         ),
         exists (
           select 1 from public.company_legal_identifiers i
           where i.company_id = p_company_id
             and i.identifier_type = 'vat'
             and i.status = 'active'
         )
    into v_kvk, v_vat;
  if not v_kvk or not v_vat then
    raise exception 'legal_identifiers_incomplete' using errcode = '22023';
  end if;

  update public.seller_applications
     set status = 'submitted', submitted_at = now(), updated_by = v_uid
   where id = v_id;

  insert into public.seller_application_events (
    application_id, company_id, event_type, from_status, to_status, actor_user_id, actor_role)
  values (v_id, p_company_id, 'submitted', v_status, 'submitted', v_uid, 'seller');

  if v_li.verification_status in ('draft','information_required') then
    update public.company_legal_identities
       set verification_status = 'submitted', submitted_at = now(), updated_by = v_uid
     where company_id = p_company_id;
    insert into public.seller_verification_events (
      company_id, scope, event_type, from_status, to_status, actor_user_id, actor_role)
    values (p_company_id, 'legal_identity', 'submitted',
            v_li.verification_status, 'submitted', v_uid, 'seller');
  end if;

  return public.m1v1d_application_json(p_company_id);
end $function$;

revoke execute on function public.seller_submit_application(uuid)
  from public, anon;
grant execute on function public.seller_submit_application(uuid)
  to authenticated;
