-- One row per note being processed. Results live here only until the phone fetches them;
-- rows are deleted after 7 days. Only the Edge Function (service role) writes.
create table public.jobs (
  note_id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null check (status in ('transcribing', 'extracting', 'done', 'failed')),
  error text,
  result jsonb,
  audio_seconds real not null default 0,
  model text,
  input_tokens integer,
  output_tokens integer,
  cost_usd numeric(10, 6),
  dropped_todos integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index jobs_user_created_idx on public.jobs (user_id, created_at);

alter table public.jobs enable row level security;

create policy "Users read their own jobs"
on public.jobs for select to authenticated
using ((select auth.uid()) = user_id);

-- Private, temporary audio. The function deletes each file after transcription.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('audio-temp', 'audio-temp', false, 20971520, array['audio/mp4', 'audio/m4a', 'audio/x-m4a']);

-- Users can only write inside a folder named after their own user id.
create policy "Users upload audio to their own folder"
on storage.objects for insert to authenticated
with check (bucket_id = 'audio-temp' and (storage.foldername(name))[1] = (select auth.jwt() ->> 'sub'));

-- Upload retries use upsert, which also needs select and update.
create policy "Users read their own audio"
on storage.objects for select to authenticated
using (bucket_id = 'audio-temp' and (storage.foldername(name))[1] = (select auth.jwt() ->> 'sub'));

create policy "Users replace their own audio"
on storage.objects for update to authenticated
using (bucket_id = 'audio-temp' and (storage.foldername(name))[1] = (select auth.jwt() ->> 'sub'));

-- Housekeeping: forget finished jobs after a week.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule(
  'delete-old-jobs',
  '0 3 * * *',
  $$delete from public.jobs where created_at < now() - interval '7 days'$$
);
