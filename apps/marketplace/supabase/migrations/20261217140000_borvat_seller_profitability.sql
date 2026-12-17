-- BORVAT seller profitability MVP. Additive only; NOT applied by this PR.
-- Server-owned ledger: revenue, COGS (seller-provided only for own rows),
-- commission, shipping, returns/refunds, ad spend and VAT. A missing cost
-- category is غير مثبت (unproven) and is never treated as zero; only an
-- explicit confirmed_zero entry counts as zero. VAT treatment is explicit
-- on every entry and is never inferred. Every entry is bound to an order:
-- a cost category proves a period/group only when it is matched to every
-- revenue order in that group, not when one entry exists for one order.

create table if not exists public.seller_profitability_ledger (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references auth.users(id) on delete cascade,
  commerce_seller_id text not null check (length(trim(commerce_seller_id)) > 0),
  product_id text not null check (length(trim(product_id)) > 0),
  offer_id text,
  reel_id uuid references public.product_reels(id) on delete set null,
  order_id text not null check (length(trim(order_id)) > 0),
  entry_type text not null check (entry_type in (
    'revenue','cogs','commission','shipping','returns_refunds','ad_spend','vat'
  )),
  amount_cents bigint not null check (amount_cents >= 0),
  currency text not null default 'EUR' constraint seller_profitability_ledger_currency_check check (currency ~ '^[A-Z][A-Z][A-Z]$'),
  vat_treatment text not null check (vat_treatment in (
    'included_in_revenue','excluded_from_revenue','reverse_charge','exempt','unknown'
  )),
  confirmed_zero boolean not null default false,
  source text not null check (length(trim(source)) > 0),
  external_ref text not null check (length(trim(external_ref)) > 0),
  occurred_at timestamptz not null,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (not confirmed_zero or amount_cents = 0),
  check (
    vat_treatment = 'included_in_revenue'
    or entry_type <> 'vat'
    or amount_cents = 0
  ),
  unique (seller_id, source, external_ref, entry_type)
);

create index if not exists seller_profitability_ledger_seller_period_idx
  on public.seller_profitability_ledger (seller_id, occurred_at desc);
create index if not exists seller_profitability_ledger_product_idx
  on public.seller_profitability_ledger (seller_id, product_id, occurred_at desc);
create index if not exists seller_profitability_ledger_order_idx
  on public.seller_profitability_ledger (seller_id, order_id, entry_type);
create index if not exists seller_profitability_ledger_reel_idx
  on public.seller_profitability_ledger (seller_id, reel_id, occurred_at desc)
  where reel_id is not null;

alter table public.seller_profitability_ledger enable row level security;
alter table public.seller_profitability_ledger force row level security;

drop policy if exists seller_profitability_ledger_select_own
  on public.seller_profitability_ledger;
create policy seller_profitability_ledger_select_own
on public.seller_profitability_ledger for select to authenticated
using (seller_id = auth.uid());

revoke insert, update, delete on public.seller_profitability_ledger
  from anon, authenticated;
revoke select on public.seller_profitability_ledger from anon;
grant select on public.seller_profitability_ledger to authenticated;
grant all on public.seller_profitability_ledger to service_role;

-- Record one ledger entry. Service role / admin may record any category.
-- A seller may record only COGS for their own linked commerce identity;
-- revenue, commission, shipping, returns, ad spend and VAT stay
-- server-owned so a seller cannot rewrite their own profitability.
create or replace function public.record_seller_profitability_entry(p_record jsonb)
returns public.seller_profitability_ledger
language plpgsql security definer set search_path = public as $$
declare
  v_row public.seller_profitability_ledger;
  v_seller uuid := (p_record ->> 'seller_id')::uuid;
  v_type text := p_record ->> 'entry_type';
begin
  if auth.role() <> 'service_role' and not public.reels_is_admin() then
    if auth.uid() is distinct from v_seller or v_type <> 'cogs' then
      raise exception 'profitability_entry_forbidden';
    end if;
  end if;
  if not exists (
    select 1 from public.seller_commerce_identities identity
    where identity.seller_id = v_seller
      and identity.commerce_seller_id = p_record ->> 'commerce_seller_id'
      and identity.active
  ) then
    raise exception 'profitability_identity_not_linked';
  end if;
  if (p_record ->> 'reel_id') is not null and not exists (
    select 1 from public.product_reels reel
    where reel.id = (p_record ->> 'reel_id')::uuid
      and reel.seller_id = v_seller
  ) then
    raise exception 'profitability_reel_not_owned';
  end if;

  insert into public.seller_profitability_ledger (
    seller_id, commerce_seller_id, product_id, offer_id, reel_id, order_id,
    entry_type, amount_cents, currency, vat_treatment, confirmed_zero,
    source, external_ref, occurred_at, recorded_by
  ) values (
    v_seller,
    p_record ->> 'commerce_seller_id',
    p_record ->> 'product_id',
    nullif(p_record ->> 'offer_id', ''),
    nullif(p_record ->> 'reel_id', '')::uuid,
    p_record ->> 'order_id',
    v_type,
    (p_record ->> 'amount_cents')::bigint,
    coalesce(nullif(p_record ->> 'currency', ''), 'EUR'),
    p_record ->> 'vat_treatment',
    coalesce((p_record ->> 'confirmed_zero')::boolean, false),
    p_record ->> 'source',
    p_record ->> 'external_ref',
    (p_record ->> 'occurred_at')::timestamptz,
    auth.uid()
  )
  on conflict (seller_id, source, external_ref, entry_type) do nothing
  returning * into v_row;

  if v_row.id is null then
    select * into v_row from public.seller_profitability_ledger
    where seller_id = v_seller
      and source = p_record ->> 'source'
      and external_ref = p_record ->> 'external_ref'
      and entry_type = v_type;
  end if;
  return v_row;
end;
$$;
revoke execute on function public.record_seller_profitability_entry(jsonb)
  from public, anon;
grant execute on function public.record_seller_profitability_entry(jsonb)
  to authenticated, service_role;
