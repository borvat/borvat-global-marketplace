-- Review candidate, memory-only harness. The legacy form can reopen the
-- application while leaving a rejected company identity permanently locked.
-- Return both to draft, without changing any registration or reviewer facts.
create function public.seller_reopen_application_v1(
  p_company_id uuid, p_application_id uuid, p_application_updated_at timestamptz,
  p_store_id uuid, p_identity jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $body$
declare
  v_uid uuid := auth.uid();
  a public.seller_applications%rowtype;
  li public.company_legal_identities%rowtype;
begin
  if v_uid is null or not public.is_company_member(p_company_id, v_uid) then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  perform 1 from public.company_members where company_id = p_company_id
    and user_id = v_uid and status = 'active' for share;
  if not found then raise exception 'not_authorised' using errcode = '42501'; end if;
  select * into a from public.seller_applications
    where id = p_application_id and company_id = p_company_id for update;
  if not found or a.status not in ('rejected','draft')
     or a.updated_at is distinct from p_application_updated_at
     or a.store_id is distinct from p_store_id then
    raise exception 'application_changed' using errcode = '22023';
  end if;
  if p_store_id is not null then
    perform 1 from public.merchant_stores where company_id = p_company_id
      and id = p_store_id for share;
    if not found then raise exception 'store_not_in_company' using errcode = '22023'; end if;
  end if;
  select * into li from public.company_legal_identities
    where company_id = p_company_id for update;
  if not found or li.verification_status <> 'rejected' then
    raise exception 'identity_not_rejected' using errcode = '22023';
  end if;
  perform 1 from public.company_legal_identifiers
    where company_id = p_company_id and status = 'active' order by id for update;
  if (public.seller_get_legal_identity(p_company_id) - 'submitted_at' - 'verified_at')
     is distinct from p_identity then
    raise exception 'identity_changed' using errcode = '22023';
  end if;
  if a.status = 'rejected' then
    update public.seller_applications set status = 'draft', updated_by = v_uid where id = a.id;
    insert into public.seller_application_events
      (application_id, company_id, event_type, from_status, to_status, actor_user_id, actor_role)
      values (a.id, p_company_id, 'reopened', 'rejected', 'draft', v_uid, 'seller');
  end if;
  update public.company_legal_identities set verification_status = 'draft', updated_by = v_uid
    where company_id = p_company_id;
  insert into public.seller_verification_events
    (company_id, scope, event_type, from_status, to_status, actor_user_id, actor_role, reason)
    values (p_company_id, 'legal_identity', 'updated', 'rejected', 'draft', v_uid, 'seller', 'reopened');
  return public.m1v1d_application_json(p_company_id);
end $body$;

revoke all on function public.seller_reopen_application_v1(uuid,uuid,timestamptz,uuid,jsonb)
  from public, anon, service_role, sandbox_exec;
grant execute on function public.seller_reopen_application_v1(uuid,uuid,timestamptz,uuid,jsonb)
  to authenticated;
