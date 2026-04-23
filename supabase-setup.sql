-- Run this in the Supabase SQL editor.
-- This setup is intentionally simple for a demo app that uses the anon key directly.
-- Tighten these policies before using the project in production.

create extension if not exists pgcrypto;

create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  section_id text not null check (section_id in ('office', 'it', 'cultural', 'nss', 'yrc', 'sports')),
  text text,
  file_path text,
  file_url text,
  file_name text,
  file_type text,
  created_at timestamptz not null default timezone('utc', now())
);

alter table public.notices enable row level security;

drop policy if exists "Public read notices" on public.notices;
create policy "Public read notices"
on public.notices
for select
to anon
using (true);

drop policy if exists "Public insert notices" on public.notices;
create policy "Public insert notices"
on public.notices
for insert
to anon
with check (true);

drop policy if exists "Public delete notices" on public.notices;
create policy "Public delete notices"
on public.notices
for delete
to anon
using (true);

insert into public.notices (section_id, text, created_at)
select 'office', 'Semester fee verification is open until Friday at 5 PM.', '2026-04-21T09:00:00.000Z'
where not exists (select 1 from public.notices);

insert into public.notices (section_id, text, created_at)
select 'it', 'The IT Club will host a front-end design workshop this Saturday in Lab 2.', '2026-04-20T14:30:00.000Z'
where (select count(*) from public.notices) = 1;

insert into public.notices (section_id, text, created_at)
select 'cultural', 'Auditions for the annual cultural fest begin next week.', '2026-04-19T11:15:00.000Z'
where (select count(*) from public.notices) = 2;

insert into public.notices (section_id, text, created_at)
select 'sports', 'Inter-department football trials start on Monday at 4 PM.', '2026-04-18T16:00:00.000Z'
where (select count(*) from public.notices) = 3;

insert into storage.buckets (id, name, public)
values ('notice-files', 'notice-files', true)
on conflict (id) do nothing;

drop policy if exists "Public read notice files" on storage.objects;
create policy "Public read notice files"
on storage.objects
for select
to anon
using (bucket_id = 'notice-files');

drop policy if exists "Public upload notice files" on storage.objects;
create policy "Public upload notice files"
on storage.objects
for insert
to anon
with check (bucket_id = 'notice-files');

drop policy if exists "Public delete notice files" on storage.objects;
create policy "Public delete notice files"
on storage.objects
for delete
to anon
using (bucket_id = 'notice-files');
