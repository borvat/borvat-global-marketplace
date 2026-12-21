-- Review candidate only. The runner supplies a disposable cluster, fixtures and
-- one new NOLOGIN role. This is intentionally outside application migrations.
do $$
begin
  if current_user <> 'borvat_local_lab' or current_database() <> 'postgres'
     or inet_server_addr() is not null or current_setting('listen_addresses') <> ''
     or current_setting('borvat.fixture',true) is distinct from 'dispatch-native-test-v1'
     or not exists (select 1 from pg_roles where rolname='dispatch_reader_v1'
                and not (rolcanlogin or rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolinherit))
     or exists (select 1 from pg_auth_members g join pg_roles r
                on r.oid in (g.roleid,g.member) where r.rolname='dispatch_reader_v1')
  then raise exception 'isolated channel fixture required'; end if;
end $$;

-- Internal source, event and queue records never enter the seller client.
-- Preserve the separate worker role. An inherited column grant must fail the trial.
revoke select on public.channel_orders, public.channel_order_lines,
 public.channel_order_inbox, public.channel_order_events, public.channel_shipments,
 public.channel_shipment_events, public.shipment_outbox_events, public.shipment_outbox_dead_letters
 from public, anon, authenticated;

do $$
declare source text;
begin
  foreach source in array array['channel_orders','channel_order_lines','channel_order_inbox',
    'channel_order_events','channel_shipments','channel_shipment_events',
    'shipment_outbox_events','shipment_outbox_dead_letters'] loop
    if has_any_column_privilege('authenticated','public.'||source,'select')
      or has_any_column_privilege('anon','public.'||source,'select')
      or has_any_column_privilege('dispatch_reader_v1','public.'||source,'select') then
      raise exception 'incomplete raw channel boundary';
    end if;
  end loop;
end $$;

create schema dispatch_private_v1;
revoke all on schema dispatch_private_v1 from public,anon,authenticated,service_role;
create table dispatch_private_v1.assignments(
  actor uuid not null references auth.users(id),
  company uuid not null references public.companies(id),
  account uuid not null references public.channel_accounts(id),
  slot smallint not null check (slot between 1 and 999),
  until_at timestamptz not null check (isfinite(until_at)),
  primary key(actor,company,account), unique(actor,company,slot)
);
revoke all on dispatch_private_v1.assignments from public,anon,authenticated,service_role;
alter table dispatch_private_v1.assignments enable row level security;
create policy assigned on dispatch_private_v1.assignments for select to dispatch_reader_v1
 using (actor = (select auth.uid()) and until_at > statement_timestamp());
grant usage on schema dispatch_private_v1 to dispatch_reader_v1;
grant select on dispatch_private_v1.assignments to dispatch_reader_v1;
grant execute on function public.has_role(uuid,public.app_role), public.is_company_member(uuid,uuid),
 public.company_member_has_permission(uuid,uuid,text) to dispatch_reader_v1;

-- Even the function owner cannot read addresses, messages, external IDs,
-- last_error, tracking codes, payloads, names, prices, inbox or audit records.
grant select (id,company_id,provider,merchant_store_id,status,control_state) on public.channel_accounts to dispatch_reader_v1;
grant select (id,company_id,channel_account_id,order_placed_at) on public.channel_orders to dispatch_reader_v1;
grant select (id,company_id,channel_account_id,order_id,fulfilment_method,quantity,status,ean,sku_id)
 on public.channel_order_lines to dispatch_reader_v1;
grant select (id,company_id,channel_account_id,channel_order_line_id,status,shipped_at,bol_confirmed_at,terminal_at)
 on public.channel_shipments to dispatch_reader_v1;
grant select (company_id,channel_account_id,channel_shipment_id,event_kind,status)
 on public.shipment_outbox_events to dispatch_reader_v1;
grant select (company_id,sku_id,ean) on public.channel_ean_map to dispatch_reader_v1;
grant select (id,company_id) on public.catalog_skus to dispatch_reader_v1;
-- The small catalogue relation is a test scaffold. No existing policy is removed.
alter table public.catalog_skus enable row level security;
create policy dispatch_accounts on public.channel_accounts for select to dispatch_reader_v1
 using (exists(select 1 from dispatch_private_v1.assignments x
    where x.company=channel_accounts.company_id and x.account=channel_accounts.id));
create policy dispatch_orders on public.channel_orders for select to dispatch_reader_v1
 using (exists(select 1 from dispatch_private_v1.assignments x
    where x.company=channel_orders.company_id and x.account=channel_orders.channel_account_id));
create policy dispatch_lines on public.channel_order_lines for select to dispatch_reader_v1
 using (exists(select 1 from dispatch_private_v1.assignments x
    where x.company=channel_order_lines.company_id and x.account=channel_order_lines.channel_account_id));
create policy dispatch_shipments on public.channel_shipments for select to dispatch_reader_v1
 using (exists(select 1 from dispatch_private_v1.assignments x
    where x.company=channel_shipments.company_id and x.account=channel_shipments.channel_account_id));
create policy dispatch_queue on public.shipment_outbox_events for select to dispatch_reader_v1
 using (exists(select 1 from dispatch_private_v1.assignments x
    where x.company=shipment_outbox_events.company_id and x.account=shipment_outbox_events.channel_account_id));
create policy dispatch_map on public.channel_ean_map for select to dispatch_reader_v1
 using (exists(select 1 from dispatch_private_v1.assignments x where x.company=channel_ean_map.company_id));
create policy dispatch_skus on public.catalog_skus for select to dispatch_reader_v1
 using (exists(select 1 from dispatch_private_v1.assignments x where x.company=catalog_skus.company_id));

-- Same GS1 syntax rule as packages/markets/gtin.mjs. SQL must never pass
-- an arbitrary value from a channel's free-text EAN field to the client.
create function dispatch_private_v1.gtin(v text) returns text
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
revoke all on function dispatch_private_v1.gtin(text) from public,anon,authenticated,service_role;
grant execute on function dispatch_private_v1.gtin(text) to dispatch_reader_v1;

-- A company can have multiple external channels and stores. The legacy
-- schema forbids binding an external account to a BORVAT shop. Require an
-- independent channel assignment and never accept a browser-supplied shop.
create function public.seller_dispatch_v1(
  p_actor uuid, p_company uuid, p_account uuid, p_group text,
  p_gtin text, p_page integer, p_revision text
) returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare
  v_actor uuid:=auth.uid();
  slots jsonb; chosen int; expires_at timestamptz; header jsonb; result jsonb;
  checked_at timestamptz:=statement_timestamp(); can_catalog boolean;
  n integer; complete boolean; revision text; counts jsonb; total integer; entries jsonb;
begin
  if v_actor is null or v_actor is distinct from p_actor or p_company is null
    or auth.role() is distinct from 'authenticated'
    or public.has_role(v_actor,'seller') is not true
    or public.is_company_member(p_company,v_actor) is not true
    or public.company_member_has_permission(p_company,v_actor,'orders.read') is not true
    or public.company_member_has_permission(p_company,v_actor,'channels.read') is not true
  then raise exception 'dispatch unavailable' using errcode='42501'; end if;
  can_catalog:=public.company_member_has_permission(p_company,v_actor,'catalog.read') is true;
  if p_group is null or p_group not in ('all','check','waiting','managed','closed')
    or p_page is null or p_page not between 1 and 209
    or (p_page>1 and p_revision is null)
    or (p_revision is not null and p_revision !~ '^[a-f0-9]{64}$')
    or (p_gtin is not null and (not can_catalog or dispatch_private_v1.gtin(p_gtin) is distinct from p_gtin))
  then raise exception 'invalid selection' using errcode='22023'; end if;

  select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'slot',x.slot) order by x.slot),'[]'),
    max(x.slot) filter (where a.id=p_account),
    least(checked_at + interval '60 seconds',min(x.until_at))
  into slots,chosen,expires_at
  from dispatch_private_v1.assignments x
  join public.channel_accounts a on a.company_id=x.company and a.id=x.account
  where x.actor=v_actor and x.company=p_company and x.until_at>checked_at
    and a.provider='bol' and a.merchant_store_id is null and a.status='active'
    and a.control_state in ('read_only_import','active');
  header:=jsonb_build_object('scope','borvat.channel-review.v1','actor',v_actor,'company',p_company,
    'accounts',slots,'barcode',can_catalog,'observed',checked_at,'expires',expires_at);
  if p_account is null then
    if p_page<>1 or p_revision is not null or p_group<>'all' or p_gtin is not null
      then raise exception 'invalid selection' using errcode='22023'; end if;
    return header || jsonb_build_object('page',null);
  end if;
  if chosen is null then raise exception 'dispatch unavailable' using errcode='42501'; end if;

  -- Never treat a server cap, a cross-tenant order reference or a late page
  -- as an empty queue. All statements in this STABLE read share one snapshot.
  select count(*) into n from (
    select 1 from public.channel_order_lines l where l.company_id=p_company
      and l.channel_account_id=p_account limit 5001
  ) z;
  if n>5000 then raise exception 'dispatch limit' using errcode='54000'; end if;

  with base as materialized (
    select l.id, o.id as oid, o.order_placed_at as placed, l.quantity, l.ean, l.sku_id,
      case when can_catalog then dispatch_private_v1.gtin(l.ean) end as code,
      l.status as stage, l.fulfilment_method as method,
      s.status as shipment, s.shipped_at, s.bol_confirmed_at, s.terminal_at, q.status as notice
    from public.channel_order_lines l
    left join public.channel_orders o
      on o.company_id=p_company and o.channel_account_id=p_account and o.id=l.order_id
    left join public.channel_shipments s
      on s.company_id=p_company and s.channel_account_id=p_account
      and s.channel_order_line_id=l.id and s.status<>'cancelled'
    left join public.shipment_outbox_events q
      on q.company_id=p_company and q.channel_account_id=p_account
      and q.channel_shipment_id=s.id and q.event_kind='bol.shipment.confirm'
    where l.company_id=p_company and l.channel_account_id=p_account
  ), forms as (
    -- Only equivalent GS1 forms. A normalized code tied to different SKUs
    -- must be suppressed even if one of the source strings is an exact match.
    select code,right(code,d) as ean
    from (select distinct code from base where code is not null) k
    cross join unnest(array[8,12,13,14]) d
    where lpad(right(code,d),14,'0')=code
  ), mapped as (
    select f.code, (array_agg(m.sku_id))[1] as sku from forms f
    join public.channel_ean_map m on m.company_id=p_company and m.ean=f.ean
    left join public.catalog_skus k on k.company_id=p_company and k.id=m.sku_id
    group by f.code having count(distinct m.sku_id)=1 and bool_and(k.id is not null)
  ), classified as (
    select b.id,b.oid,b.placed,b.quantity,
      case when m.sku=b.sku_id then b.ean end as ean,
      case when m.sku=b.sku_id then b.code end as matched,
      case
        when stage='cancelled' and shipment is null then 'cancelled'
        when stage='exception_fbb' and method='FBB' and shipment is null then 'managedByBol'
        when method<>'FBR' then 'needsReview'
        when shipment is null then case
          when stage='exception_offer_not_linked' then 'unlinked'
          when stage='pending_reservation' and b.sku_id is not null then 'waitingReservation'
          when stage='reserved' and b.sku_id is not null then 'reserved'
          else 'needsReview' end
        when stage not in ('reserved','shipped') or b.sku_id is null or shipped_at is null
          or shipped_at not between placed and checked_at then 'needsReview'
        when shipment='pending_bol_confirmation' and bol_confirmed_at is null and terminal_at is null
          and notice in ('failed','dead') then 'retry'
        when shipment='pending_bol_confirmation' and bol_confirmed_at is null and terminal_at is null
          and notice in ('pending','in_flight','succeeded') then 'pendingConfirmation'
        when bol_confirmed_at is null or bol_confirmed_at not between shipped_at and checked_at
          or notice is distinct from 'succeeded' then 'needsReview'
        when shipment='bol_confirmed' and terminal_at is null then 'confirmed'
        when shipment='delivered' and terminal_at between bol_confirmed_at and checked_at then 'reportedDelivered'
        when shipment='returned' and terminal_at between bol_confirmed_at and checked_at then 'reportedReturn'
        else 'needsReview'
      end as state
    from base b left join mapped m on m.code=b.code
  ), grouped as (
    select c.*,case
      when state in ('unlinked','needsReview','retry') then 'check'
      when state in ('waitingReservation','reserved','pendingConfirmation') then 'waiting'
      when state in ('managedByBol','confirmed') then 'managed'
      else 'closed' end as bucket
    from classified c
  )
  select coalesce(jsonb_agg(jsonb_build_object('line',id,'order',oid,'ordered',placed,'units',quantity,
         'ean',ean,'state',state,'group',bucket)
       order by case bucket when 'check' then 1 when 'waiting' then 2 when 'managed' then 3 else 4 end,
                placed,id) filter(where p_gtin is null or matched=p_gtin),'[]'),
    count(*)=n and coalesce(bool_and(oid is not null and placed is not null
      and placed between '1970-01-01 00:00:00Z'::timestamptz and checked_at),true)
  into entries,complete from grouped;
  if complete is not true then raise exception 'dispatch incomplete' using errcode='40001'; end if;

  revision:=encode(sha256(convert_to(jsonb_build_array('borvat.channel-review.v1',v_actor,p_company,
    p_account,chosen,can_catalog,slots,p_gtin,entries)::text,'UTF8')),'hex');
  if p_revision is not null and p_revision<>revision then
    raise exception 'dispatch changed' using errcode='40001';
  end if;
  select jsonb_build_object('all',count(*),
      'check',count(*) filter(where e->>'group'='check'),
      'waiting',count(*) filter(where e->>'group'='waiting'),
      'managed',count(*) filter(where e->>'group'='managed'),
      'closed',count(*) filter(where e->>'group'='closed'))
    into counts from jsonb_array_elements(entries) e;
  total:=(counts->>p_group)::int;
  if p_page>1 and 24*(p_page-1)>=total then
    raise exception 'invalid selection' using errcode='22023';
  end if;
  select coalesce(jsonb_agg(z.e order by z.i),'[]') into result from (
    select e,i from jsonb_array_elements(entries) with ordinality as x(e,i)
    where p_group='all' or e->>'group'=p_group
    order by i offset (p_page-1)*24 limit 24
  ) z;
  return header || jsonb_build_object('page',jsonb_build_object('account',p_account,
    'group',p_group,'gtin',p_gtin,'number',p_page,'revision',revision,'counts',counts,'entries',result));
end $$;

revoke all on function public.seller_dispatch_v1(uuid,uuid,uuid,text,text,integer,text)
 from public,anon,authenticated,service_role;
grant execute on function public.seller_dispatch_v1(uuid,uuid,uuid,text,text,integer,text)
 to authenticated;
grant create on schema public to dispatch_reader_v1;
alter function public.seller_dispatch_v1(uuid,uuid,uuid,text,text,integer,text) owner to dispatch_reader_v1;
revoke create on schema public from dispatch_reader_v1;
