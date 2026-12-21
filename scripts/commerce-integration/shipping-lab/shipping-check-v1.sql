-- Review candidate only. The runner supplies a disposable cluster, fixtures and
-- one new NOLOGIN role. This is intentionally outside application migrations.
do $$
begin
  if current_user <> 'borvat_local_lab' or current_database() <> 'postgres'
     or inet_server_addr() is not null or current_setting('listen_addresses') <> ''
     or current_setting('borvat.fixture',true) is distinct from 'shipping-native-test-v1'
     or not exists (select 1 from pg_roles where rolname='shipping_reader_v1'
                and not (rolcanlogin or rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolinherit))
     or exists (select 1 from pg_auth_members g join pg_roles r
                on r.oid in (g.roleid,g.member) where r.rolname='shipping_reader_v1')
  then raise exception 'isolated shipping fixture required'; end if;
end $$;

create schema shipping_private_v1;
revoke all on schema shipping_private_v1 from public,anon,authenticated,service_role,sandbox_exec;
grant usage on schema shipping_private_v1 to shipping_reader_v1;
grant execute on function public.has_role(uuid,public.app_role), public.is_company_member(uuid,uuid),
 public.company_member_has_permission(uuid,uuid,text) to shipping_reader_v1;

create function shipping_private_v1.member(co uuid) returns boolean
language sql stable set search_path='' as $$
 select auth.role()='authenticated' and auth.uid() is not null
    and public.has_role(auth.uid(),'seller')
    and public.is_company_member(co,auth.uid())
    and public.company_member_has_permission(co,auth.uid(),'catalog.read')
$$;
revoke all on function shipping_private_v1.member(uuid) from public,anon,authenticated,service_role,sandbox_exec;
grant execute on function shipping_private_v1.member(uuid) to shipping_reader_v1;

-- Even the procedure owner has no access to the private calendar resolver,
-- carrier or commercial charges, blackout reasons, support contacts, labels,
-- addresses, tax rates, tracking IDs, product descriptions or raw channel data.
grant select (id,company_id,slug,display_name,status)
 on public.merchant_stores to shipping_reader_v1;
create policy shipping_review on public.merchant_stores for select to shipping_reader_v1
 using (shipping_private_v1.member(company_id));
grant select (id,company_id,title,status)
 on public.catalog_products to shipping_reader_v1;
create policy shipping_review on public.catalog_products for select to shipping_reader_v1
 using (shipping_private_v1.member(company_id));
grant select (id,company_id,product_id,code,status)
 on public.catalog_skus to shipping_reader_v1;
-- The additional restriction lets the existing lower(code) index work
-- inside RLS. These local selectors confer no authority. The outer function
-- initializes and restores both on every call, including exceptions.
create policy shipping_review on public.catalog_skus for select to shipping_reader_v1
 using (shipping_private_v1.member(company_id) and
   (id=nullif(current_setting('borvat.shipping_by_id',true),'')::uuid
    or lower(code)=nullif(current_setting('borvat.shipping_by_code',true),'')));
grant select (company_id,sku_id,ean)
 on public.channel_ean_map to shipping_reader_v1;
create policy shipping_review on public.channel_ean_map for select to shipping_reader_v1
 using (shipping_private_v1.member(company_id));
grant select (merchant_store_id,catalog_sku_id,destination_country_code,currency_code,gross_amount_minor,valid_from,valid_to,status)
 on public.merchant_store_offer_prices to shipping_reader_v1;
create policy shipping_review on public.merchant_store_offer_prices for select to shipping_reader_v1
 using (exists (select 1 from public.merchant_stores p where p.id=merchant_store_offer_prices.merchant_store_id));
grant select (product_id,country_code,status,valid_from,valid_to)
 on public.catalog_product_tax_classifications to shipping_reader_v1;
create policy shipping_review on public.catalog_product_tax_classifications for select to shipping_reader_v1
 using (exists (select 1 from public.catalog_products p where p.id=catalog_product_tax_classifications.product_id));
grant select (id,company_id,merchant_store_id,catalog_sku_id,status,handling_class,oversized,dangerous_goods,pickup_only)
 on public.merchant_store_sku_shipping_profiles to shipping_reader_v1;
create policy shipping_review on public.merchant_store_sku_shipping_profiles for select to shipping_reader_v1
 using (shipping_private_v1.member(company_id));
grant select (company_id,merchant_store_id,shipping_profile_id,package_number,quantity_per_package,weight_grams,length_mm,width_mm,height_mm)
 on public.merchant_store_sku_shipping_packages to shipping_reader_v1;
create policy shipping_review on public.merchant_store_sku_shipping_packages for select to shipping_reader_v1
 using (shipping_private_v1.member(company_id));
grant select (company_id,merchant_store_id,shipping_profile_id,fulfillment_origin_id,status)
 on public.merchant_store_sku_fulfillment_origins to shipping_reader_v1;
create policy shipping_review on public.merchant_store_sku_fulfillment_origins for select to shipping_reader_v1
 using (shipping_private_v1.member(company_id));
grant select (id,company_id,merchant_store_id,country_code,status)
 on public.merchant_fulfillment_origins to shipping_reader_v1;
create policy shipping_review on public.merchant_fulfillment_origins for select to shipping_reader_v1
 using (shipping_private_v1.member(company_id));
grant select (company_id,merchant_store_id,shipping_profile_id,fulfillment_origin_id,delivery_promise_profile_id,fulfillment_mode,status)
 on public.merchant_store_sku_delivery_promise_assignments to shipping_reader_v1;
create policy shipping_review on public.merchant_store_sku_delivery_promise_assignments for select to shipping_reader_v1
 using (shipping_private_v1.member(company_id));
grant select (id,company_id,merchant_store_id,scope_type,timezone_name,status)
 on public.delivery_promise_profiles to shipping_reader_v1;
create policy shipping_review on public.delivery_promise_profiles for select to shipping_reader_v1
 using ((scope_type='platform' and company_id is null and merchant_store_id is null)
   or shipping_private_v1.member(company_id));
grant select (delivery_promise_profile_id,weekday_iso,accepts_orders,order_cutoff_local_time,handover_enabled)
 on public.delivery_promise_weekly_schedules to shipping_reader_v1;
create policy shipping_review on public.delivery_promise_weekly_schedules for select to shipping_reader_v1
 using (exists (select 1 from public.delivery_promise_profiles p where p.id=delivery_promise_weekly_schedules.delivery_promise_profile_id));
grant select (id,company_id,merchant_store_id,scope_type,status,valid_from,valid_to,currency_code,carrier_code,service_code,volumetric_divisor)
 on public.shipping_rate_cards to shipping_reader_v1;
create policy shipping_review on public.shipping_rate_cards for select to shipping_reader_v1
 using ((scope_type='platform' and company_id is null and merchant_store_id is null)
   or shipping_private_v1.member(company_id));
grant select (id,shipping_rate_card_id,card_company_id,card_merchant_store_id,origin_scope_type,fulfillment_origin_id,origin_country_code,destination_country_code,status)
 on public.shipping_rate_lanes to shipping_reader_v1;
create policy shipping_review on public.shipping_rate_lanes for select to shipping_reader_v1
 using (exists (select 1 from public.shipping_rate_cards p where p.id=shipping_rate_lanes.shipping_rate_card_id));
grant select (shipping_rate_lane_id,handling_class,billable_weight_range,parcel_count_range,max_length_mm,max_width_mm,max_height_mm)
 on public.shipping_rate_rules to shipping_reader_v1;
create policy shipping_review on public.shipping_rate_rules for select to shipping_reader_v1
 using (exists (select 1 from public.shipping_rate_lanes p where p.id=shipping_rate_rules.shipping_rate_lane_id));
grant select (shipping_rate_lane_id,shipping_transit_time_profile_id,status)
 on public.shipping_rate_lane_transit_profile_bindings to shipping_reader_v1;
create policy shipping_review on public.shipping_rate_lane_transit_profile_bindings for select to shipping_reader_v1
 using (exists (select 1 from public.shipping_rate_lanes p where p.id=shipping_rate_lane_transit_profile_bindings.shipping_rate_lane_id));
grant select (id,company_id,merchant_store_id,scope_type,status,carrier_code,service_code,origin_scope_type,fulfillment_origin_id,origin_country_code,destination_country_code)
 on public.shipping_transit_time_profiles to shipping_reader_v1;
create policy shipping_review on public.shipping_transit_time_profiles for select to shipping_reader_v1
 using ((scope_type='platform' and company_id is null and merchant_store_id is null)
   or shipping_private_v1.member(company_id));
grant select (shipping_transit_time_profile_id,handover_weekday_iso,handover_supported,transit_min_business_days,transit_max_business_days)
 on public.shipping_transit_time_weekday_rules to shipping_reader_v1;
create policy shipping_review on public.shipping_transit_time_weekday_rules for select to shipping_reader_v1
 using (exists (select 1 from public.shipping_transit_time_profiles p where p.id=shipping_transit_time_weekday_rules.shipping_transit_time_profile_id));
grant select (shipping_transit_time_profile_id,delivery_weekday_iso,delivery_enabled)
 on public.shipping_transit_delivery_weekdays to shipping_reader_v1;
create policy shipping_review on public.shipping_transit_delivery_weekdays for select to shipping_reader_v1
 using (exists (select 1 from public.shipping_transit_time_profiles p where p.id=shipping_transit_delivery_weekdays.shipping_transit_time_profile_id));
grant select (id,company_id,merchant_store_id,scope_type,status,calendar_type,country_code,timezone_name)
 on public.shipping_calendar_profiles to shipping_reader_v1;
create policy shipping_review on public.shipping_calendar_profiles for select to shipping_reader_v1
 using ((scope_type='platform' and company_id is null and merchant_store_id is null)
   or shipping_private_v1.member(company_id));
grant select (shipping_transit_time_profile_id,shipping_calendar_profile_id,calendar_role)
 on public.shipping_transit_time_profile_calendars to shipping_reader_v1;
create policy shipping_review on public.shipping_transit_time_profile_calendars for select to shipping_reader_v1
 using (exists (select 1 from public.shipping_transit_time_profiles p where p.id=shipping_transit_time_profile_calendars.shipping_transit_time_profile_id));

create function shipping_private_v1.gtin(v text) returns text
language plpgsql immutable strict set search_path='' as $$
declare k text; total int:=0;
begin
  if v !~ '^([0-9]{8}|[0-9]{12,14})$' or v ~ '^0+$' then return null; end if;
  k:=lpad(v,14,'0');
  for i in 1..14 loop
    total:=total+substr(k,i,1)::int * (case when i%2=1 then 3 else 1 end);
  end loop;
  if total % 10 <> 0 then return null; end if;
  return k;
end $$;
revoke all on function shipping_private_v1.gtin(text) from public,anon,authenticated,service_role;
grant execute on function shipping_private_v1.gtin(text) to shipping_reader_v1;

-- Compute candidates from the input only. Iterating all company mappings
-- before a four-string join is unnecessarily expensive under row security.
create function shipping_private_v1.forms(k text) returns text[]
language sql immutable strict set search_path='' as $$
 select array(select right(k,d) from unnest(array[8,12,13,14]) d where lpad(right(k,d),14,'0')=k)
$$;
revoke all on function shipping_private_v1.forms(text) from public,anon,authenticated,service_role,sandbox_exec;
grant execute on function shipping_private_v1.forms(text) to shipping_reader_v1;

-- Inspect an unambiguous single-unit configuration. Never select an origin,
-- assume a fulfillment mode, infer a payable weight or produce an ETA.
-- A missing setting cannot establish that delivery is forbidden.
create function shipping_private_v1.structure(co uuid,st uuid,sku uuid)
returns jsonb language plpgsql stable set search_path='' as $$
declare
  prof record;
  parcel record;
  origin record;
  promise record;
  handover_days integer[];
begin
  begin
    select s.id,s.handling_class,s.oversized,s.dangerous_goods,s.pickup_only into strict prof
    from public.merchant_store_sku_shipping_profiles s
    where s.company_id=co and s.merchant_store_id=st and s.catalog_sku_id=sku and s.status='active';
  exception
    when no_data_found then return '{"issue":"profile"}';
    when too_many_rows then return '{"issue":"selection"}';
  end;
  if prof.oversized or prof.dangerous_goods or prof.pickup_only or prof.handling_class<>'standard'
  then return '{"issue":"special"}'; end if;

  begin
    select p.package_number,p.quantity_per_package,p.weight_grams,p.length_mm,p.width_mm,p.height_mm
      into strict parcel
    from public.merchant_store_sku_shipping_packages p
    where p.company_id=co and p.merchant_store_id=st and p.shipping_profile_id=prof.id;
  exception
    when no_data_found then return '{"issue":"package"}';
    when too_many_rows then return '{"issue":"multi"}';
  end;
  if parcel.package_number<>1 or parcel.quantity_per_package<>1 then return '{"issue":"multi"}'; end if;
  if parcel.weight_grams>31500 or greatest(parcel.length_mm,parcel.width_mm,parcel.height_mm)>1750
  then return '{"issue":"special"}'; end if;

  begin
    select o.id,o.country_code into strict origin
    from public.merchant_store_sku_fulfillment_origins e
    join public.merchant_fulfillment_origins o on o.company_id=e.company_id
      and o.merchant_store_id=e.merchant_store_id and o.id=e.fulfillment_origin_id
    where e.company_id=co and e.merchant_store_id=st and e.shipping_profile_id=prof.id
      and e.status='active' and o.status='active';
  exception
    when no_data_found then return '{"issue":"origin"}';
    when too_many_rows then return '{"issue":"selection"}';
  end;
  begin
    select a.fulfillment_mode,p.id,p.status,p.timezone_name,
      case a.fulfillment_mode
        when 'merchant_fulfilled' then p.scope_type='merchant_store' and p.company_id=co and p.merchant_store_id=st
        when 'platform_fulfilled' then p.scope_type='platform' and p.company_id is null and p.merchant_store_id is null
      end as compatible into strict promise
    from public.merchant_store_sku_delivery_promise_assignments a
    left join public.delivery_promise_profiles p on p.id=a.delivery_promise_profile_id
    where a.company_id=co and a.merchant_store_id=st and a.status='active'
      and a.shipping_profile_id=prof.id and a.fulfillment_origin_id=origin.id;
  exception
    when no_data_found then return '{"issue":"promise"}';
    when too_many_rows then return '{"issue":"selection"}';
  end;
  if promise.status is distinct from 'active' or promise.compatible is not true
  then return '{"issue":"promise"}'; end if;

  -- Validate the local zone without reading every zone once per country.
  begin
    perform pg_catalog.timezone(promise.timezone_name,statement_timestamp());
  exception when invalid_parameter_value then return '{"issue":"schedule"}';
  end;
  select array_agg(s.weekday_iso::integer) filter (where s.handover_enabled)
    into handover_days
  from public.delivery_promise_weekly_schedules s
  where s.delivery_promise_profile_id=promise.id
  having count(*)=7 and bool_or(s.accepts_orders) and bool_or(s.handover_enabled)
    and bool_and(s.accepts_orders=(s.order_cutoff_local_time is not null));
  if handover_days is null then return '{"issue":"schedule"}'; end if;

  -- Private input for the route check only. Never return this object in the RPC.
  return jsonb_build_object('origin',origin.id,'country',origin.country_code,'handover',handover_days,
    'grams',parcel.weight_grams,'length',parcel.length_mm,'width',parcel.width_mm,'height',parcel.height_mm);
end $$;

revoke all on function shipping_private_v1.structure(uuid,uuid,uuid) from public,anon,authenticated,service_role,sandbox_exec;
grant execute on function shipping_private_v1.structure(uuid,uuid,uuid) to shipping_reader_v1;

create function shipping_private_v1.route(co uuid,st uuid,info jsonb,dest text,observed timestamptz)
returns text language plpgsql stable set search_path='' as $$
declare
  origin_id uuid;
  origin_country text;
  candidate record;
  transit record;
  calendar record;
  n integer:=0;
begin
  if info ? 'issue' then return info->>'issue'; end if;
  origin_id:=(info->>'origin')::uuid;
  origin_country:=info->>'country';

  -- BOR-DEC-068. Inspect the first structural tier only. A tie, unsupported
  -- metric or incomplete higher tier is never resolved by choosing a cheaper
  -- service, and an absent lane is never reported as a delivery ban.
  begin
    with candidates as (
      select l.id,l.origin_scope_type,c.scope_type,c.carrier_code,c.service_code,c.volumetric_divisor,
        (case c.scope_type when 'merchant_store' then 0 else 2 end+
         case l.origin_scope_type when 'exact_origin' then 1 else 2 end) as tier
      from public.shipping_rate_cards c join public.shipping_rate_lanes l on l.shipping_rate_card_id=c.id
      where c.status='active' and c.currency_code='EUR' and c.valid_from<=observed
        and (c.valid_to is null or observed<c.valid_to) and l.status='active'
        and l.origin_country_code=origin_country and l.destination_country_code=dest
        and ((l.origin_scope_type='exact_origin' and l.fulfillment_origin_id=origin_id)
          or (l.origin_scope_type='origin_country' and l.fulfillment_origin_id is null))
        and l.card_company_id is not distinct from c.company_id
        and l.card_merchant_store_id is not distinct from c.merchant_store_id
        and ((c.scope_type='merchant_store' and c.company_id=co and c.merchant_store_id=st)
          or (c.scope_type='platform' and c.company_id is null and c.merchant_store_id is null))
    )
    select * into strict candidate from candidates x where x.tier=(select min(tier) from candidates);
  exception
    when no_data_found then return 'lane';
    when too_many_rows then return 'selection';
  end;
  if candidate.volumetric_divisor is not null then return 'volume'; end if;
  if not exists(
    select 1 from public.shipping_rate_rules r
    where r.shipping_rate_lane_id=candidate.id and r.handling_class='standard'
      and r.parcel_count_range @> 1 and r.billable_weight_range @> (info->>'grams')::bigint
      and (r.max_length_mm is null or r.max_length_mm>=(info->>'length')::int)
      and (r.max_width_mm is null or r.max_width_mm>=(info->>'width')::int)
      and (r.max_height_mm is null or r.max_height_mm>=(info->>'height')::int)
  ) then return 'rule'; end if;

  begin
    select t.id,t.scope_type into strict transit
    from public.shipping_rate_lane_transit_profile_bindings b
    join public.shipping_transit_time_profiles t on t.id=b.shipping_transit_time_profile_id
    where b.shipping_rate_lane_id=candidate.id and b.status='active' and t.status='active'
      and t.carrier_code=candidate.carrier_code and t.service_code=candidate.service_code
      and t.origin_country_code=origin_country and t.destination_country_code=dest
      and ((t.origin_scope_type='origin_country' and t.fulfillment_origin_id is null)
        or (candidate.origin_scope_type='exact_origin' and t.origin_scope_type='exact_origin'
          and t.fulfillment_origin_id=origin_id))
      and ((t.scope_type='platform' and t.company_id is null and t.merchant_store_id is null)
        or (candidate.scope_type='merchant_store' and t.scope_type='merchant_store'
           and t.company_id=co and t.merchant_store_id=st));
  exception
    when no_data_found then return 'binding';
    when too_many_rows then return 'selection';
  end;

  if not exists(
    select 1 from public.shipping_transit_time_weekday_rules w
    where w.shipping_transit_time_profile_id=transit.id
    having count(*)=7 and bool_or(w.handover_supported
      and info->'handover' @> to_jsonb(w.handover_weekday_iso))
      and bool_and(not w.handover_supported or (w.transit_min_business_days is not null
        and w.transit_max_business_days is not null and w.transit_max_business_days>=w.transit_min_business_days))
  ) or not exists(
    select 1 from public.shipping_transit_delivery_weekdays w
    where w.shipping_transit_time_profile_id=transit.id
    having count(*)=7 and bool_or(w.delivery_enabled)
  ) then return 'weekdays'; end if;

  -- Each role has at most one assignment. None of the underlying dates,
  -- reasons or carrier identifiers are used to make a promise.
  for calendar in
    select cp.timezone_name from public.shipping_transit_time_profile_calendars a
    join public.shipping_calendar_profiles cp on cp.id=a.shipping_calendar_profile_id
    where a.shipping_transit_time_profile_id=transit.id and cp.status='active'
      and cp.calendar_type=a.calendar_role
      and ((cp.scope_type='platform' and cp.company_id is null and cp.merchant_store_id is null)
        or (transit.scope_type='merchant_store' and cp.scope_type='merchant_store'
           and cp.company_id=co and cp.merchant_store_id=st))
      and case a.calendar_role when 'origin_handover' then cp.country_code=origin_country
        when 'destination_delivery' then cp.country_code=dest
        when 'carrier_transit' then true else false end
  loop
    begin
      perform pg_catalog.timezone(calendar.timezone_name,observed);
    exception when invalid_parameter_value then return 'calendar';
    end;
    n:=n+1;
  end loop;
  if n<>3 then return 'calendar'; end if;
  return 'configured';
end $$;

revoke all on function shipping_private_v1.route(uuid,uuid,jsonb,text,timestamptz) from public,anon,authenticated,service_role,sandbox_exec;
grant execute on function shipping_private_v1.route(uuid,uuid,jsonb,text,timestamptz) to shipping_reader_v1;

-- One stable snapshot, one selected item, four fixed destinations.
create function public.seller_shipping_check_v1(
  p_actor uuid,p_company uuid,p_store uuid,p_mode text,p_key text
) returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC'
set borvat.shipping_by_id='' set borvat.shipping_by_code='' as $$
declare
  actor uuid:=auth.uid();
  observed timestamptz:=statement_timestamp();
  expires timestamptz:=observed+interval '60 seconds';
  tenant record;
  subject record;
  key_sku uuid;
  raw text;
  canonical text;
  header jsonb;
  info jsonb;
  markets jsonb;
  ends timestamptz;
begin
  if actor is null or actor is distinct from p_actor
    or shipping_private_v1.member(p_company) is not true
  then raise exception 'unavailable' using errcode='42501'; end if;
  select s.id,s.slug,s.display_name into tenant from public.merchant_stores s
  where s.id=p_store and s.company_id=p_company and s.status='active';
  if not found then raise exception 'unavailable' using errcode='42501'; end if;
  if p_key is null or p_mode is null or p_mode not in ('barcode','sku')
    or (p_mode='barcode' and shipping_private_v1.gtin(p_key) is distinct from p_key)
    or (p_mode='sku' and (p_key !~ '^[A-Za-z0-9][A-Za-z0-9./_-]{0,119}$'
      or p_key ~* '^www\.'))
  then raise exception 'check code' using errcode='22023'; end if;

  header:=jsonb_build_object('actor',actor,'company',p_company,'store',tenant.id,'slug',tenant.slug,
    'name',tenant.display_name,'mode',p_mode,'key',p_key,'observed',observed,'expires',expires);
  if p_mode='barcode' then
    select (array_agg(m.sku_id))[1] into key_sku
    from public.channel_ean_map m
    where m.company_id=p_company and m.ean=any(shipping_private_v1.forms(p_key))
    having count(distinct m.sku_id)=1;
  else
    perform set_config('borvat.shipping_by_code',lower(p_key),true);
    select s.id into key_sku from public.catalog_skus s
    where s.company_id=p_company and lower(s.code)=lower(p_key);
  end if;
  if key_sku is null then return header || '{"item":null,"markets":[]}'::jsonb; end if;
  perform set_config('borvat.shipping_by_id',key_sku::text,true);
  perform set_config('borvat.shipping_by_code','',true);
  select s.id,s.product_id,s.code,p.title into subject
  from public.catalog_skus s
  join public.catalog_products p on p.id=s.product_id and p.company_id=s.company_id
  where s.company_id=p_company and s.id=key_sku and s.status='active' and p.status='active'
    and char_length(s.code) between 1 and 500 and s.code !~ '[@[:cntrl:]]'
    and char_length(p.title) between 1 and 500 and p.title !~ '[@[:cntrl:]]';
  if not found then return header || '{"item":null,"markets":[]}'::jsonb; end if;
  -- The target SKU's other encodings must also belong exclusively to it.
  -- Each check uses the company and EAN index. A malformed code blocks it.
  for raw in select own.ean from public.channel_ean_map own
             where own.company_id=p_company and own.sku_id=key_sku
  loop
    canonical:=shipping_private_v1.gtin(raw);
    if canonical is null or exists (
      select 1 from public.channel_ean_map m where m.company_id=p_company
        and m.ean=any(shipping_private_v1.forms(canonical)) and m.sku_id<>key_sku
    ) then return header || '{"item":null,"markets":[]}'::jsonb; end if;
  end loop;
  info:=shipping_private_v1.structure(p_company,p_store,subject.id);

  with destinations(country,zone,idx) as (values
    ('NL','Europe/Amsterdam',1),('BE','Europe/Brussels',2),
    ('DE','Europe/Berlin',3),('FR','Europe/Paris',4))
  select jsonb_agg(jsonb_build_object(
    'country',d.country,'price',case when pr.n=1 then pr.amount end,
    'until',case when pr.n=1 then pr.ends end,'conflict',pr.n>1,
    'tax',tc.n=1,'step',shipping_private_v1.route(p_company,p_store,info,d.country,observed)
  ) order by d.idx),
  min(least(pr.ends,pr.starts,((observed at time zone d.zone)::date+1)::timestamp at time zone d.zone))
  into markets,ends
  from destinations d
  cross join lateral (
    select count(*) filter(where x.valid_from<=observed) n,
      min(x.gross_amount_minor) filter(where x.valid_from<=observed) amount,
      min(x.valid_to) filter(where x.valid_from<=observed) ends,
      min(x.valid_from) filter(where x.valid_from>observed) starts
    from public.merchant_store_offer_prices x
    where x.merchant_store_id=p_store and x.catalog_sku_id=subject.id
      and x.destination_country_code=d.country and x.currency_code='EUR'
      and x.status='active' and (x.valid_to is null or observed<x.valid_to)
  ) pr cross join lateral (
    select count(*) n from public.catalog_product_tax_classifications c
    where c.product_id=subject.product_id and c.country_code=d.country and c.status='approved'
      and c.valid_from<=(observed at time zone d.zone)::date
      and (c.valid_to is null or (observed at time zone d.zone)::date<c.valid_to)
  ) tc;
  expires:=least(expires,ends);
  if not (info ? 'issue') then
    select least(min(c.valid_from) filter(where c.valid_from>observed),min(c.valid_to))
      into ends
    from public.shipping_rate_cards c join public.shipping_rate_lanes l on l.shipping_rate_card_id=c.id
    where c.status='active' and c.currency_code='EUR' and (c.valid_to is null or observed<c.valid_to)
      and ((c.scope_type='merchant_store' and c.company_id=p_company and c.merchant_store_id=p_store)
        or c.scope_type='platform')
      and l.status='active' and l.destination_country_code in ('NL','BE','DE','FR')
      and l.origin_country_code=info->>'country'
      and (l.origin_scope_type='origin_country' or l.fulfillment_origin_id=(info->>'origin')::uuid);
    expires:=least(expires,ends);
  end if;
  return header || jsonb_build_object('expires',expires,'markets',markets,
    'item',jsonb_build_object('sku',subject.id,'product',subject.product_id,'code',subject.code,'title',subject.title));
end $$;

revoke all on function public.seller_shipping_check_v1(uuid,uuid,uuid,text,text)
 from public,anon,authenticated,service_role,sandbox_exec;
grant execute on function public.seller_shipping_check_v1(uuid,uuid,uuid,text,text) to authenticated;
grant create on schema public to shipping_reader_v1;
alter function public.seller_shipping_check_v1(uuid,uuid,uuid,text,text) owner to shipping_reader_v1;
revoke create on schema public from shipping_reader_v1;
