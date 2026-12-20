-- Local review candidate, outside the migration directory. No price,
-- warehouse, role or publication changes. Only inspect the requested page.
create function public.seller_store_facts_v1(
  p_company_id uuid, p_store_id uuid, p_destination text, p_skus uuid[]
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  observed timestamptz := statement_timestamp();
  on_date date;
  can_see_publication boolean;
  result jsonb;
begin
  if actor is null or p_company_id is null or p_store_id is null
    or public.is_company_member(p_company_id,actor) is not true
    or public.company_member_has_permission(p_company_id,actor,'catalog.read') is not true
    or not exists(select 1 from public.merchant_stores s
                  where s.id=p_store_id and s.company_id=p_company_id)
  then raise exception 'store_unavailable' using errcode='42501'; end if;
  if p_destination is null or p_destination not in ('NL','BE','DE','FR')
    or p_skus is null or array_ndims(p_skus) is distinct from 1
    or cardinality(p_skus) not between 1 and 24
    or cardinality(p_skus)<>(select count(*) from public.catalog_skus k
      left join public.catalog_products p on p.id=k.product_id and p.company_id=k.company_id
      where k.company_id=p_company_id and k.id=any(p_skus)
        and (k.product_id is null or p.id is not null))
  then raise exception 'invalid_selection' using errcode='22023'; end if;

  -- Forced RLS on the source tables can otherwise masquerade as zero rows.
  -- A deployment with a filtered definer is unsupported. Do not disable RLS.
  if exists(select from unnest(array[
    'public.merchant_store_offer_prices'::regclass,
    'public.catalog_product_tax_classifications'::regclass,
    'public.merchant_store_sku_shipping_profiles'::regclass,
    'public.merchant_store_sku_fulfillment_origins'::regclass,
    'public.merchant_store_sku_delivery_promise_assignments'::regclass,
    'public.merchant_fulfillment_origins'::regclass,
    'public.delivery_promise_profiles'::regclass,
    'public.delivery_promise_weekly_schedules'::regclass
  ]) as src(relation) where pg_catalog.row_security_active(src.relation))
  then raise exception 'source_unavailable' using errcode='42501'; end if;

  on_date := (observed at time zone case p_destination
    when 'NL' then 'Europe/Amsterdam' when 'BE' then 'Europe/Brussels'
    when 'DE' then 'Europe/Berlin' when 'FR' then 'Europe/Paris' end)::date;
  can_see_publication := public.company_member_has_permission(p_company_id, actor, 'listings.read') is true
    and public.company_member_has_permission(p_company_id,actor,'channels.read') is true;

  with selected as (
    select k.id,k.product_id,r.position from unnest(p_skus) with ordinality r(id,position)
    join public.catalog_skus k on k.id=r.id and k.company_id=p_company_id
  )
  select jsonb_agg(jsonb_build_object(
    'sku',s.id,'product',s.product_id,
    'price_minor',case when pr.n=1 then pr.amount end,
    'price_until',case when pr.n=1 then pr.ends end,
    'price_conflict',pr.n>1,
    'tax_approved',tc.n=1,
    'publication',case when can_see_publication and pub.n=1 then pub.stage end,
    'assignments',coalesce(sh.options,'[]'::jsonb)
  ) order by s.position) into result from selected s
  left join lateral (
    select count(*) n,min(x.gross_amount_minor) amount,min(x.valid_to) ends
    from public.merchant_store_offer_prices x
    where x.merchant_store_id=p_store_id and x.catalog_sku_id=s.id
      and x.destination_country_code=p_destination and x.currency_code='EUR'
      and x.status='active' and x.valid_from<=observed
      and (x.valid_to is null or observed<x.valid_to)
  ) pr on true
  left join lateral (
    select count(*) n from public.catalog_product_tax_classifications c
    where c.product_id=s.product_id and c.country_code=p_destination
      and c.status='approved' and c.valid_from<=on_date
      and (c.valid_to is null or on_date<c.valid_to)
  ) tc on true
  left join lateral (
    select count(*) n,min(b.publication_status) stage
    from public.channel_accounts a
    join public.channel_listings l on l.channel_account_id=a.id and l.company_id=a.company_id
    left join public.borvat_direct_listing_publications b on b.channel_listing_id=l.id
    where can_see_publication and a.company_id=p_company_id and a.merchant_store_id=p_store_id
      and a.provider='borvat_direct' and l.sku_id=s.id and l.offer_id is null and l.units_per_offer=1
  ) pub on true
  left join lateral (
    select jsonb_agg(jsonb_build_object('mode',a.fulfillment_mode,'origin',o.label)
        order by o.label,a.fulfillment_mode,o.id) options
    from public.merchant_store_sku_shipping_profiles sp
    join public.merchant_store_sku_delivery_promise_assignments a
      on a.shipping_profile_id=sp.id and a.company_id=sp.company_id
      and a.merchant_store_id=sp.merchant_store_id and a.status='active'
    join public.merchant_store_sku_fulfillment_origins so
      on so.shipping_profile_id=sp.id and so.company_id=sp.company_id
      and so.merchant_store_id=sp.merchant_store_id and so.status='active'
      and so.fulfillment_origin_id=a.fulfillment_origin_id
    join public.merchant_fulfillment_origins o on o.id=so.fulfillment_origin_id
      and o.company_id=sp.company_id and o.merchant_store_id=sp.merchant_store_id and o.status='active'
    join public.delivery_promise_profiles pp on pp.id=a.delivery_promise_profile_id and pp.status='active'
      and ((a.fulfillment_mode='merchant_fulfilled' and pp.scope_type='merchant_store'
           and pp.company_id=p_company_id and pp.merchant_store_id=p_store_id)
        or (a.fulfillment_mode='platform_fulfilled' and pp.scope_type='platform'
           and pp.company_id is null and pp.merchant_store_id is null))
    where sp.company_id=p_company_id and sp.merchant_store_id=p_store_id
      and sp.catalog_sku_id=s.id and sp.status='active'
      and (select count(*) from public.delivery_promise_weekly_schedules ws
           where ws.delivery_promise_profile_id=pp.id)=7
  ) sh on true;
  if jsonb_array_length(result) is distinct from cardinality(p_skus)
  then raise exception 'incomplete_selection' using errcode='22023'; end if;
  return jsonb_build_object('actor',actor,'company',p_company_id,'store',p_store_id,
    'market',p_destination,'currency','EUR','observed',observed,'items',result);
end
$$;
revoke all on function public.seller_store_facts_v1(uuid,uuid,text,uuid[]) from public,anon;
grant execute on function public.seller_store_facts_v1(uuid,uuid,text,uuid[]) to authenticated;
