-- Server-owned approved-offer registry for VIP reel generation.
-- Additive only; NOT applied by this PR. Page-supplied product copy and
-- claims are never generation input: the server reads this registry row.
-- Sellers may read only their own approved record and cannot write it.
-- Provisioning/updating is admin/service-role only.

create table if not exists public.reel_approved_offers (
  seller_id uuid not null references auth.users(id) on delete cascade,
  commerce_seller_id text not null check (length(trim(commerce_seller_id)) > 0),
  product_id text not null check (length(trim(product_id)) > 0),
  offer_id text not null check (length(trim(offer_id)) > 0),
  sku_id text not null check (length(trim(sku_id)) > 0),
  variant_name text not null check (length(trim(variant_name)) > 0),
  pack_quantity integer not null check (pack_quantity > 0),
  title text not null check (length(trim(title)) > 0),
  description text,
  image_url text,
  price_cents integer not null check (price_cents >= 0),
  stock_quantity integer not null check (stock_quantity >= 0),
  offer_state text not null check (offer_state in ('published','draft','review')),
  highlights text[] not null default '{}',
  approved_claims text[] not null default '{}',
  pre_purchase_answer text,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz not null default now(),
  approved_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (seller_id, offer_id),
  unique (commerce_seller_id, offer_id),
  check (approved_until is null or approved_until > approved_at)
);

create index if not exists reel_approved_offers_seller_idx
  on public.reel_approved_offers (seller_id, commerce_seller_id, offer_state);

alter table public.reel_approved_offers enable row level security;
alter table public.reel_approved_offers force row level security;

drop policy if exists reel_approved_offers_select_own on public.reel_approved_offers;
create policy reel_approved_offers_select_own
on public.reel_approved_offers for select to authenticated
using (seller_id = auth.uid());

revoke insert, update, delete on public.reel_approved_offers from anon, authenticated;
revoke select on public.reel_approved_offers from anon;
grant select on public.reel_approved_offers to authenticated;
grant all on public.reel_approved_offers to service_role;

create or replace function public.upsert_reel_approved_offer(p_record jsonb)
returns public.reel_approved_offers
language plpgsql security definer set search_path = public as $$
declare
  v_row public.reel_approved_offers;
begin
  if auth.role() <> 'service_role' and not public.reels_is_admin() then
    raise exception 'approved_offer_provisioning_forbidden';
  end if;
  if not exists (
    select 1 from public.seller_commerce_identities identity
    where identity.seller_id = (p_record ->> 'seller_id')::uuid
      and identity.commerce_seller_id = p_record ->> 'commerce_seller_id'
      and identity.active
  ) then
    raise exception 'approved_offer_identity_not_linked';
  end if;

  insert into public.reel_approved_offers (
    seller_id, commerce_seller_id, product_id, offer_id, sku_id,
    variant_name, pack_quantity, title, description, image_url,
    price_cents, stock_quantity, offer_state, highlights,
    approved_claims, pre_purchase_answer, approved_by, approved_at,
    approved_until, updated_at
  ) values (
    (p_record ->> 'seller_id')::uuid,
    p_record ->> 'commerce_seller_id',
    p_record ->> 'product_id',
    p_record ->> 'offer_id',
    p_record ->> 'sku_id',
    p_record ->> 'variant_name',
    (p_record ->> 'pack_quantity')::integer,
    p_record ->> 'title',
    p_record ->> 'description',
    p_record ->> 'image_url',
    (p_record ->> 'price_cents')::integer,
    (p_record ->> 'stock_quantity')::integer,
    p_record ->> 'offer_state',
    coalesce(array(select jsonb_array_elements_text(p_record -> 'highlights')), '{}'),
    coalesce(array(select jsonb_array_elements_text(p_record -> 'approved_claims')), '{}'),
    p_record ->> 'pre_purchase_answer',
    auth.uid(), now(),
    nullif(p_record ->> 'approved_until', '')::timestamptz,
    now()
  )
  on conflict (seller_id, offer_id) do update set
    commerce_seller_id = excluded.commerce_seller_id,
    product_id = excluded.product_id,
    sku_id = excluded.sku_id,
    variant_name = excluded.variant_name,
    pack_quantity = excluded.pack_quantity,
    title = excluded.title,
    description = excluded.description,
    image_url = excluded.image_url,
    price_cents = excluded.price_cents,
    stock_quantity = excluded.stock_quantity,
    offer_state = excluded.offer_state,
    highlights = excluded.highlights,
    approved_claims = excluded.approved_claims,
    pre_purchase_answer = excluded.pre_purchase_answer,
    approved_by = excluded.approved_by,
    approved_at = excluded.approved_at,
    approved_until = excluded.approved_until,
    updated_at = now()
  returning * into v_row;
  return v_row;
end;
$$;
revoke execute on function public.upsert_reel_approved_offer(jsonb) from public, anon;
grant execute on function public.upsert_reel_approved_offer(jsonb)
  to authenticated, service_role;
