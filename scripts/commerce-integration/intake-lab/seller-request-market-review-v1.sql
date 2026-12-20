-- Disposable review candidate. Not a hosted migration.
-- Switch a saved, explicitly reviewed BE/DE/FR application into the
-- existing queue. No reviewer, role, verification or publication grants.
create function public.seller_request_market_review_v1(
  p_company_id uuid,
  p_application_id uuid,
  p_application_updated_at timestamptz,
  p_store_id uuid,
  p_identity jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $body$
declare
  v_uid uuid := auth.uid();
  a public.seller_applications%rowtype;
  li public.company_legal_identities%rowtype;
  r public.company_legal_identifiers%rowtype;
  vat public.company_legal_identifiers%rowtype;
  reg_no text;
  vat_no text;
begin
  if v_uid is null or not public.is_company_member(p_company_id, v_uid) then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  perform 1 from public.company_members
   where company_id = p_company_id and user_id = v_uid and status = 'active' for share;
  if not found then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  -- Follow the application then identity lock order of the reviewer.
  select * into a from public.seller_applications
   where company_id = p_company_id and id = p_application_id for update;
  if not found or a.status not in ('draft','information_required')
     or a.updated_at is distinct from p_application_updated_at
     or a.store_id is distinct from p_store_id then
    raise exception 'application_changed' using errcode = '22023';
  end if;
  if p_store_id is not null then
    perform 1 from public.merchant_stores
     where id = p_store_id and company_id = p_company_id for share;
    if not found then raise exception 'store_not_in_company' using errcode = '22023'; end if;
  end if;
  if coalesce(btrim(a.contact_name),'') = '' or coalesce(btrim(a.contact_email),'') = ''
     or cardinality(a.intended_categories) not between 1 and 20
     or exists (select from unnest(a.intended_categories) c
                 where length(btrim(coalesce(c,''))) not between 1 and 120) then
    raise exception 'application_incomplete' using errcode = '22023';
  end if;

  select * into li from public.company_legal_identities
   where company_id = p_company_id for update;
  if not found or li.registration_country not in ('BE','DE','FR')
     or li.verification_status not in ('draft','information_required')
     or coalesce(btrim(li.legal_name),'') = ''
     or coalesce(btrim(li.address_line1),'') = ''
     or coalesce(btrim(li.postal_code),'') = ''
     or coalesce(btrim(li.city),'') = ''
     or li.address_country is null then
    raise exception 'legal_identity_incomplete' using errcode = '22023';
  end if;
  perform 1 from public.company_legal_identifiers
   where company_id = p_company_id and status = 'active' order by id for update;
  -- No data supplied by the caller is copied to either record. Compare
  -- exactly the member-visible fields used for the confirmation screen.
  if (public.seller_get_legal_identity(p_company_id) - 'submitted_at' - 'verified_at')
     is distinct from p_identity then
    raise exception 'identity_changed' using errcode = '22023';
  end if;
  select * into r from public.company_legal_identifiers
   where company_id = p_company_id and identifier_type = 'company_registration'
     and status = 'active' and country_code = li.registration_country
     and verification_status in ('unverified','verified');
  select * into vat from public.company_legal_identifiers
   where company_id = p_company_id and identifier_type = 'vat'
     and status = 'active' and country_code = li.registration_country
     and verification_status in ('unverified','verified');
  if r.id is null or vat.id is null or exists (
    select from public.company_legal_identifiers
     where company_id = p_company_id and identifier_type = 'kvk' and status = 'active'
  ) then raise exception 'legal_identifiers_incomplete' using errcode = '22023'; end if;

  reg_no := replace(replace(r.display_value, ' ', ''), '.', '');
  vat_no := upper(replace(replace(vat.display_value, ' ', ''), '.', ''));
  -- Format only. No official register queries and no validity decision.
  if vat.normalized_value <> vat_no or not (
    (li.registration_country = 'BE' and reg_no ~ '^[01][0-9]{9}$'
        and vat_no = 'BE' || reg_no and reg_no = r.normalized_value)
    or (li.registration_country = 'FR' and reg_no ~ '^[0-9]{9}$'
        and vat_no ~ '^FR[0-9A-HJ-NP-Z]{2}[0-9]{9}$' and right(vat_no,9) = reg_no
        and reg_no = r.normalized_value)
    or (li.registration_country = 'DE'
        and r.display_value ~* '^[[:alpha:]ÄÖÜäöüß][[:alnum:]ÄÖÜäöüß ().''’/-]* (HRA|HRB|GNR|GSR|PR|VR) +[0-9]+( *[A-Z]{1,3})?$'
        and upper(regexp_replace(r.display_value, '[^A-Za-z0-9]', '', 'g')) = r.normalized_value
        and vat_no ~ '^DE[0-9]{9}$')
  ) then raise exception 'identifier_format' using errcode = '22023'; end if;

  update public.seller_applications set status = 'submitted', submitted_at = now(), updated_by = v_uid
   where id = a.id;
  insert into public.seller_application_events
    (application_id, company_id, event_type, from_status, to_status, actor_user_id, actor_role)
  values (a.id, p_company_id, 'submitted', a.status, 'submitted', v_uid, 'seller');
  update public.company_legal_identities
     set verification_status = 'submitted', submitted_at = now(), updated_by = v_uid
   where company_id = p_company_id;
  insert into public.seller_verification_events
    (company_id, scope, event_type, from_status, to_status, actor_user_id, actor_role)
  values (p_company_id, 'legal_identity', 'submitted', li.verification_status, 'submitted', v_uid, 'seller');
  return public.m1v1d_application_json(p_company_id);
end $body$;

revoke all on function public.seller_request_market_review_v1(uuid,uuid,timestamptz,uuid,jsonb)
  from public, anon, service_role, sandbox_exec;
grant execute on function public.seller_request_market_review_v1(uuid,uuid,timestamptz,uuid,jsonb)
  to authenticated;
