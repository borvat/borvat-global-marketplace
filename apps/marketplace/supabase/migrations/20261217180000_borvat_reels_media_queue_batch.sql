-- Ordinary upload worker must use seller_upload lane; VIP claim constrained to batch.
drop function if exists public.claim_reel_media_job_lane(text, text);

create or replace function public.claim_reel_media_job_lane(
  p_worker_id text,
  p_lane text,
  p_batch_id uuid default null
)
returns public.reel_media_jobs
language plpgsql security definer set search_path = public as $$
declare
  v_job public.reel_media_jobs;
begin
  if auth.role() <> 'service_role' and not public.reels_is_admin() then
    raise exception 'reel_media_worker_forbidden';
  end if;
  if p_lane not in ('vip_render', 'seller_upload') then
    raise exception 'reel_media_lane_invalid';
  end if;
  if p_lane = 'seller_upload' and p_batch_id is not null then
    raise exception 'reel_media_batch_not_allowed_for_seller_upload';
  end if;

  select * into v_job
  from public.reel_media_jobs
  where attempts < max_attempts
    and (
      (p_lane = 'vip_render' and job_type = 'vip_render'
        and (p_batch_id is null or generation_batch_id = p_batch_id))
      or (p_lane = 'seller_upload' and job_type in ('transcode', 'poster', 'final_moderation'))
    )
    and (
      (status in ('queued', 'retry') and available_at <= now())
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
     and status in ('queued_generation', 'quarantined', 'rendering');
  return v_job;
end;
$$;

revoke execute on function public.claim_reel_media_job_lane(text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.claim_reel_media_job_lane(text, text, uuid)
  to service_role;

-- Legacy ordinary-upload entry point now delegates to seller_upload lane only;
-- it can no longer pull vip_render jobs from the global queue.
create or replace function public.claim_reel_media_job(p_worker_id text)
returns public.reel_media_jobs
language sql security definer set search_path = public as $$
  select public.claim_reel_media_job_lane(p_worker_id, 'seller_upload', null)
$$;

revoke execute on function public.claim_reel_media_job(text)
  from public, anon, authenticated;
grant execute on function public.claim_reel_media_job(text)
  to service_role;
