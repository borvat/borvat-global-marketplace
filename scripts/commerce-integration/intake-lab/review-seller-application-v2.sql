-- Optional reviewer interface for the in-memory study only. The original
-- independently authorised function still owns transitions and the audit log.
create function public.review_seller_application_v2(
  p_application_id uuid, p_company_id uuid, p_application_updated_at timestamptz,
  p_action text, p_confirmed boolean, p_reason text, p_expected_facts jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $body$
declare
  v_reviewer uuid;
  a public.seller_applications%rowtype;
  li public.company_legal_identities%rowtype;
  v_facts jsonb;
  v_result jsonb;
  v_event uuid;
  v_shop text;
  v_company text;
  v_reason text := nullif(btrim(coalesce(p_reason,'')), '');
begin
  select r.uid into v_reviewer from public.m1v1da_require_reviewer() r;
  if v_reviewer is null or public.is_company_member(p_company_id, v_reviewer) then
    raise exception 'independent_reviewer_required' using errcode = '42501';
  end if;
  select * into a from public.seller_applications
    where id = p_application_id and company_id = p_company_id for update;
  if not found or a.status = 'draft' or a.submitted_at is null
     or a.updated_at is distinct from p_application_updated_at then
    raise exception 'application_changed' using errcode = '22023';
  end if;
  select * into li from public.company_legal_identities
    where company_id = p_company_id for update;
  perform 1 from public.company_legal_identifiers
    where company_id = p_company_id and status = 'active' order by id for update;
  select name into v_company from public.companies where id = p_company_id for share;
  if a.store_id is not null then
    select display_name into v_shop from public.merchant_stores
      where company_id = p_company_id and id = a.store_id for share;
    if not found then raise exception 'store_changed' using errcode = '22023'; end if;
  end if;
  -- Only the submitted business fields needed for independent review.
  -- No member contact, token, phone, email, website or other identifiers.
  v_facts := jsonb_build_object(
    'registration_country',li.registration_country,'legal_entity_type',li.legal_entity_type,
    'legal_name',li.legal_name,'address_line1',li.address_line1,'address_line2',li.address_line2,
    'postal_code',li.postal_code,'city',li.city,'region',li.region,
    'address_country',li.address_country,'verification_status',li.verification_status,
    'identifiers',coalesce((
      select jsonb_agg(jsonb_build_object('id',i.id,'type',i.identifier_type,
        'country',i.country_code,'display_value',i.display_value,'status',i.status,
        'verification_status',i.verification_status) order by i.identifier_type)
        from public.company_legal_identifiers i where i.company_id = p_company_id
          and i.status = 'active' and i.identifier_type in ('company_registration','kvk','vat')
    ),'[]'::jsonb));
  if p_action = 'inspect' then
    if p_confirmed is distinct from false or p_expected_facts is not null or v_reason is not null then
      raise exception 'invalid_inspection' using errcode = '22023';
    end if;
    return jsonb_build_object(
      'application_id', a.id, 'company_id',a.company_id, 'company_name',v_company,
      'legal_name',li.legal_name,'registration_country',li.registration_country,
      'store_id',a.store_id,'store_name',v_shop,'status',a.status,'legal_status',li.verification_status,
      'submitted_at',a.submitted_at,'updated_at',a.updated_at,
      'intended_categories',a.intended_categories,'expected_monthly_orders',a.expected_monthly_orders,
      'business_summary',a.business_summary,'seller_note',a.seller_note,'facts',v_facts,
      'history', coalesce((select jsonb_agg(jsonb_build_object('event_type',e.event_type,
        'occurred_at',e.occurred_at,'to_status',e.to_status,'actor_role',e.actor_role,'reason',e.reason)
        order by e.occurred_at desc,e.id)
        from public.seller_application_events e where e.application_id = a.id
          and e.company_id = a.company_id),'[]'::jsonb)
    );
  end if;
  if p_action is null or p_action not in
       ('start_review','request_information','approve','reject','suspend','reinstate')
      or p_confirmed is distinct from true or p_expected_facts is distinct from v_facts
      or length(v_reason)>500
      or ((p_action in ('request_information','reject','suspend','reinstate')) <> (v_reason is not null)) then
    raise exception 'review_changed' using errcode = '22023';
  end if;
  if p_action in ('approve','reinstate') then
    if li.company_id is null or li.registration_country not in ('NL','BE','DE','FR')
       or li.verification_status is distinct from a.status
       or coalesce(btrim(li.address_line1),'') = '' or coalesce(btrim(li.city),'') = ''
       or coalesce(btrim(li.postal_code),'') = '' or li.address_country is null
       or jsonb_array_length(v_facts->'identifiers') <> 2
       or (select count(distinct i.identifier_type) from public.company_legal_identifiers i
         where i.company_id = p_company_id and i.country_code = li.registration_country
           and i.status = 'active' and i.verification_status in ('unverified','verified')
           and i.identifier_type in ('vat',case when li.registration_country = 'NL' then 'kvk'
                                                else 'company_registration' end)) <> 2 then
      raise exception 'registration_review_required' using errcode = '22023';
    end if;
  end if;
  v_result := public.admin_review_seller_application(a.id,p_action,v_reason);
  select e.id into strict v_event from public.seller_application_events e
    where e.application_id = a.id and e.company_id = a.company_id and e.actor_user_id = v_reviewer
      and e.occurred_at = now() and e.from_status = a.status and e.to_status = v_result->>'status';
  return jsonb_build_object('application_id',a.id,'company_id',a.company_id,
    'status',v_result->>'status','updated_at',v_result->>'updated_at',
    'event_id',v_event,'action',p_action);
end $body$;

revoke all on function public.review_seller_application_v2(uuid,uuid,timestamptz,text,boolean,text,jsonb)
  from public, anon, service_role, sandbox_exec;
grant execute on function public.review_seller_application_v2(uuid,uuid,timestamptz,text,boolean,text,jsonb)
  to authenticated;
