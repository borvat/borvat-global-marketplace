# BORVAT seller profitability dashboard MVP

Draft only. The migration in this PR is **not applied**.

The dashboard (Seller Manager → Finances → Profitability) reads only the
server-owned `seller_profitability_ledger`. Each entry is one proven input:
revenue, COGS, commission, shipping, returns/refunds, ad spend or VAT, with
product, optional offer/reel, currency, source, external reference and an
order id and an explicit VAT treatment (`included_in_revenue`, `excluded_from_revenue`,
`reverse_charge`, `exempt` or `unknown`).

- Net profit and margin are shown per product or per reel and per month
  period only when every required cost category is matched, order by
  order, to every revenue order in the group. One entry per category is
  not enough: shipping proven for 1 of 10 orders leaves the group
  **غير مثبت**. Margin is net profit divided by net-of-VAT revenue.
- A missing cost category is **غير مثبت** (unproven): it is never treated
  as zero, and it blocks net profit/margin. Only an explicit
  `confirmed_zero` entry (for example, confirmed no returns in the period)
  counts as a proven zero.
- VAT is subtracted only when revenue was recorded VAT-inclusive. With
  VAT-exclusive, reverse-charge or exempt treatment the VAT entry must be
  an explicit zero, so VAT is never double-counted or inferred.
- Sellers read only their own ledger rows (RLS `seller_id = auth.uid()`
  plus an explicit verified-user filter). Direct table writes are revoked.
  A seller may record only COGS for their own linked commerce identity via
  `record_seller_profitability_entry`; revenue, commission, shipping,
  returns, ad spend and VAT are server/admin-owned. Reel attribution is
  rejected unless the reel belongs to the seller. Entries are idempotent
  on `(seller_id, source, external_ref, entry_type)`.

Before launch: apply the migration on staging only with separate approval,
regenerate Supabase types, seed two fake sellers, and prove seller
isolation, COGS-only seller writes and missing-cost behaviour there.
