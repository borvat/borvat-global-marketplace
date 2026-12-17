-- BORVAT sourcing ready-stock section. Additive only; NOT applied by this PR.
-- Admin-curated lots only. Supplier identity/contact and evidence references
-- stay admin/server-side; sellers see an anonymised approved lot summary.
-- No supplier contact, reservation, order or payment path exists here.
-- Missing landed-cost inputs stay null and profitability is «غير مثبت».

create table if not exists public.sourcing_lots (
  id uuid primary key default gen_random_uuid(),
  supplier_code text not null check (length(trim(supplier_code)) > 0),
  supplier_name_private text,
  supplier_contact_private text,
  title text not null check (length(trim(title)) > 0),
  category text not null check (length(trim(category)) > 0),
  country_origin text not null check (length(trim(country_origin)) > 0),
  warehouse_country text not null check (length(trim(warehouse_country)) > 0),
  ready_stock_quantity integer not null check (ready_stock_quantity >= 0),
  moq integer not null check (moq > 0),
  unit_price_cents integer not null check (unit_price_cents >= 0),
  currency text not null default 'EUR' check (currency = 'EUR'),
  incoterm text check (incoterm is null or incoterm in ('EXW','FCA','FOB','CIF','DAP','DDP')),
  lead_time_days integer check (lead_time_days is null or lead_time_days >= 0),
  status text not null default 'draft'
    check (status in ('draft','pending_review','approved_paused','paused','rejected')),
  valid_until timestamptz,
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (moq <= greatest(ready_stock_quantity, moq))
);

create index if not exists sourcing_lots_status_idx
  on public.sourcing_lots (status, valid_until, created_at desc);
create index if not exists sourcing_lots_category_idx
  on public.sourcing_lots (category, warehouse_country, status);

create table if not exists public.sourcing_lot_costs (
  lot_id uuid primary key references public.sourcing_lots(id) on delete cascade,
  freight_cents_per_unit integer check (freight_cents_per_unit is null or freight_cents_per_unit >= 0),
  duty_cents_per_unit integer check (duty_cents_per_unit is null or duty_cents_per_unit >= 0),
  insurance_cents_per_unit integer check (insurance_cents_per_unit is null or insurance_cents_per_unit >= 0),
  handling_cents_per_unit integer check (handling_cents_per_unit is null or handling_cents_per_unit >= 0),
  warehousing_cents_per_unit integer check (warehousing_cents_per_unit is null or warehousing_cents_per_unit >= 0),
  platform_fee_cents_per_unit integer check (platform_fee_cents_per_unit is null or platform_fee_cents_per_unit >= 0),
  payment_fee_cents_per_unit integer check (payment_fee_cents_per_unit is null or payment_fee_cents_per_unit >= 0),
  target_sale_price_cents integer check (target_sale_price_cents is null or target_sale_price_cents >= 0),
  source text not null default 'admin_estimate'
    check (source in ('admin_estimate','supplier_quote','forwarder_quote','customs_estimate')),
  evidence_ref_private text,
  computed_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sourcing_lot_evidence (
  id uuid primary key default gen_random_uuid(),
  lot_id uuid not null references public.sourcing_lots(id) on delete cascade,
  kind text not null check (kind in ('certificate','test_report','inspection','invoice','photo','stock_proof')),
  status text not null default 'pending'
    check (status in ('missing','pending','verified','expired','rejected')),
  issuer_private text,
  reference_private text,
  expires_at timestamptz,
  verified_by uuid,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (lot_id, kind)
);

create table if not exists public.sourcing_seller_interests (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null,
  lot_id uuid not null references public.sourcing_lots(id) on delete cascade,
  quantity integer not null check (quantity > 0),
  status text not null default 'draft'
    check (status in ('draft','submitted','paused','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (seller_id, lot_id)
);

alter table public.sourcing_lots enable row level security;
alter table public.sourcing_lots force row level security;
alter table public.sourcing_lot_costs enable row level security;
alter table public.sourcing_lot_costs force row level security;
alter table public.sourcing_lot_evidence enable row level security;
alter table public.sourcing_lot_evidence force row level security;
alter table public.sourcing_seller_interests enable row level security;
alter table public.sourcing_seller_interests force row level security;

drop policy if exists sourcing_seller_interests_select_own
  on public.sourcing_seller_interests;
create policy sourcing_seller_interests_select_own
  on public.sourcing_seller_interests for select to authenticated
  using (seller_id = auth.uid());

revoke all on public.sourcing_lots, public.sourcing_lot_costs,
  public.sourcing_lot_evidence, public.sourcing_seller_interests
  from public, anon, authenticated;
grant select on public.sourcing_seller_interests to authenticated;
grant all on public.sourcing_lots, public.sourcing_lot_costs,
  public.sourcing_lot_evidence, public.sourcing_seller_interests
  to service_role;

-- Seller-facing approved summary: no supplier identity/contact, no evidence
-- reference/issuer, no private cost evidence. Approved lots only, in date,
-- with ready stock at or above MOQ.
create or replace view public.sourcing_lots_seller
with (security_barrier = true, security_invoker = false) as
select
  l.id,
  l.supplier_code,
  l.title,
  l.category,
  l.country_origin,
  l.warehouse_country,
  l.ready_stock_quantity,
  l.moq,
  l.unit_price_cents,
  l.currency,
  l.incoterm,
  l.lead_time_days,
  l.valid_until,
  c.freight_cents_per_unit,
  c.duty_cents_per_unit,
  c.insurance_cents_per_unit,
  c.handling_cents_per_unit,
  c.warehousing_cents_per_unit,
  c.platform_fee_cents_per_unit,
  c.payment_fee_cents_per_unit,
  c.target_sale_price_cents,
  c.source as cost_source,
  coalesce(e.evidence_verified_count, 0) as evidence_verified_count,
  coalesce(e.evidence_total_count, 0) as evidence_total_count,
  coalesce(e.certificate_status, 'missing') as certificate_status,
  e.certificate_expires_at
from public.sourcing_lots l
left join public.sourcing_lot_costs c on c.lot_id = l.id
left join lateral (
  select
    count(*) filter (where status = 'verified'
      and (expires_at is null or expires_at > now()))::integer
      as evidence_verified_count,
    count(*)::integer as evidence_total_count,
    max(status) filter (where kind = 'certificate') as certificate_status,
    max(expires_at) filter (where kind = 'certificate')
      as certificate_expires_at
  from public.sourcing_lot_evidence
  where lot_id = l.id
) e on true
where l.status = 'approved_paused'
  and l.ready_stock_quantity >= l.moq
  and (l.valid_until is null or l.valid_until > now());

revoke all on public.sourcing_lots_seller from public, anon, authenticated, service_role;
grant select on public.sourcing_lots_seller to authenticated;

-- Admin/server curation. Sellers cannot create lots, costs or evidence.
create or replace function public.upsert_sourcing_lot(p_record jsonb)
returns public.sourcing_lots
language plpgsql security definer set search_path = public as $$
declare v_row public.sourcing_lots;
begin
  if auth.role() <> 'service_role' and not public.reels_is_admin() then
    raise exception 'sourcing_admin_only';
  end if;
  insert into public.sourcing_lots (
    id, supplier_code, supplier_name_private, supplier_contact_private,
    title, category, country_origin, warehouse_country,
    ready_stock_quantity, moq, unit_price_cents, incoterm,
    lead_time_days, valid_until
  ) values (
    coalesce(nullif(p_record ->> 'id', '')::uuid, gen_random_uuid()),
    p_record ->> 'supplier_code',
    p_record ->> 'supplier_name_private',
    p_record ->> 'supplier_contact_private',
    p_record ->> 'title',
    p_record ->> 'category',
    p_record ->> 'country_origin',
    p_record ->> 'warehouse_country',
    (p_record ->> 'ready_stock_quantity')::integer,
    (p_record ->> 'moq')::integer,
    (p_record ->> 'unit_price_cents')::integer,
    nullif(p_record ->> 'incoterm', ''),
    nullif(p_record ->> 'lead_time_days', '')::integer,
    nullif(p_record ->> 'valid_until', '')::timestamptz
  )
  on conflict (id) do update set
    supplier_code = excluded.supplier_code,
    supplier_name_private = excluded.supplier_name_private,
    supplier_contact_private = excluded.supplier_contact_private,
    title = excluded.title,
    category = excluded.category,
    country_origin = excluded.country_origin,
    warehouse_country = excluded.warehouse_country,
    ready_stock_quantity = excluded.ready_stock_quantity,
    moq = excluded.moq,
    unit_price_cents = excluded.unit_price_cents,
    incoterm = excluded.incoterm,
    lead_time_days = excluded.lead_time_days,
    valid_until = excluded.valid_until,
    updated_at = now()
  returning * into v_row;
  return v_row;
end;
$$;
revoke execute on function public.upsert_sourcing_lot(jsonb)
  from public, anon, authenticated;
grant execute on function public.upsert_sourcing_lot(jsonb) to service_role;

create or replace function public.transition_sourcing_lot(
  p_lot_id uuid,
  p_action text,
  p_reason text default null
)
returns public.sourcing_lots
language plpgsql security definer set search_path = public as $$
declare v_row public.sourcing_lots;
begin
  if auth.role() <> 'service_role' and not public.reels_is_admin() then
    raise exception 'sourcing_admin_only';
  end if;
  select * into v_row from public.sourcing_lots where id = p_lot_id for update;
  if v_row.id is null then raise exception 'sourcing_lot_not_found'; end if;
  if p_action not in ('submit','approve_paused','pause','reject') then
    raise exception 'sourcing_action_invalid';
  end if;
  if p_action = 'approve_paused'
     and (v_row.ready_stock_quantity < v_row.moq
          or (v_row.valid_until is not null and v_row.valid_until <= now())) then
    raise exception 'sourcing_lot_not_ready';
  end if;
  update public.sourcing_lots
     set status = case p_action
           when 'submit' then 'pending_review'
           when 'approve_paused' then 'approved_paused'
           when 'pause' then 'paused'
           else 'rejected' end,
         reviewed_by = auth.uid(), reviewed_at = now(),
         review_reason = p_reason, updated_at = now()
   where id = p_lot_id returning * into v_row;
  return v_row;
end;
$$;
revoke execute on function public.transition_sourcing_lot(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.transition_sourcing_lot(uuid, text, text)
  to service_role;

-- Seller interest is an internal signal only: no contact details, no
-- reservation, no order and no payment are created.
create or replace function public.set_sourcing_seller_interest(
  p_lot_id uuid,
  p_quantity integer,
  p_submit boolean default false
)
returns public.sourcing_seller_interests
language plpgsql security definer set search_path = public as $$
declare
  v_lot public.sourcing_lots;
  v_row public.sourcing_seller_interests;
begin
  if auth.uid() is null then raise exception 'sourcing_auth_required'; end if;
  select * into v_lot from public.sourcing_lots where id = p_lot_id;
  if v_lot.id is null or v_lot.status <> 'approved_paused'
     or v_lot.ready_stock_quantity < v_lot.moq
     or (v_lot.valid_until is not null and v_lot.valid_until <= now()) then
    raise exception 'sourcing_lot_not_available';
  end if;
  if p_quantity is null or p_quantity < v_lot.moq
     or p_quantity > v_lot.ready_stock_quantity then
    raise exception 'sourcing_quantity_out_of_range';
  end if;
  insert into public.sourcing_seller_interests (seller_id, lot_id, quantity, status)
  values (auth.uid(), p_lot_id, p_quantity,
          case when p_submit then 'submitted' else 'draft' end)
  on conflict (seller_id, lot_id) do update set
    quantity = excluded.quantity,
    status = excluded.status,
    updated_at = now()
  returning * into v_row;
  return v_row;
end;
$$;
revoke execute on function public.set_sourcing_seller_interest(uuid, integer, boolean)
  from public, anon;
grant execute on function public.set_sourcing_seller_interest(uuid, integer, boolean)
  to authenticated;
