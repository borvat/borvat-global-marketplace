-- Corrective migration for staging copies where the currency regex quantifier
-- was corrupted during manual SQL transfer (invalid regular expression:
-- quantifier operand invalid). Idempotent; preserves all ledger rows.
do $$
declare
  v_constraint text;
begin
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
end
$$;

alter table public.seller_profitability_ledger
  add constraint seller_profitability_ledger_currency_check
  check (currency ~ '^[A-Z][A-Z][A-Z]$');
