-- Reviewed engineering candidate for a fresh local test cluster only.
-- Run in one transaction. No hosted migration, account provisioning,
-- notification transport, checkout or financial side effect is included.
do $$
begin
  if current_user<>'borvat_local_lab' or inet_server_addr() is not null
    or current_setting('listen_addresses')<>'' then
    raise exception 'isolated PostgreSQL fixture required';
  end if;
end $$;
create schema support_private_v1;
revoke all on schema support_private_v1 from public, anon, authenticated, service_role;

create table support_private_v1.agents (
  actor uuid primary key references auth.users(id),
  customers boolean not null default false,
  merchants boolean not null default false,
  until_at timestamptz not null
);
create table support_private_v1.representatives (
  actor uuid not null references auth.users(id),
  company uuid not null,
  shop uuid not null,
  primary key (actor,company,shop),
  foreign key (shop,company) references public.merchant_stores(id,company_id)
);
-- Independent evidence. A seller account on a legacy line, even with a
-- single membership, never proves which store is responsible. There is no
-- public writer and no backfill. Missing evidence leaves the case at BORVAT.
create table support_private_v1.bindings (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('order','product')),
  ref uuid not null,
  company uuid not null,
  shop uuid not null,
  owner_id uuid,
  receipt uuid,
  product uuid not null,
  seller uuid not null,
  units integer not null check (units>0),
  unit_price integer not null check (unit_price>=0),
  label text not null,
  active boolean not null default true,
  unique (kind,ref),
  foreign key (shop,company) references public.merchant_stores(id,company_id),
  check (case kind when 'order' then owner_id is not null and receipt is not null
    else owner_id is null and receipt is null and ref=product and units=1 end)
);

create table support_private_v1.tickets (
  id uuid primary key default gen_random_uuid(),
  service_id uuid unique not null default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  kind text not null check (kind in ('order','product','general','merchant')),
  topic text not null,
  lang text not null check (lang in ('nl','de','fr','en','ar')),
  seller uuid,
  company uuid,
  shop uuid,
  binding uuid,
  source jsonb,
  gtin text,
  state text not null default 'waitingPlatform'
    check (state in ('waitingPlatform','waitingSeller','waitingBuyer','waitingMerchant','review','closed')),
  revision uuid not null default gen_random_uuid(),
  service_revision uuid not null default gen_random_uuid(),
  seq smallint not null default 0 check (seq between 0 and 40),
  touched timestamptz not null default clock_timestamp(),
  referred timestamptz,
  foreign key (shop,company) references public.merchant_stores(id,company_id),
  check (id<>service_id and (company is null)=(shop is null)),
  check ((kind in ('order','product'))=(source is not null)),
  check (gtin is null or (kind='merchant' and gtin ~ '^[0-9]{14}$')),
  check (binding is null or (source is not null and shop is not null and seller is not null))
);
create index ticket_initiator on support_private_v1.tickets(owner_id,touched desc,id);
create index ticket_store on support_private_v1.tickets(company,shop,seller,referred desc) where referred is not null;
create index ticket_queue on support_private_v1.tickets(kind,state,touched desc,id);
create unique index ticket_source_open on support_private_v1.tickets(owner_id,kind,(source->>'ref'),topic)
  where kind in ('order','product') and state<>'closed';

create table support_private_v1.events (
  ticket uuid not null references support_private_v1.tickets(id),
  seq smallint not null,
  actor uuid not null references auth.users(id),
  audience text not null check (audience in ('buyer','seller','merchant')),
  platform boolean not null,
  action text not null check (action in ('open','consult','answer','reply','close','review')),
  body text,
  prompt text,
  at_time timestamptz not null,
  primary key (ticket,seq),
  check ((action='consult')=(prompt is not null)),
  check ((action in ('close','consult'))=(body is null)),
  check (audience<>'seller' or (platform and action='consult') or (not platform and action='reply'))
);
create table support_private_v1.receipts (
  actor uuid not null,
  key uuid not null,
  fingerprint bytea not null,
  ticket uuid not null references support_private_v1.tickets(id),
  revision uuid not null,
  primary key(actor,key)
);
create table support_private_v1.inspections (
  actor uuid not null,
  ticket uuid not null references support_private_v1.tickets(id),
  channel text not null,
  revision uuid not null,
  at_time timestamptz not null default clock_timestamp()
);
alter table support_private_v1.agents enable row level security;
alter table support_private_v1.representatives enable row level security;
alter table support_private_v1.bindings enable row level security;
alter table support_private_v1.tickets enable row level security;
alter table support_private_v1.events enable row level security;
alter table support_private_v1.receipts enable row level security;
alter table support_private_v1.inspections enable row level security;
revoke all on all tables in schema support_private_v1 from public, anon, authenticated, service_role;

-- Screening supplements the independent message streams. It is not consent
-- to share text. In particular there is no free-text staff-to-seller path
-- inside a buyer question.
create function support_private_v1.clean(raw text, limit_chars int)
returns boolean language plpgsql immutable set search_path='' as $$
declare s text;
begin
  if raw is null or length(raw) not between 1 and limit_chars or raw<>btrim(raw,E' \n\r\t')
    or raw ~ U&'[\0001-\0009\000B-\001F\007F-\009F\00AD\034F\061C\200B-\200F\202A-\202E\2060-\206F\FEFF<>]' then
    return false;
  end if;
  s := lower(translate(normalize(replace(raw,E'\n',' '),NFKC),
    '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹。｡','01234567890123456789..'));
  return s !~ '(@|%40|&#(0*64|x0*40);|&commat;|www[.]|https?://|mailto:|tel:|([0-9][ ()+./-]*){7})'
    and s !~ '[.](nl|be|de|fr|eu|com|net|org|io|shop|store|me|link|test|invalid|online|info|app|biz|co|uk)([^a-z0-9-]|$)'
    and s !~ '(\[|\(|\{)[ ]*(at|at-sign|arrobase|arobase|apenstaartje|ät|آت|ات|dot|punt|punkt|point|نقطة)[ ]*(\]|\)|\})'
    and s !~ '(^| )(at|arrobase|arobase|apenstaartje|ät|آت|ات) +[^ ]+( +(dot|punt|punkt|point|نقطة) +| *[.] *)[^ ]{2,}';
end $$;

create function support_private_v1.gtin_key(raw text)
returns text language plpgsql immutable strict set search_path='' as $$
declare digits text; total int:=0;
begin
  if raw !~ '^([0-9]{8}|[0-9]{12,14})$' or raw ~ '^0+$' then return null; end if;
  digits:=lpad(raw,14,'0');
  for n in 1..14 loop
    total:=total+substr(digits,n,1)::int*(case when n%2=1 then 3 else 1 end);
  end loop;
  return case when total%10=0 then digits end;
end $$;

-- User, role and membership predicates are evaluated by the controlled
-- definer. Treat any association with a case party as an operator conflict.
create function support_private_v1.rep(u uuid,c uuid,s uuid,restricted boolean)
returns boolean language sql stable set search_path='' as $$
  select exists (
    select 1 from support_private_v1.representatives r
    join public.company_members m on m.user_id=r.actor and m.company_id=r.company and m.status='active'
    join public.merchant_stores w on w.id=r.shop and w.company_id=r.company
    join public.user_roles x on x.user_id=r.actor and x.role='seller'
    where r.actor=u and r.company=c and r.shop=s
      and (w.status='active' or (restricted and w.status in ('suspended','draft')))
  )
$$;
create function support_private_v1.agent(u uuid,a text)
returns boolean language sql stable set search_path='' as $$
  select exists (
    select 1 from support_private_v1.agents g
    join public.user_roles r on r.user_id=g.actor and r.role='admin'
    where g.actor=u and g.until_at>statement_timestamp()
      and ((a='customers' and g.customers) or (a='merchants' and g.merchants))
  )
$$;

-- Reference checks do not select an address, tracking data, customer
-- profile or a different merchant's rows from the same receipt.
create function support_private_v1.source_for(u uuid,k text,r uuid)
returns table (detail jsonb, vendor uuid, firm uuid, storefront uuid, proof uuid)
language plpgsql stable set search_path='' as $$
declare
  item uuid; receipt_id uuid; units_n int; cents int; caption text; buyer_id uuid;
begin
  if k='order' then
    select i.seller_id,i.product_id,i.order_id,i.quantity,i.price_cents,i.title,o.user_id
      into vendor,item,receipt_id,units_n,cents,caption,buyer_id
      from public.order_items i join public.orders o on o.id=i.order_id
      where i.id=r and o.user_id=u;
  elsif k='product' then
    select p.seller_id,p.id,1,p.price_cents,p.title into vendor,item,units_n,cents,caption
      from public.products p where p.id=r and p.is_active and not p.is_draft;
  else return;
  end if;
  if item is null or units_n<1 or cents<0 or vendor is null then return; end if;
  select b.company,b.shop,b.id into firm,storefront,proof
    from support_private_v1.bindings b
    where b.kind=k and b.ref=r and b.active and b.product=item and b.seller=vendor
      and b.owner_id is not distinct from buyer_id and b.receipt is not distinct from receipt_id
      and b.units=units_n and b.unit_price=cents and b.label=caption;
  -- The stamp lets the buyer confirm a particular selection. It confers no
  -- authority. The server independently repeats ownership and binding checks.
  detail:=jsonb_build_object('ref',r,'title',case when support_private_v1.clean(caption,500)
    and strpos(caption,E'\n')=0 then caption end,'quantity',units_n,'unitCents',cents,
    'stamp',encode(sha256(convert_to(jsonb_build_array(k,r,receipt_id,item,vendor,units_n,cents,caption,proof,firm,storefront)::text,'UTF8')),'hex'));
  return next;
end $$;

create function support_private_v1.linked(t support_private_v1.tickets)
returns boolean language sql stable set search_path='' as $$
  select t.binding is not null and t.seller<>t.owner_id
    and not exists (select 1 from public.company_members m where m.user_id=t.owner_id and m.company_id=t.company)
    and not exists (select 1 from public.companies c where c.owner_user_id=t.owner_id and c.id=t.company)
    and exists (select 1 from support_private_v1.source_for(t.owner_id,t.kind,(t.source->>'ref')::uuid) d
        where d.detail=t.source and d.vendor=t.seller and d.firm=t.company
          and d.storefront=t.shop and d.proof=t.binding)
    and support_private_v1.rep(t.seller,t.company,t.shop,false)
$$;

create function support_private_v1.visible(t support_private_v1.tickets,u uuid,a text,c uuid,s uuid)
returns boolean language plpgsql stable set search_path='' as $$
begin
  if a='buyer' then return t.owner_id=u and t.kind<>'merchant'; end if;
  if a in ('merchant','seller') then
    if t.shop is distinct from s or t.company is distinct from c then return false; end if;
    if a='merchant' then
      return t.kind='merchant' and t.owner_id=u and support_private_v1.rep(u,c,s,t.topic='account');
    end if;
    return t.kind in ('order','product') and t.referred is not null and t.seller=u
      and support_private_v1.linked(t);
  end if;
  if not support_private_v1.agent(u,a) or (a='merchants')<>(t.kind='merchant')
    or u=t.owner_id or u is not distinct from t.seller then return false; end if;
  if exists (
    select 1 from public.company_members m
    where m.user_id=u and (m.company_id=t.company or exists (
      select 1 from public.company_members n where n.company_id=m.company_id and n.user_id=t.seller
    ))
  ) or exists (
    select 1 from public.companies q where q.owner_user_id=u and (q.id=t.company or exists (
      select 1 from public.company_members n where n.company_id=q.id and n.user_id=t.seller))
  ) then return false; end if;
  if t.state='review' and exists(
    select 1 from support_private_v1.events e where e.ticket=t.id and e.platform and e.actor=u
  ) then return false; end if;
  return true;
end $$;

create function support_private_v1.actions(t support_private_v1.tickets,a text)
returns text[] language plpgsql stable set search_path='' as $$
declare choices text[]:='{}';
begin
  if t.state='closed' or t.seq>=40 then return choices; end if;
  if a in ('buyer','merchant') then
    if t.state in ('waitingBuyer','waitingMerchant') and t.seq<38 then
      choices:=array['reply','review'];
    end if;
    return array_append(choices,'close');
  end if;
  if a='seller' and t.state='waitingSeller' and t.seq<38 then return array['reply']; end if;
  if a in ('customers','merchants') and t.state in ('waitingPlatform','waitingSeller','review') and t.seq<39 then
    choices:=array['answer'];
    if t.state='waitingPlatform' and t.seq<37 and support_private_v1.linked(t) then
      choices:=array_append(choices,'consult');
    end if;
  end if;
  return choices;
end $$;

-- Distinct, opaque identifiers on the two sides. No original subject,
-- buyer language, hidden event timestamps or private sequence in shop reads.
create function support_private_v1.summary_for(t support_private_v1.tickets,a text)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object(
    'ticket',case when a='seller' then t.service_id else t.id end,
    'kind',t.kind,
    'topic',case when a='seller' then 'service' else t.topic end,
    'language',case when a<>'seller' then t.lang end,
    'state',case when a='seller' and t.state<>'waitingSeller' then 'readOnly'
      when a='buyer' and t.state='waitingSeller' then 'waitingPlatform' else t.state end,
    'updatedAt',case when a='seller' then t.referred else t.touched end,
    'pending',case a when 'buyer' then t.state='waitingBuyer'
       when 'seller' then t.state='waitingSeller' when 'merchant' then t.state='waitingMerchant'
       else t.state in ('waitingPlatform','review') end)
$$;

create function support_private_v1.workspace(t support_private_v1.tickets)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object(
    'name',case when support_private_v1.clean(w.display_name,120) then w.display_name end,
    'organisation',case when support_private_v1.clean(q.name,120) then q.name end,
    'code',right(w.id::text,8))
  from public.merchant_stores w join public.companies q on q.id=w.company_id
  where w.id=t.shop and q.id=t.company and
    (t.kind='merchant' or support_private_v1.linked(t))
$$;

create function support_private_v1.detail_for(t support_private_v1.tickets,a text)
returns jsonb language sql stable set search_path='' as $$
  select support_private_v1.summary_for(t,a) || jsonb_build_object(
    'revision',case when a='seller' then t.service_revision else t.revision end,
    'actions',support_private_v1.actions(t,a),
    'workspace',case when a in ('customers','merchants') then support_private_v1.workspace(t) end,
    'source',case when a='buyer' then t.source else t.source - 'stamp' end,
    'gtin',t.gtin,
    'events',(select jsonb_agg(jsonb_build_object('channel',e.audience,'platform',e.platform,
          'action',e.action,'body',e.body,'prompt',e.prompt,'at',e.at_time) order by e.seq)
        from support_private_v1.events e
        where e.ticket=t.id and (a in ('customers','merchants') or e.audience=a)))
$$;

create function support_private_v1.ok(u uuid,a text,c uuid,s uuid,d jsonb)
returns jsonb language sql immutable set search_path='' as $$
  select jsonb_build_object('status','ok','actor',u,'as',a,'company',c,'store',s,'data',d)
$$;

-- Obtain the actor rows after waiting for the receipt or ticket lock.
-- Revocation may have committed between entry and that wait. Keep a share
-- lock through the write and do not accept an obsolete initial role check.
create function support_private_v1.hold_authority(u uuid,a text,c uuid,s uuid,topic text)
returns boolean language plpgsql volatile set search_path='' as $$
begin
  if a='buyer' then
    perform 1 from public.user_roles where user_id=u and role='buyer' for share;
  elsif a in ('seller','merchant') then
    perform 1 from support_private_v1.representatives r
      join public.company_members m on m.user_id=r.actor and m.company_id=r.company and m.status='active'
      join public.merchant_stores w on w.id=r.shop and w.company_id=r.company
      join public.user_roles x on x.user_id=r.actor and x.role='seller'
      where r.actor=u and r.shop=s and r.company=c
        and (w.status='active' or (a='merchant' and topic='account' and w.status in ('suspended','draft')))
      for share of r,m,w,x;
  elsif a in ('customers','merchants') then
    perform 1 from support_private_v1.agents g
      join public.user_roles r on r.user_id=g.actor and r.role='admin'
      where g.actor=u and g.until_at>clock_timestamp()
        and ((a='customers' and g.customers) or (a='merchants' and g.merchants))
      for share of g,r;
  else return false;
  end if;
  return found;
end $$;

create function public.support_service_v1(p_actor uuid,p_request jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  denied constant jsonb:='{"status":"denied"}';
  invalid constant jsonb:='{"status":"invalid"}';
  stale constant jsonb:='{"status":"stale"}';
  u uuid:=auth.uid();
  a text:=p_request->>'as';
  op text:=p_request->>'op';
  base_keys text[]:=array['as','op'];
  c uuid; s uuid; ref_id uuid; requested uuid;
  t support_private_v1.tickets;
  prior support_private_v1.receipts;
  result jsonb;
  page_num int; mine boolean;
  kind_in text:=p_request->>'kind';
  topic_in text:=p_request->>'topic';
  language_in text:=p_request->>'language';
  action_in text:=p_request->>'action';
  body_in text:=p_request->>'body';
  prompt_in text:=p_request->>'prompt';
  digits text;
  src record;
  request_key uuid; signature bytea;
  from_staff boolean;
  target text;
  next_state text;
  now_at timestamptz;
  normalized text;
begin
  if auth.role() is distinct from 'authenticated' or u is null or u is distinct from p_actor
    or a is null or a not in ('buyer','merchant','seller','customers','merchants') then return denied; end if;
  if op is null or op not in ('shops','prepare','list','thread','send')
    or jsonb_typeof(p_request)<>'object' or octet_length(p_request::text)>10000 then return invalid; end if;
  if exists (select 1 from jsonb_each(p_request) f where jsonb_typeof(f.value)<>
    case when f.key in ('pending','confirmed') then 'boolean'
      when f.key='page' then 'number' else 'string' end) then return invalid; end if;

  from_staff:=a in ('customers','merchants');
  if from_staff and not support_private_v1.agent(u,a) then return denied; end if;
  if a='buyer' and not exists(select 1 from public.user_roles where user_id=u and role='buyer') then return denied; end if;
  if op='shops' then
    if a not in ('merchant','seller') or p_request-base_keys<>'{}'::jsonb then return denied; end if;
    select jsonb_agg(jsonb_build_object('company',r.company,'store',r.shop,'status',w.status,
        'organisation',case when support_private_v1.clean(q.name,120) then q.name end,
        'name',case when support_private_v1.clean(w.display_name,120) then w.display_name end)
        order by q.name,w.display_name,r.shop)
      into result
      from support_private_v1.representatives r
      join public.merchant_stores w on w.id=r.shop and w.company_id=r.company
      join public.companies q on q.id=r.company
      where r.actor=u and support_private_v1.rep(u,r.company,r.shop,a='merchant');
    if result is null then return denied; end if;
    return support_private_v1.ok(u,a,c,s,result);
  end if;
  if a in ('merchant','seller') then
    c:=(p_request->>'company')::uuid; s:=(p_request->>'store')::uuid;
    base_keys:=base_keys||array['company','store'];
    if not support_private_v1.rep(u,c,s,a='merchant') then return denied; end if;
  end if;
  if op='prepare' then
    if a<>'buyer' or p_request-(base_keys||array['kind','ref'])<>'{}'::jsonb then return denied; end if;
    select d.detail into result from support_private_v1.source_for(u,kind_in,(p_request->>'ref')::uuid) d;
    if not found then return denied; end if;
    return support_private_v1.ok(u,a,c,s,result);
  end if;
  if op='list' then
    if p_request-(base_keys||array['page','pending'])<>'{}'::jsonb
      or not (p_request ?& array['page','pending']) or (p_request->>'page') !~ '^(0|[1-9][0-9]{0,5})$' then return invalid; end if;
    page_num:=(p_request->>'page')::int; mine:=(p_request->>'pending')::boolean;
    with scoped as materialized (
      select support_private_v1.summary_for(q,a) as entry,
        case when a='seller' then q.referred else q.touched end as changed
      from support_private_v1.tickets q
      where (case a
        when 'buyer' then q.owner_id=u and q.kind<>'merchant'
        when 'merchant' then q.owner_id=u and q.shop=s and q.company=c and q.kind='merchant'
        when 'seller' then q.seller=u and q.shop=s and q.company=c and q.referred is not null
        when 'customers' then q.kind<>'merchant' else q.kind='merchant' end)
        and support_private_v1.visible(q,u,a,c,s)
    ), selected as (
      select * from scoped where not mine or (entry->>'pending')::boolean
      order by changed desc,entry->>'ticket' limit 12 offset page_num*12
    )
    select jsonb_build_object('total',(select count(*) from scoped),
      'pending',(select count(*) from scoped where (entry->>'pending')::boolean),
      'page',page_num,'items',coalesce((select jsonb_agg(entry order by changed desc,entry->>'ticket') from selected),'[]'::jsonb)) into result;
    return support_private_v1.ok(u,a,c,s,result);
  end if;
  if op='thread' then
    if p_request-(base_keys||array['ticket'])<>'{}'::jsonb then return invalid; end if;
    requested:=(p_request->>'ticket')::uuid;
    select * into t from support_private_v1.tickets q
      where (case when a='seller' then q.service_id=requested else q.id=requested end)
        and support_private_v1.visible(q,u,a,c,s) for share;
    if not found or not support_private_v1.hold_authority(u,a,c,s,t.topic) then return denied; end if;
    if not found or support_private_v1.visible(t,u,a,c,s) is not true then return denied; end if;
    if from_staff then
      insert into support_private_v1.inspections(actor,ticket,channel,revision) values (u,t.id,a,t.revision);
    end if;
    return support_private_v1.ok(u,a,c,s,support_private_v1.detail_for(t,a));
  end if;

  -- Commands require an explicit confirmation, a random retry key and a
  -- precise payload for this action. The service never infers a recipient.
  if action_in is null or action_in not in ('open','answer','consult','reply','review','close')
     or p_request->'confirmed' is distinct from 'true'::jsonb then return invalid; end if;
  request_key:=(p_request->>'key')::uuid;
  if request_key is null then return invalid; end if;
  base_keys:=base_keys||array['confirmed','key','action'];
  if action_in='consult' then
    if prompt_in is null then return invalid; end if;
    base_keys:=array_append(base_keys,'prompt');
  elsif action_in<>'close' then
    if not support_private_v1.clean(body_in,1200) then return invalid; end if;
    base_keys:=array_append(base_keys,'body');
  end if;
  if action_in='open' then
    if a not in ('buyer','merchant') then return denied; end if;
    if kind_in is null or topic_in is null or language_in is null or language_in not in ('nl','de','fr','en','ar')
       or not (case kind_in
        when 'general' then a='buyer' and topic_in in ('account','payment','delivery','returns','other')
        when 'order' then a='buyer' and topic_in in ('delivery','damage','wrongItem','returns','invoice','other')
        when 'product' then a='buyer' and topic_in in ('stock','contents','details','other')
        when 'merchant' then a='merchant' and topic_in in ('account','catalog','stock','orders','payout','invoice','other')
        else false end) then return invalid; end if;
    base_keys:=base_keys||array['kind','topic','language'];
    if kind_in in ('order','product') then
      ref_id:=(p_request->>'ref')::uuid;
      if ref_id is null or not p_request?'stamp' then return invalid; end if;
      base_keys:=base_keys||array['ref','stamp'];
    elsif kind_in='merchant' then
      if not support_private_v1.rep(u,c,s,topic_in='account') then return denied; end if;
      if topic_in in ('stock','catalog') and p_request?'gtin' then
        base_keys:=array_append(base_keys,'gtin');
        digits:=support_private_v1.gtin_key(p_request->>'gtin');
        if digits is null then return invalid; end if;
        p_request:=jsonb_set(p_request,'{gtin}',to_jsonb(digits));
      end if;
    end if;
  else
    base_keys:=base_keys||array['ticket','revision'];
    requested:=(p_request->>'ticket')::uuid;
    if requested is null or not p_request?'revision' then return invalid; end if;
  end if;
  if p_request-base_keys<>'{}'::jsonb then return invalid; end if;

  signature:=sha256(convert_to(p_request::text,'UTF8'));
  perform pg_advisory_xact_lock(hashtextextended('support-v1:'||u::text||':'||request_key::text,0));
  select * into prior from support_private_v1.receipts where actor=u and key=request_key;
  if found then
    if prior.fingerprint<>signature then return stale; end if;
    select * into t from support_private_v1.tickets where id=prior.ticket for share;
    if not found or not support_private_v1.hold_authority(u,a,c,s,t.topic) then return denied; end if;
    if not found or support_private_v1.visible(t,u,a,c,s) is not true then return denied; end if;
    return support_private_v1.ok(u,a,c,s,jsonb_build_object('ticket',case when a='seller' then t.service_id else t.id end,
      'key',request_key,'revision',prior.revision));
  end if;

  if action_in='open' then
    if not support_private_v1.hold_authority(u,a,c,s,topic_in) then return denied; end if;
    if kind_in in ('order','product') then
      select * into src from support_private_v1.source_for(u,kind_in,ref_id);
      if not found then return denied; end if;
      if src.detail->>'stamp' is distinct from p_request->>'stamp' then return stale; end if;
      insert into support_private_v1.tickets(owner_id,kind,topic,lang,seller,company,shop,binding,source)
        values(u,kind_in,topic_in,language_in,src.vendor,src.firm,src.storefront,src.proof,src.detail) returning * into t;
    else
      insert into support_private_v1.tickets(owner_id,kind,topic,lang,company,shop,gtin)
        values(u,kind_in,topic_in,language_in,c,s,digits) returning * into t;
    end if;
    next_state:='waitingPlatform';
  else
    select * into t from support_private_v1.tickets q
      where (case when a='seller' then q.service_id=requested else q.id=requested end)
        and support_private_v1.visible(q,u,a,c,s) for update;
    if not found or not support_private_v1.hold_authority(u,a,c,s,t.topic) then return denied; end if;
    if action_in='consult' or a='seller' then
      if t.binding is null or support_private_v1.visible(t,u,a,c,s) is not true then return denied; end if;
      perform 1 from support_private_v1.bindings b where b.id=t.binding and b.active for share;
      if not found or not support_private_v1.hold_authority(t.seller,'seller',t.company,t.shop,t.topic) then return denied; end if;
      if t.kind='order' then
        perform 1 from public.order_items i join public.orders o on o.id=i.order_id
          where i.id=(t.source->>'ref')::uuid and o.user_id=t.owner_id for share of i,o;
      else
        perform 1 from public.products p where p.id=(t.source->>'ref')::uuid for share;
      end if;
      if not found or support_private_v1.linked(t) is not true then return denied; end if;
    end if;
    if not found or support_private_v1.visible(t,u,a,c,s) is not true then return denied; end if;
    if (case when a='seller' then t.service_revision else t.revision end)
      is distinct from (p_request->>'revision')::uuid then return stale; end if;
    if not action_in=any(support_private_v1.actions(t,a)) then return denied; end if;
    if action_in='consult' and not (case t.kind
      when 'order' then prompt_in in ('dispatch','contents','return')
      when 'product' then prompt_in in ('contents','details','stock')
      else false end) then return invalid; end if;
    if action_in='answer' and t.kind<>'merchant' then
      normalized:=regexp_replace(lower(normalize(body_in,NFKC)),'[[:space:][:punct:]]','','g');
      if exists (select 1 from (
        select regexp_replace(lower(normalize(e.body,NFKC)),'[[:space:][:punct:]]','','g') as old
          from support_private_v1.events e where e.ticket=t.id and e.audience='seller' and e.body is not null
      ) m where m.old<>'' and (m.old=normalized or (length(m.old)>=8 and strpos(normalized,m.old)>0)))
      then return invalid; end if;
    end if;
    next_state:=case action_in
      when 'consult' then 'waitingSeller' when 'reply' then 'waitingPlatform'
      when 'answer' then case when t.kind='merchant' then 'waitingMerchant' else 'waitingBuyer' end
      when 'review' then 'review' when 'close' then 'closed' end;
  end if;

  target:=case when a='seller' or action_in='consult' then 'seller'
    when t.kind='merchant' then 'merchant' else 'buyer' end;
  now_at:=clock_timestamp();
  update support_private_v1.tickets q
    set state=next_state,seq=q.seq+1,revision=gen_random_uuid(),service_revision=gen_random_uuid(),touched=now_at,
      referred=case when target='seller' then now_at else q.referred end
    where q.id=t.id returning * into t;
  insert into support_private_v1.events(ticket,seq,actor,audience,platform,action,body,prompt,at_time)
    values(t.id,t.seq,u,target,from_staff,action_in,body_in,prompt_in,now_at);
  insert into support_private_v1.receipts(actor,key,fingerprint,ticket,revision)
    values(u,request_key,signature,t.id,case when a='seller' then t.service_revision else t.revision end);
  return support_private_v1.ok(u,a,c,s,jsonb_build_object('ticket',case when a='seller' then t.service_id else t.id end,
    'key',request_key,'revision',case when a='seller' then t.service_revision else t.revision end));
exception
  when invalid_text_representation or numeric_value_out_of_range then return invalid;
  when unique_violation then return stale;
  -- The exception block rolls all writes back. Never echo a command,
  -- database diagnostic or submitted text through an error result.
  when others then return jsonb_build_object('status','unavailable');
end $$;

revoke all on all functions in schema support_private_v1 from public, anon, authenticated, service_role;
revoke all on function public.support_service_v1(uuid,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.support_service_v1(uuid,jsonb) to authenticated;
