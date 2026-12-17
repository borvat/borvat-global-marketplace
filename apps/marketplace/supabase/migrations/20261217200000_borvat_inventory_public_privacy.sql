-- BORVAT inventory public privacy. Additive corrective migration; NOT applied by this PR.
-- Separate from profitability-settings correction.
-- Published-only, minimal buyer projection. Removing columns requires
-- drop/recreate; no CASCADE, so unknown dependents fail closed.

begin;

drop view public.offer_inventory_public;

create view public.offer_inventory_public
with (security_invoker = false, security_barrier = true) as
select
  commerce_seller_id,
  product_id,
  offer_id,
  sku_id,
  variant_name,
  pack_quantity,
  price_cents,
  greatest(0, on_hand_quantity - reserved_quantity) as available_quantity,
  (
    greatest(0, on_hand_quantity - reserved_quantity) > 0
    and greatest(0, on_hand_quantity - reserved_quantity) <= low_stock_threshold
  ) as is_low_stock,
  offer_state
from public.offer_inventory_snapshots
where offer_state = 'published';

revoke all on public.offer_inventory_public
  from public, anon, authenticated, service_role;
grant select on public.offer_inventory_public
  to anon, authenticated, service_role;

commit;
