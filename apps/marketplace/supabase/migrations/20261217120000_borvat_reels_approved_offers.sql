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

-- Restrict the legacy enqueue entry point to approved content only.
-- Authenticated sellers may still call it (the server function does), but
-- p_drafts is ignored entirely for compatibility: the three drafts stored
-- in product_reels and reel_media_jobs are built here, server-side, from
-- the server-owned reel_approved_offers record. Missing, extra, or
-- different seller-supplied draft fields can never leak into a media job.
create or replace function public.enqueue_vip_reel_generation(
  p_commerce_seller_id text,
  p_product_id text,
  p_offer_id text,
  p_sku_id text,
  p_variant_name text,
  p_pack_quantity integer,
  p_price_cents_snapshot integer,
  p_drafts jsonb,
  p_idempotency_key text
)
returns public.reel_generation_batches
language plpgsql security definer set search_path = public as $$
declare
  v_seller uuid := auth.uid();
  v_record public.reel_approved_offers;
  v_batch public.reel_generation_batches;
  v_draft jsonb;
  v_drafts jsonb;
  v_reel public.product_reels;
  v_reserved integer;
  v_highlights text[];
  v_claims text[];
  v_first_highlight text;
  v_question_answer text;
begin
  if v_seller is null then raise exception 'reel_generation_auth_required'; end if;
  if not exists (
    select 1 from public.seller_commerce_identities identity
    where identity.seller_id = v_seller
      and identity.commerce_seller_id = p_commerce_seller_id
      and identity.active
  ) then
    raise exception 'reel_commerce_identity_not_provisioned';
  end if;

  select * into v_record
  from public.reel_approved_offers
  where seller_id = v_seller
    and commerce_seller_id = p_commerce_seller_id
    and offer_id = p_offer_id;
  if v_record.seller_id is null then
    raise exception 'approved_offer_record_missing';
  end if;
  if v_record.offer_state <> 'published'
     or v_record.stock_quantity <= 0
     or v_record.image_url is null
     or (v_record.approved_until is not null and v_record.approved_until <= now()) then
    raise exception 'approved_offer_not_sellable';
  end if;
  if p_product_id <> v_record.product_id
     or p_sku_id <> v_record.sku_id
     or p_variant_name <> v_record.variant_name
     or p_pack_quantity <> v_record.pack_quantity
     or p_price_cents_snapshot <> v_record.price_cents then
    raise exception 'approved_offer_mismatch';
  end if;

  select coalesce(array_agg(h order by ord), '{}') into v_highlights
  from (
    select h, ord from unnest(v_record.highlights) with ordinality as u(h, ord)
    where h is not null and h <> '' order by ord limit 3
  ) s;
  select coalesce(array_agg(c order by ord), '{}') into v_claims
  from unnest(v_record.approved_claims) with ordinality as u(c, ord)
  where c is not null and c <> '';
  v_first_highlight := coalesce(v_highlights[1], v_record.description, v_record.title);
  v_question_answer := coalesce(
    v_record.pre_purchase_answer,
    'راجع المقاس والمواصفات والسعر والتوصيل بصفحة المنتج قبل الطلب.'
  );

  -- Canonical drafts: every stored field comes from v_record (and the
  -- seller identity already authenticated above), never from p_drafts.
  v_drafts := jsonb_build_array(
    jsonb_build_object(
      'sellerId', v_seller::text,
      'commerceSellerId', v_record.commerce_seller_id,
      'productId', v_record.product_id,
      'offerId', v_record.offer_id,
      'skuId', v_record.sku_id,
      'variantName', v_record.variant_name,
      'packQuantity', v_record.pack_quantity,
      'source', 'vip_generated',
      'variant', 'introduction',
      'status', 'queued_generation',
      'title', v_record.title,
      'caption', v_record.title || '. ' || v_first_highlight || '. شوف المنتج على بورفات.',
      'script', v_record.title || '. ' || v_first_highlight || '. شوف المنتج على بورفات.',
      'posterUrl', v_record.image_url,
      'priceCentsSnapshot', v_record.price_cents,
      'rightsConsent', true,
      'generationInput', jsonb_build_object(
        'approvedTitle', v_record.title,
        'approvedHighlights', to_jsonb(v_highlights),
        'approvedClaims', to_jsonb(v_claims),
        'closing', 'شوف المنتج على بورفات'
      )
    ),
    jsonb_build_object(
      'sellerId', v_seller::text,
      'commerceSellerId', v_record.commerce_seller_id,
      'productId', v_record.product_id,
      'offerId', v_record.offer_id,
      'skuId', v_record.sku_id,
      'variantName', v_record.variant_name,
      'packQuantity', v_record.pack_quantity,
      'source', 'vip_generated',
      'variant', 'real_use',
      'status', 'queued_generation',
      'title', v_record.title || ' — الاستخدام',
      'caption', 'شوف ' || v_record.title || ' بالاستخدام الحقيقي، من البداية للنتيجة. شوف المنتج على بورفات.',
      'script', 'شوف ' || v_record.title || ' بالاستخدام الحقيقي، من البداية للنتيجة. شوف المنتج على بورفات.',
      'posterUrl', v_record.image_url,
      'priceCentsSnapshot', v_record.price_cents,
      'rightsConsent', true,
      'generationInput', jsonb_build_object(
        'approvedTitle', v_record.title,
        'approvedHighlights', to_jsonb(v_highlights),
        'approvedClaims', to_jsonb(v_claims),
        'closing', 'شوف المنتج على بورفات'
      )
    ),
    jsonb_build_object(
      'sellerId', v_seller::text,
      'commerceSellerId', v_record.commerce_seller_id,
      'productId', v_record.product_id,
      'offerId', v_record.offer_id,
      'skuId', v_record.sku_id,
      'variantName', v_record.variant_name,
      'packQuantity', v_record.pack_quantity,
      'source', 'vip_generated',
      'variant', 'pre_purchase_question',
      'status', 'queued_generation',
      'title', v_record.title || ' — قبل ما تشتري',
      'caption', 'قبل ما تشتري: ' || v_question_answer || ' شوف المنتج على بورفات.',
      'script', 'قبل ما تشتري: ' || v_question_answer || ' شوف المنتج على بورفات.',
      'posterUrl', v_record.image_url,
      'priceCentsSnapshot', v_record.price_cents,
      'rightsConsent', true,
      'generationInput', jsonb_build_object(
        'approvedTitle', v_record.title,
        'approvedHighlights', to_jsonb(v_highlights),
        'approvedClaims', to_jsonb(v_claims),
        'closing', 'شوف المنتج على بورفات'
      )
    )
  );

  select * into v_batch
  from public.reel_generation_batches
  where seller_id = v_seller and idempotency_key = p_idempotency_key;
  if v_batch.id is not null then return v_batch; end if;

  update public.seller_reel_entitlements
     set generations_used_this_month = generations_used_this_month + 3,
         updated_at = now()
   where seller_id = v_seller
     and tier = 'vip'
     and active
     and generations_used_this_month + 3 <= monthly_generation_limit
  returning 1 into v_reserved;
  if v_reserved is null then raise exception 'reel_vip_entitlement_required'; end if;

  insert into public.reel_generation_batches (
    seller_id, commerce_seller_id, product_id, offer_id, sku_id, idempotency_key
  ) values (
    v_seller, v_record.commerce_seller_id, v_record.product_id,
    v_record.offer_id, v_record.sku_id, p_idempotency_key
  )
  returning * into v_batch;

  perform set_config('app.reels_server_write', 'on', true);
  for v_draft in select value from jsonb_array_elements(v_drafts) loop
    insert into public.product_reels (
      seller_id, commerce_seller_id, product_id, offer_id, sku_id, variant_name,
      pack_quantity, source, variant, status, title, caption, poster_url,
      price_cents_snapshot, rights_consent, media_state, generation_batch_id
    ) values (
      v_seller, v_record.commerce_seller_id, v_record.product_id,
      v_record.offer_id, v_record.sku_id, v_record.variant_name,
      v_record.pack_quantity, 'vip_generated', v_draft ->> 'variant',
      'queued_generation', v_draft ->> 'title', v_draft ->> 'caption',
      v_draft ->> 'posterUrl', v_record.price_cents, true,
      'awaiting_upload', v_batch.id
    )
    returning * into v_reel;

    insert into public.reel_media_jobs (
      reel_id, generation_batch_id, seller_id, job_type, variant,
      idempotency_key, input
    ) values (
      v_reel.id, v_batch.id, v_seller, 'vip_render', v_draft ->> 'variant',
      v_reel.id::text || ':vip_render:' || (v_draft ->> 'variant') || ':' || v_batch.id::text,
      jsonb_build_object(
        'batchId', v_batch.id,
        'draft', v_draft,
        'outputBucket', 'borvat-reels-private',
        'outputPath', v_seller::text || '/processed/' || v_reel.id::text || '/' ||
          (v_draft ->> 'variant') || '/reel.mp4',
        'posterPath', v_seller::text || '/processed/' || v_reel.id::text || '/' ||
          (v_draft ->> 'variant') || '/poster.jpg',
        'captionsPath', v_seller::text || '/processed/' || v_reel.id::text || '/' ||
          (v_draft ->> 'variant') || '/captions.vtt',
        'captions', jsonb_build_object('enabled', false, 'reason', 'adapter_credentials_required'),
        'voice', jsonb_build_object('enabled', false, 'reason', 'adapter_credentials_required'),
        'music', jsonb_build_object('enabled', false, 'reason', 'licensed_music_adapter_required')
      )
    )
    on conflict (idempotency_key) do nothing;
  end loop;
  return v_batch;
end;
$$;
revoke execute on function public.enqueue_vip_reel_generation(text,text,text,text,text,integer,integer,jsonb,text)
  from public, anon;
grant execute on function public.enqueue_vip_reel_generation(text,text,text,text,text,integer,integer,jsonb,text)
  to authenticated, service_role;
