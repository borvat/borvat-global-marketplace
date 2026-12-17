-- BORVAT reel channel sync MVP. Additive only; NOT applied by this PR.
-- Dry-run first: jobs are created only for approved, published, sellable reels.
-- Workers claim/complete/fail through service-role RPCs. No channel publish
-- happens in this migration and no credentials are stored in the database.

alter table public.reel_sync_jobs
  add column if not exists attempts integer not null default 0 check (attempts >= 0),
  add column if not exists max_attempts integer not null default 5 check (max_attempts > 0),
  add column if not exists available_at timestamptz not null default now(),
  add column if not exists locked_at timestamptz,
  add column if not exists locked_by text,
  add column if not exists dry_run boolean not null default true,
  add column if not exists payload jsonb not null default '{}'::jsonb,
  add column if not exists completed_at timestamptz;

alter table public.reel_sync_jobs drop constraint if exists reel_sync_jobs_status_check;
alter table public.reel_sync_jobs add constraint reel_sync_jobs_status_check
  check (status in ('queued','processing','retry','dry_run','skipped','published','failed','dead'));

create index if not exists reel_sync_jobs_claim_idx
  on public.reel_sync_jobs (status, available_at, created_at)
  where status in ('queued','retry');

create or replace function public.enqueue_reel_channel_sync(
  p_reel_id uuid,
  p_origin text,
  p_channels text[] default array['facebook','instagram','youtube','tiktok']
)
returns setof public.reel_sync_jobs
language plpgsql security definer set search_path = public as $$
declare
  v_reel public.product_reels;
  v_channel text;
  v_tracking text;
  v_url text;
begin
  if auth.role() <> 'service_role' and not public.reels_is_admin() then
    raise exception 'reel_sync_enqueue_forbidden';
  end if;
  if p_origin is null or p_origin !~ '^https://[^[:space:]]+$' then
    raise exception 'reel_sync_origin_invalid';
  end if;
  if p_channels is null or cardinality(p_channels) = 0
     or exists (select 1 from unnest(p_channels) c
                where c not in ('facebook','instagram','youtube','tiktok')) then
    raise exception 'reel_sync_channel_invalid';
  end if;
  select * into v_reel from public.product_reels where id = p_reel_id for update;
  if v_reel.id is null then raise exception 'reel_not_found'; end if;
  if v_reel.status <> 'published'
     or v_reel.media_state <> 'ready_for_review'
     or v_reel.media_bucket <> 'borvat-reels-private'
     or v_reel.media_object_path is null
     or not v_reel.rights_consent
     or coalesce(array_length(v_reel.moderation_reasons,1),0) > 0
     or v_reel.offer_state <> 'published'
     or v_reel.stock_quantity < 1
     or v_reel.current_price_cents is distinct from v_reel.price_cents_snapshot
     or v_reel.offer_state_checked_at is null then
    raise exception 'reel_not_approved_for_channel_sync';
  end if;
  foreach v_channel in array p_channels loop
    v_tracking := 'reel_' || v_reel.id::text || '_' || v_channel;
    v_url := rtrim(p_origin,'/') || '/product/' || v_reel.product_id
      || '?offer=' || v_reel.offer_id
      || '&utm_source=' || v_channel
      || '&utm_medium=reel&utm_campaign=' || v_tracking;
    insert into public.reel_sync_jobs (
      reel_id, seller_id, product_id, offer_id, channel, status,
      tracking_code, product_url, caption, idempotency_key, dry_run
    ) values (
      v_reel.id, v_reel.seller_id, v_reel.product_id, v_reel.offer_id,
      v_channel, 'queued', v_tracking, v_url,
      v_reel.caption || E'\n' || v_url,
      v_reel.id::text || ':' || v_channel || ':' || coalesce(v_reel.media_checksum_sha256, v_reel.updated_at::text),
      true
    )
    on conflict (idempotency_key) do nothing;
  end loop;
  return query
    select * from public.reel_sync_jobs
    where reel_id = p_reel_id and channel = any(p_channels)
    order by channel;
end;
$$;
revoke execute on function public.enqueue_reel_channel_sync(uuid,text,text[])
  from public, anon, authenticated;
grant execute on function public.enqueue_reel_channel_sync(uuid,text,text[])
  to service_role;

create or replace function public.claim_reel_sync_job(p_worker_id text)
returns public.reel_sync_jobs
language plpgsql security definer set search_path = public as $$
declare v_job public.reel_sync_jobs;
begin
  if auth.role() <> 'service_role' then raise exception 'reel_sync_worker_server_only'; end if;
  if p_worker_id is null or length(trim(p_worker_id)) = 0 then
    raise exception 'reel_sync_worker_id_required';
  end if;
  select * into v_job from public.reel_sync_jobs
  where status in ('queued','retry') and available_at <= now()
  order by available_at, created_at
  for update skip locked limit 1;
  if v_job.id is null then return null; end if;
  -- Re-check approval at claim time; a paused/unpublished reel never syncs.
  if not exists (
    select 1 from public.product_reels r
    where r.id = v_job.reel_id and r.seller_id = v_job.seller_id
      and r.status = 'published' and r.media_state = 'ready_for_review'
      and r.offer_state = 'published' and r.stock_quantity > 0
      and r.current_price_cents = r.price_cents_snapshot
  ) then
    update public.reel_sync_jobs
       set status = 'skipped', last_error = 'reel_no_longer_approved',
           completed_at = now()
     where id = v_job.id returning * into v_job;
    return v_job;
  end if;
  update public.reel_sync_jobs
     set status = 'processing', attempts = attempts + 1,
         locked_at = now(), locked_by = p_worker_id, last_error = null
   where id = v_job.id returning * into v_job;
  return v_job;
end;
$$;
revoke execute on function public.claim_reel_sync_job(text) from public, anon, authenticated;
grant execute on function public.claim_reel_sync_job(text) to service_role;

create or replace function public.complete_reel_sync_dry_run(
  p_job_id uuid, p_worker_id text, p_payload jsonb
)
returns public.reel_sync_jobs
language plpgsql security definer set search_path = public as $$
declare v_job public.reel_sync_jobs;
begin
  if auth.role() <> 'service_role' then raise exception 'reel_sync_worker_server_only'; end if;
  update public.reel_sync_jobs
     set status = 'dry_run', payload = coalesce(p_payload,'{}'::jsonb),
         external_id = null, external_url = null,
         locked_at = null, locked_by = null, completed_at = now()
   where id = p_job_id and status = 'processing' and locked_by = p_worker_id
   returning * into v_job;
  if v_job.id is null then raise exception 'reel_sync_job_not_claimed'; end if;
  return v_job;
end;
$$;
revoke execute on function public.complete_reel_sync_dry_run(uuid,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.complete_reel_sync_dry_run(uuid,text,jsonb)
  to service_role;

create or replace function public.fail_reel_sync_job(
  p_job_id uuid, p_worker_id text, p_error text
)
returns public.reel_sync_jobs
language plpgsql security definer set search_path = public as $$
declare v_job public.reel_sync_jobs;
begin
  if auth.role() <> 'service_role' then raise exception 'reel_sync_worker_server_only'; end if;
  update public.reel_sync_jobs
     set status = case when attempts >= max_attempts then 'dead' else 'retry' end,
         available_at = now() + make_interval(secs => least(3600, 60 * (2 ^ least(attempts,6)))),
         last_error = left(coalesce(p_error,'unknown'),1000),
         locked_at = null, locked_by = null
   where id = p_job_id and status = 'processing' and locked_by = p_worker_id
   returning * into v_job;
  if v_job.id is null then raise exception 'reel_sync_job_not_claimed'; end if;
  return v_job;
end;
$$;
revoke execute on function public.fail_reel_sync_job(uuid,text,text)
  from public, anon, authenticated;
grant execute on function public.fail_reel_sync_job(uuid,text,text)
  to service_role;
