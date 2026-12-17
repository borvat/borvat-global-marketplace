-- Separate seller-upload media work from VIP generation at claim time.
-- A queued ordinary upload must never head-of-line block vip_render, and a
-- VIP render must never be claimed by the seller-upload lane. FIFO fairness
-- is preserved inside each lane by available_at, then created_at.

create index if not exists reel_media_jobs_lane_claim_idx
  on public.reel_media_jobs (job_type, status, available_at, created_at);

create or replace function public.claim_reel_media_job_lane(
  p_worker_id text,
  p_lane text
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

  select * into v_job
  from public.reel_media_jobs
  where attempts < max_attempts
    and (
      (p_lane = 'vip_render' and job_type = 'vip_render')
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

revoke execute on function public.claim_reel_media_job_lane(text, text)
  from public, anon, authenticated;
grant execute on function public.claim_reel_media_job_lane(text, text)
  to service_role;
