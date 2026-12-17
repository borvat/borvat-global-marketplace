-- Corrective migration: staging applied the profitability ledger, but a
-- follow-up corrective referenced public.seller_profitability_settings,
-- which no PR #46 migration ever created (relation does not exist).
-- Idempotent and additive only; preserves every ledger row. Creates the
-- missing settings table and repairs the ledger currency check without
-- the regex quantifier that manual SQL transfer corrupted.

create table if not exists public.seller_profitability_settings (
  seller_id uuid primary key references auth.users(id) on delete cascade,
  commerce_seller_id text not null check (length(trim(commerce_seller_id)) > 0),
  currency text not null default 'EUR'
    constraint seller_profitability_settings_currency_check
    check (currency ~ '^[A-Z][A-Z][A-Z]$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (commerce_seller_id)
);

alter table public.seller_profitability_settings enable row level security;
alter table public.seller_profitability_settings force row level security;

drop policy if exists seller_profitability_settings_select_own
  on public.seller_profitability_settings;
create policy seller_profitability_settings_select_own
on public.seller_profitability_settings for select to authenticated
using (seller_id = auth.uid());

revoke insert, update, delete on public.seller_profitability_settings
  from anon, authenticated;
revoke select on public.seller_profitability_settings from anon;
grant select on public.seller_profitability_settings to authenticated;
grant all on public.seller_profitability_settings to service_role;

-- Repair the ledger currency check in place. Guarded so re-running, or
-- running where the ledger is absent, is a no-op instead of an error.
-- Existing rows are validated by the new check; nothing is rewritten.
do $$
declare
  v_constraint text;
begin
  if to_regclass('public.seller_profitability_ledger') is null then
    return;
  end if;
  for v_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.seller_profitability_ledger'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%currency%'
  loop
    execute format(
      'alter table public.seller_profitability_ledger drop constraint %I',
      v_constraint
    );
  end loop;
  alter table public.seller_profitability_ledger
    add constraint seller_profitability_ledger_currency_check
    check (currency ~ '^[A-Z][A-Z][A-Z]$');
end
$$;
