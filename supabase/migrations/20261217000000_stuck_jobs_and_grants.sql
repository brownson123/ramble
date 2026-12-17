-- If the Edge Function is killed mid-job (time limit, crash), nothing marks the job failed and the phone would
-- wait forever. Ten minutes is well past the function's own limit, so anything older has died.
select cron.schedule(
  'fail-stuck-jobs',
  '* * * * *',
  $$update public.jobs
    set status = 'failed', error = 'Processing took too long. It will retry.', updated_at = now()
    where status in ('transcribing', 'extracting') and updated_at < now() - interval '10 minutes'$$
);

-- Explicit, because newer Supabase projects may not expose new tables automatically.
grant select on public.jobs to authenticated;
grant select, insert, update, delete on public.jobs to service_role;
