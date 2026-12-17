-- BORVAT Reels secure media pipeline. Additive; no external publishing.
-- Seller media enters a private quarantine bucket. Publication remains a
-- server/admin decision after processing and final moderation.

alter table public.product_reels
  add column if not exists media_bucket text,
  add column if not exists media_object_path text,
  add column if not exists media_checksum_sha256 text,
  add column if not exists media_content_type text,
  add column if not exists media_size_bytes bigint check (media_size_bytes is null or media_size_bytes > 0),
  add column if not exists media_state text not null default 'awaiting_upload'
    check (media_state in ('awaiting_upload','quarantined','processing','ready_for_review','rejected')),
  add column if not exists upload_intent_id uuid,
  add column if not exists generation_batch_id uuid,
  add column if not exists poster_object_path text,
  add column if not exists captions_object_path text;

alter table public.product_reels drop constraint if exists product_reels_status_check;
alter table public.product_reels add constraint product_reels_status_check
  check (status in ('draft','queued_generation','quarantined','rendering','pending_review','published','paused','rejected'));

create table if not exists public.reel_upload_intents (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references auth.users(id) on delete cascade,
  commerce_seller_id text not null,
  product_id text not null,
  offer_id text not null,
  sku_id text not null,
  variant_name text not null,
  pack_quantity integer not null check (pack_quantity >= 1),
  price_cents_snapshot integer not null check (price_cents_snapshot >= 0),
  title text not null check (length(trim(title)) > 0),
  caption text not null check (length(trim(caption)) > 0),
  rights_consent boolean not null check (rights_consent),
  file_name text not null,
  content_type text not null check (content_type in ('video/mp4','video/quicktime','video/webm')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 104857600),
  checksum_sha256 text not null check (checksum_sha256 ~ '^[a-fA-F0-9]{64}$'),
  duration_seconds numeric not null check (duration_seconds >= 5 and duration_seconds <= 60),
  width integer not null check (width >= 360 and width <= 2160),
  height integer not null check (height >= 640 and height <= 3840 and height > width),
  bucket text not null default 'borvat-reels-private' check (bucket = 'borvat-reels-private'),
  object_path text not null unique,
  signed_token_hash text,
  status text not null default 'issued'
    check (status in ('issued','quarantined','processing','pending_review','rejected','expired')),
  reel_id uuid references public.product_reels(id) on delete set null,
  idempotency_key text not null,
  expires_at timestamptz not null default (now() + interval '15 minutes'),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (seller_id, idempotency_key)
);

create table if not exists public.reel_generation_batches (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references auth.users(id) on delete cascade,
  commerce_seller_id text not null,
  product_id text not null,
  offer_id text not null,
  sku_id text not null,
  idempotency_key text not null,
  status text not null default 'queued_generation'
    check (status in ('queued_generation','rendering','pending_review','rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (seller_id, idempotency_key)
);

create table if not exists public.reel_media_jobs (
  id uuid primary key default gen_random_uuid(),
  reel_id uuid references public.product_reels(id) on delete cascade,
  upload_intent_id uuid references public.reel_upload_intents(id) on delete cascade,
  generation_batch_id uuid references public.reel_generation_batches(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  job_type text not null check (job_type in ('transcode','poster','final_moderation','vip_render')),
  variant text check (variant is null or variant in ('introduction','real_use','pre_purchase_question')),
  status text not null default 'queued'
    check (status in ('queued','running','retry','succeeded','failed','dead')),
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 5 check (max_attempts >= 1),
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  locked_by text,
  idempotency_key text not null unique,
  input jsonb not null default '{}'::jsonb,
  output jsonb,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (reel_id is not null or upload_intent_id is not null)
);

create index if not exists reel_upload_intents_seller_created_idx
  on public.reel_upload_intents (seller_id, created_at desc);
create index if not exists reel_media_jobs_claim_idx
  on public.reel_media_jobs (status, available_at, created_at);
create index if not exists reel_media_jobs_seller_created_idx
  on public.reel_media_jobs (seller_id, created_at desc);
create index if not exists reel_generation_batches_seller_created_idx
  on public.reel_generation_batches (seller_id, created_at desc);

drop trigger if exists reel_upload_intents_set_updated_at on public.reel_upload_intents;
create trigger reel_upload_intents_set_updated_at
before update on public.reel_upload_intents
for each row execute function public.reels_set_updated_at();
drop trigger if exists reel_media_jobs_set_updated_at on public.reel_media_jobs;
create trigger reel_media_jobs_set_updated_at
before update on public.reel_media_jobs
for each row execute function public.reels_set_updated_at();
drop trigger if exists reel_generation_batches_set_updated_at on public.reel_generation_batches;
create trigger reel_generation_batches_set_updated_at
before update on public.reel_generation_batches
for each row execute function public.reels_set_updated_at();

alter table public.reel_upload_intents enable row level security;
alter table public.reel_upload_intents force row level security;
alter table public.reel_media_jobs enable row level security;
alter table public.reel_media_jobs force row level security;
alter table public.reel_generation_batches enable row level security;
alter table public.reel_generation_batches force row level security;

drop policy if exists reel_upload_intents_seller_select_own on public.reel_upload_intents;
create policy reel_upload_intents_seller_select_own
on public.reel_upload_intents for select to authenticated
using (seller_id = auth.uid());
drop policy if exists reel_media_jobs_seller_select_own on public.reel_media_jobs;
create policy reel_media_jobs_seller_select_own
on public.reel_media_jobs for select to authenticated
using (seller_id = auth.uid());
drop policy if exists reel_generation_batches_seller_select_own on public.reel_generation_batches;
create policy reel_generation_batches_seller_select_own
on public.reel_generation_batches for select to authenticated
using (seller_id = auth.uid());

revoke insert, update, delete on public.reel_upload_intents from anon, authenticated;
revoke insert, update, delete on public.reel_media_jobs from anon, authenticated;
revoke insert, update, delete on public.reel_generation_batches from anon, authenticated;
revoke select on public.reel_upload_intents, public.reel_media_jobs,
  public.reel_generation_batches from anon;
grant select on public.reel_upload_intents, public.reel_media_jobs,
  public.reel_generation_batches to authenticated;
grant all on public.reel_upload_intents, public.reel_media_jobs,
  public.reel_generation_batches to service_role;

-- Private bucket when Supabase Storage exists. Plain PostgreSQL staging does
-- not have storage schema, so this is guarded and does not claim Supabase
-- readiness. Signed upload URLs are issued only by the server function.
do $$
declare
  v_storage_objects_rls boolean;
begin
  if exists (select 1 from information_schema.tables
             where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'borvat-reels-private', 'borvat-reels-private', false, 104857600,
      array['video/mp4','video/quicktime','video/webm','image/jpeg','text/vtt']
    )
    on conflict (id) do update
      set public = false,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;
  end if;
  if exists (select 1 from information_schema.tables
             where table_schema = 'storage' and table_name = 'objects') then
    -- Supabase owns storage.objects (supabase_storage_admin) and normally
    -- enables RLS before migrations run. An unconditional ALTER TABLE fails
    -- with 42501 for non-owner migration roles even when RLS is already on.
    -- Skip that no-op, but fail closed if RLS is off and this role cannot
    -- enable it: creating policies while RLS is disabled would not protect
    -- private objects.
    select c.relrowsecurity
      into v_storage_objects_rls
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'storage'
       and c.relname = 'objects';

    if not coalesce(v_storage_objects_rls, false) then
      begin
        execute 'alter table storage.objects enable row level security';
      exception
        when insufficient_privilege then
          raise exception
            'storage.objects row level security must be enabled by its owner before applying Reels storage policies'
            using errcode = '42501';
      end;
    end if;

    execute 'drop policy if exists borvat_reels_private_seller_read_own on storage.objects';
    execute $policy$
      create policy borvat_reels_private_seller_read_own
      on storage.objects for select to authenticated
      using (
        bucket_id = 'borvat-reels-private'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
    $policy$;
    execute 'drop policy if exists borvat_reels_private_seller_upload_intent on storage.objects';
    execute $policy$
      create policy borvat_reels_private_seller_upload_intent
      on storage.objects for insert to authenticated
      with check (
        bucket_id = 'borvat-reels-private'
        and (storage.foldername(name))[1] = auth.uid()::text
        and exists (
          select 1 from public.reel_upload_intents intent
          where intent.seller_id = auth.uid()
            and intent.bucket = storage.objects.bucket_id
            and intent.object_path = storage.objects.name
            and intent.status = 'issued'
            and intent.expires_at > now()
        )
      )
    $policy$;
  end if;
end;
$$;

create or replace function public.create_reel_upload_intent(
  p_commerce_seller_id text,
  p_product_id text,
  p_offer_id text,
  p_sku_id text,
  p_variant_name text,
  p_pack_quantity integer,
  p_price_cents_snapshot integer,
  p_title text,
  p_caption text,
  p_rights_consent boolean,
  p_file_name text,
  p_content_type text,
  p_size_bytes bigint,
  p_checksum_sha256 text,
  p_duration_seconds numeric,
  p_width integer,
  p_height integer,
  p_idempotency_key text
)
returns public.reel_upload_intents
language plpgsql security definer set search_path = public as $$
declare
  v_seller uuid := auth.uid();
  v_intent public.reel_upload_intents;
  v_ext text;
begin
  if v_seller is null then raise exception 'reel_upload_auth_required'; end if;
  if not p_rights_consent then raise exception 'rights_consent_missing'; end if;
  if p_caption ~* '(whatsapp|telegram|signal|instagram\.com|facebook\.com|tiktok\.com|https?://|www\.)'
     or p_title ~* '(whatsapp|telegram|signal|instagram\.com|facebook\.com|tiktok\.com|https?://|www\.)' then
    raise exception 'external_contact_forbidden';
  end if;
  if not exists (
    select 1 from public.seller_commerce_identities identity
    where identity.seller_id = v_seller
      and identity.commerce_seller_id = p_commerce_seller_id
      and identity.active
  ) then
    raise exception 'reel_commerce_identity_not_provisioned';
  end if;

  select * into v_intent
  from public.reel_upload_intents
  where seller_id = v_seller and idempotency_key = p_idempotency_key;
  if v_intent.id is not null then
    if v_intent.offer_id <> p_offer_id
       or v_intent.checksum_sha256 <> lower(p_checksum_sha256)
       or v_intent.size_bytes <> p_size_bytes then
      raise exception 'reel_upload_idempotency_conflict';
    end if;
    return v_intent;
  end if;

  v_ext := case p_content_type
    when 'video/quicktime' then 'mov'
    when 'video/webm' then 'webm'
    else 'mp4'
  end;
  insert into public.reel_upload_intents (
    seller_id, commerce_seller_id, product_id, offer_id, sku_id, variant_name,
    pack_quantity, price_cents_snapshot, title, caption, rights_consent,
    file_name, content_type, size_bytes, checksum_sha256, duration_seconds,
    width, height, object_path, idempotency_key
  ) values (
    v_seller, p_commerce_seller_id, p_product_id, p_offer_id, p_sku_id,
    p_variant_name, p_pack_quantity, p_price_cents_snapshot, p_title, p_caption,
    p_rights_consent, p_file_name, p_content_type, p_size_bytes,
    lower(p_checksum_sha256), p_duration_seconds, p_width, p_height,
    v_seller::text || '/quarantine/' || gen_random_uuid()::text || '/source.' || v_ext,
    p_idempotency_key
  )
  returning * into v_intent;

  -- Make the path contain the intent id for traceability while remaining
  -- inside the seller prefix enforced by storage RLS.
  update public.reel_upload_intents
     set object_path = v_seller::text || '/quarantine/' || v_intent.id::text || '/source.' || v_ext
   where id = v_intent.id
   returning * into v_intent;
  return v_intent;
end;
$$;
revoke execute on function public.create_reel_upload_intent(text,text,text,text,text,integer,integer,text,text,boolean,text,text,bigint,text,numeric,integer,integer,text)
  from public, anon;
grant execute on function public.create_reel_upload_intent(text,text,text,text,text,integer,integer,text,text,boolean,text,text,bigint,text,numeric,integer,integer,text)
  to authenticated, service_role;

create or replace function public.complete_reel_upload_intent(
  p_intent_id uuid,
  p_checksum_sha256 text,
  p_size_bytes bigint
)
returns public.product_reels
language plpgsql security definer set search_path = public as $$
declare
  v_intent public.reel_upload_intents;
  v_reel public.product_reels;
  v_job_type text;
begin
  select * into v_intent
  from public.reel_upload_intents
  where id = p_intent_id
  for update;
  if v_intent.id is null then raise exception 'reel_upload_intent_not_found'; end if;
  if auth.role() <> 'service_role' and v_intent.seller_id <> auth.uid() then
    raise exception 'reel_upload_intent_forbidden';
  end if;
  if v_intent.reel_id is not null then
    select * into v_reel from public.product_reels where id = v_intent.reel_id;
    return v_reel;
  end if;
  if v_intent.status <> 'issued' or v_intent.expires_at <= now() then
    raise exception 'reel_upload_intent_expired';
  end if;
  if lower(p_checksum_sha256) <> v_intent.checksum_sha256
     or p_size_bytes <> v_intent.size_bytes then
    raise exception 'reel_upload_checksum_or_size_mismatch';
  end if;

  perform set_config('app.reels_server_write', 'on', true);
  insert into public.product_reels (
    seller_id, commerce_seller_id, product_id, offer_id, sku_id, variant_name,
    pack_quantity, source, status, title, caption, media_url, duration_seconds,
    width, height, price_cents_snapshot, rights_consent, media_bucket,
    media_object_path, media_checksum_sha256, media_content_type,
    media_size_bytes, media_state, upload_intent_id
  ) values (
    v_intent.seller_id, v_intent.commerce_seller_id, v_intent.product_id,
    v_intent.offer_id, v_intent.sku_id, v_intent.variant_name,
    v_intent.pack_quantity, 'seller_upload', 'quarantined', v_intent.title,
    v_intent.caption, null, v_intent.duration_seconds, v_intent.width,
    v_intent.height, v_intent.price_cents_snapshot, true, v_intent.bucket,
    v_intent.object_path, v_intent.checksum_sha256, v_intent.content_type,
    v_intent.size_bytes, 'quarantined', v_intent.id
  )
  returning * into v_reel;

  update public.reel_upload_intents
     set status = 'quarantined', reel_id = v_reel.id, completed_at = now()
   where id = v_intent.id;

  foreach v_job_type in array array['transcode','poster','final_moderation'] loop
    insert into public.reel_media_jobs (
      reel_id, upload_intent_id, seller_id, job_type, idempotency_key, input
    ) values (
      v_reel.id, v_intent.id, v_intent.seller_id, v_job_type,
      v_reel.id::text || ':' || v_job_type || ':seller:' || v_intent.checksum_sha256,
      jsonb_build_object(
        'sourceBucket', v_intent.bucket,
        'sourcePath', v_intent.object_path,
        'outputPath', v_intent.seller_id::text || '/processed/' || v_reel.id::text ||
          case when v_job_type = 'poster' then '/poster.jpg' else '/reel.mp4' end
      )
    )
    on conflict (idempotency_key) do nothing;
  end loop;
  return v_reel;
end;
$$;
revoke execute on function public.complete_reel_upload_intent(uuid,text,bigint)
  from public, anon;
grant execute on function public.complete_reel_upload_intent(uuid,text,bigint)
  to authenticated, service_role;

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
  v_batch public.reel_generation_batches;
  v_draft jsonb;
  v_reel public.product_reels;
  v_reserved integer;
begin
  if v_seller is null then raise exception 'reel_generation_auth_required'; end if;
  if jsonb_typeof(p_drafts) <> 'array' or jsonb_array_length(p_drafts) <> 3 then
    raise exception 'vip_generation_requires_three_variants';
  end if;
  if not exists (
    select 1 from public.seller_commerce_identities identity
    where identity.seller_id = v_seller
      and identity.commerce_seller_id = p_commerce_seller_id
      and identity.active
  ) then
    raise exception 'reel_commerce_identity_not_provisioned';
  end if;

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
    v_seller, p_commerce_seller_id, p_product_id, p_offer_id, p_sku_id,
    p_idempotency_key
  )
  returning * into v_batch;

  perform set_config('app.reels_server_write', 'on', true);
  for v_draft in select value from jsonb_array_elements(p_drafts) loop
    if (v_draft ->> 'variant') not in ('introduction','real_use','pre_purchase_question') then
      raise exception 'vip_generation_variants_invalid';
    end if;
    insert into public.product_reels (
      seller_id, commerce_seller_id, product_id, offer_id, sku_id, variant_name,
      pack_quantity, source, variant, status, title, caption, poster_url,
      price_cents_snapshot, rights_consent, media_state, generation_batch_id
    ) values (
      v_seller, p_commerce_seller_id, p_product_id, p_offer_id, p_sku_id,
      p_variant_name, p_pack_quantity, 'vip_generated', v_draft ->> 'variant',
      'queued_generation', v_draft ->> 'title', v_draft ->> 'caption',
      v_draft ->> 'posterUrl', p_price_cents_snapshot, true,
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

create or replace function public.claim_reel_media_job(p_worker_id text)
returns public.reel_media_jobs
language plpgsql security definer set search_path = public as $$
declare
  v_job public.reel_media_jobs;
begin
  if auth.role() <> 'service_role' and not public.reels_is_admin() then
    raise exception 'reel_media_worker_forbidden';
  end if;
  select * into v_job
  from public.reel_media_jobs
  where attempts < max_attempts
    and (
      (status in ('queued','retry') and available_at <= now())
      or (status = 'running' and locked_at < now() - interval '15 minutes')
    )
  order by available_at, created_at
  for update skip locked
  limit 1;
  if v_job.id is null then return null; end if;
  update public.reel_media_jobs
     set status = 'running', attempts = attempts + 1,
         locked_at = now(), locked_by = p_worker_id
   where id = v_job.id
   returning * into v_job;

  perform set_config('app.reels_server_write', 'on', true);
  update public.product_reels
     set status = case when v_job.job_type = 'vip_render' then 'rendering' else 'quarantined' end,
         media_state = 'processing'
   where id = v_job.reel_id
     and status in ('queued_generation','quarantined','rendering');
  return v_job;
end;
$$;
revoke execute on function public.claim_reel_media_job(text) from public, anon, authenticated;
grant execute on function public.claim_reel_media_job(text) to service_role;

create or replace function public.complete_reel_media_job(
  p_job_id uuid,
  p_output jsonb,
  p_moderation_reasons text[] default '{}'
)
returns public.reel_media_jobs
language plpgsql security definer set search_path = public as $$
declare
  v_job public.reel_media_jobs;
begin
  if auth.role() <> 'service_role' and not public.reels_is_admin() then
    raise exception 'reel_media_worker_forbidden';
  end if;
  select * into v_job from public.reel_media_jobs where id = p_job_id for update;
  if v_job.id is null then raise exception 'reel_media_job_not_found'; end if;
  if v_job.status = 'succeeded' then return v_job; end if;
  if v_job.status <> 'running' then raise exception 'reel_media_job_not_running'; end if;

  update public.reel_media_jobs
     set status = 'succeeded', output = p_output, last_error = null,
         locked_at = null, locked_by = null
   where id = p_job_id
   returning * into v_job;

  perform set_config('app.reels_server_write', 'on', true);
  if v_job.job_type in ('final_moderation','vip_render') then
    update public.product_reels
       set status = case
             when coalesce(array_length(p_moderation_reasons, 1), 0) = 0
               then 'pending_review' else 'rejected' end,
           media_state = case
             when coalesce(array_length(p_moderation_reasons, 1), 0) = 0
               then 'ready_for_review' else 'rejected' end,
           moderation_reasons = coalesce(p_moderation_reasons, '{}'),
           media_bucket = coalesce(p_output ->> 'bucket', media_bucket),
           media_object_path = coalesce(p_output ->> 'objectPath', media_object_path),
           poster_object_path = coalesce(p_output ->> 'posterPath', poster_object_path),
           captions_object_path = coalesce(p_output ->> 'captionsPath', captions_object_path),
           media_checksum_sha256 = coalesce(p_output ->> 'checksumSha256', media_checksum_sha256),
           duration_seconds = coalesce((p_output ->> 'durationSeconds')::numeric, duration_seconds),
           width = coalesce((p_output ->> 'width')::integer, width),
           height = coalesce((p_output ->> 'height')::integer, height)
     where id = v_job.reel_id;
  end if;
  return v_job;
end;
$$;
revoke execute on function public.complete_reel_media_job(uuid,jsonb,text[])
  from public, anon, authenticated;
grant execute on function public.complete_reel_media_job(uuid,jsonb,text[]) to service_role;

create or replace function public.fail_reel_media_job(
  p_job_id uuid,
  p_error text
)
returns public.reel_media_jobs
language plpgsql security definer set search_path = public as $$
declare
  v_job public.reel_media_jobs;
begin
  if auth.role() <> 'service_role' and not public.reels_is_admin() then
    raise exception 'reel_media_worker_forbidden';
  end if;
  select * into v_job from public.reel_media_jobs where id = p_job_id for update;
  if v_job.id is null then raise exception 'reel_media_job_not_found'; end if;
  if v_job.status in ('succeeded','dead') then return v_job; end if;
  update public.reel_media_jobs
     set status = case when attempts >= max_attempts then 'dead' else 'retry' end,
         available_at = now() + make_interval(
           secs => least(3600, 30 * power(2, greatest(attempts - 1, 0)))::integer
         ),
         last_error = left(p_error, 1000),
         locked_at = null,
         locked_by = null
   where id = p_job_id
   returning * into v_job;
  if v_job.status = 'dead' then
    perform set_config('app.reels_server_write', 'on', true);
    update public.product_reels
       set status = 'rejected', media_state = 'rejected',
           moderation_reasons = array['media_job_dead']
     where id = v_job.reel_id;
  end if;
  return v_job;
end;
$$;
revoke execute on function public.fail_reel_media_job(uuid,text)
  from public, anon, authenticated;
grant execute on function public.fail_reel_media_job(uuid,text) to service_role;

-- Strengthen publication: only processed, moderated reels in pending_review
-- can be published, and only by service role/admin.
create or replace function public.decide_product_reel(
  p_reel_id uuid,
  p_decision text,
  p_reasons text[] default '{}'
)
returns public.product_reels
language plpgsql security definer set search_path = public as $$
declare
  v_reel public.product_reels;
begin
  if auth.role() <> 'service_role' and not public.reels_is_admin() then
    raise exception 'reel_publication_forbidden';
  end if;
  if p_decision not in ('published','rejected','paused') then
    raise exception 'reel_decision_invalid';
  end if;
  select * into v_reel from public.product_reels where id = p_reel_id for update;
  if v_reel.id is null then raise exception 'reel_not_found'; end if;
  if p_decision = 'published' and (
    v_reel.status <> 'pending_review'
    or v_reel.media_state <> 'ready_for_review'
    or v_reel.media_bucket <> 'borvat-reels-private'
    or v_reel.media_object_path is null
    or coalesce(array_length(v_reel.moderation_reasons, 1), 0) > 0
  ) then
    raise exception 'reel_not_ready_for_publication';
  end if;
  perform set_config('app.reels_server_write', 'on', true);
  update public.product_reels
     set status = p_decision,
         moderation_reasons = coalesce(p_reasons, '{}')
   where id = p_reel_id
   returning * into v_reel;
  return v_reel;
end;
$$;

-- Direct client inserts are closed. Seller uploads must use an upload intent;
-- VIP reels must use the entitlement-reserving generation RPC. This removes
-- the arbitrary-video-URL path.
revoke insert on public.product_reels from authenticated;

create or replace function public.reels_guard_client_writes()
returns trigger language plpgsql as $$
begin
  if auth.role() = 'service_role'
     or current_user in ('postgres', 'supabase_admin')
     or current_setting('app.reels_server_write', true) = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    raise exception 'reel_direct_insert_forbidden_use_upload_intent_or_vip_generation';
  end if;
  if new.seller_id <> old.seller_id
     or new.commerce_seller_id <> old.commerce_seller_id
     or new.product_id <> old.product_id
     or new.offer_id <> old.offer_id
     or new.sku_id <> old.sku_id
     or new.variant_name <> old.variant_name
     or new.pack_quantity <> old.pack_quantity
     or new.price_cents_snapshot <> old.price_cents_snapshot
     or new.offer_state <> old.offer_state
     or new.current_price_cents is distinct from old.current_price_cents
     or new.stock_quantity <> old.stock_quantity
     or new.offer_state_checked_at is distinct from old.offer_state_checked_at
     or new.moderation_reasons <> old.moderation_reasons
     or new.source <> old.source
     or new.variant is distinct from old.variant
     or new.media_url is distinct from old.media_url
     or new.poster_url is distinct from old.poster_url
     or new.media_bucket is distinct from old.media_bucket
     or new.media_object_path is distinct from old.media_object_path
     or new.media_checksum_sha256 is distinct from old.media_checksum_sha256
     or new.media_content_type is distinct from old.media_content_type
     or new.media_size_bytes is distinct from old.media_size_bytes
     or new.media_state <> old.media_state
     or new.upload_intent_id is distinct from old.upload_intent_id
     or new.generation_batch_id is distinct from old.generation_batch_id
     or new.poster_object_path is distinct from old.poster_object_path
     or new.captions_object_path is distinct from old.captions_object_path then
    raise exception 'reel_server_owned_field_immutable';
  end if;
  new.status := 'pending_review';
  return new;
end;
$$;
revoke execute on function public.reels_guard_client_writes() from public, anon, authenticated;
