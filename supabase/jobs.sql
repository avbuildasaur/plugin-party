-- Additive job-board tables. Paste this into the Supabase SQL editor once.
-- Safe to re-run.

create table if not exists public.jobs (
  id text primary key,
  poster_id uuid not null references public.profiles (id) on delete cascade,
  poster_name text not null,
  brief text not null,
  bounty_sats integer not null check (bounty_sats >= 1000 and bounty_sats <= 500000),
  length text not null default '',
  turnaround text not null default '',
  tags text[] not null default '{}',
  image text,
  hear jsonb,
  auto_accept boolean not null default false,
  auto_accept_names text[] not null default '{}',
  status text not null default 'open' check (status in ('open', 'filled')),
  assignee_id uuid references public.profiles (id) on delete set null,
  assignee_name text,
  worker_address text,
  bounty_sent boolean not null default false,
  bounty_received boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.job_threads (
  id text primary key,
  job_id text not null references public.jobs (id) on delete cascade,
  worker_id uuid not null references public.profiles (id) on delete cascade,
  worker_name text not null,
  status text not null default 'open' check (status in ('open', 'accepted', 'declined')),
  created_at timestamptz not null default now()
);

create table if not exists public.job_messages (
  id text primary key,
  thread_id text not null references public.job_threads (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  author_name text not null,
  body text not null default '',
  created_at timestamptz not null default now()
);

alter table public.jobs enable row level security;
alter table public.job_threads enable row level security;
alter table public.job_messages enable row level security;

revoke all on table public.jobs from anon, authenticated;
revoke all on table public.job_threads from anon, authenticated;
revoke all on table public.job_messages from anon, authenticated;

grant select on public.jobs, public.job_threads, public.job_messages to anon, authenticated;
grant insert, update, delete on public.jobs to authenticated;
grant insert, update, delete on public.job_threads to authenticated;
grant insert, delete on public.job_messages to authenticated;

drop policy if exists jobs_read on public.jobs;
drop policy if exists jobs_insert on public.jobs;
drop policy if exists jobs_update on public.jobs;
create policy jobs_read on public.jobs for select using (true);
create policy jobs_insert on public.jobs for insert with check (auth.uid() = poster_id);
create policy jobs_update on public.jobs for update
  using (auth.uid() = poster_id or auth.uid() = assignee_id or status = 'open')
  with check (auth.uid() = poster_id or auth.uid() = assignee_id);

drop policy if exists jobs_delete on public.jobs;
drop policy if exists job_threads_delete on public.job_threads;
drop policy if exists job_messages_delete on public.job_messages;
create policy jobs_delete on public.jobs for delete using (auth.uid() = poster_id);
create policy job_threads_delete on public.job_threads for delete
  using (exists (select 1 from public.jobs where jobs.id = job_id and jobs.poster_id = auth.uid()));
create policy job_messages_delete on public.job_messages for delete
  using (
    exists (
      select 1
      from public.job_threads
      join public.jobs on jobs.id = job_threads.job_id
      where job_threads.id = thread_id and jobs.poster_id = auth.uid()
    )
  );

drop policy if exists job_threads_read on public.job_threads;
drop policy if exists job_threads_insert on public.job_threads;
drop policy if exists job_threads_update on public.job_threads;
create policy job_threads_read on public.job_threads for select using (true);
create policy job_threads_insert on public.job_threads for insert with check (auth.uid() = worker_id);
create policy job_threads_update on public.job_threads for update
  using (
    auth.uid() = worker_id
    or exists (select 1 from public.jobs where jobs.id = job_id and jobs.poster_id = auth.uid())
  )
  with check (
    auth.uid() = worker_id
    or exists (select 1 from public.jobs where jobs.id = job_id and jobs.poster_id = auth.uid())
  );

drop policy if exists job_messages_read on public.job_messages;
drop policy if exists job_messages_insert on public.job_messages;
create policy job_messages_read on public.job_messages for select using (true);
create policy job_messages_insert on public.job_messages for insert with check (auth.uid() = author_id);

-- Private project files. The sound stays public to play. The zip does not.
insert into storage.buckets (id, name, public)
values ('job-files', 'job-files', false)
on conflict (id) do update set public = false;

create or replace function public.job_zip_path(brief text)
returns text
language plpgsql
immutable
as $$
declare
  packed jsonb;
begin
  if brief is null or left(brief, 1) <> '{' then
    return null;
  end if;
  begin
    packed := brief::jsonb;
  exception when others then
    return null;
  end;
  if packed #>> '{files,path}' !~ '^[^/]+/[^/]+\.zip$' then
    return null;
  end if;
  return packed #>> '{files,path}';
end;
$$;

revoke all on function public.job_zip_path(text) from public;
grant execute on function public.job_zip_path(text) to anon, authenticated;

drop policy if exists job_files_insert on storage.objects;
drop policy if exists job_files_select on storage.objects;
drop policy if exists job_files_delete on storage.objects;
create policy job_files_insert on storage.objects for insert
  with check (
    bucket_id = 'job-files'
    and auth.uid()::text = (storage.foldername(name))[1]
    and name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.zip$')
    and name !~ '\.\.'
  );
create policy job_files_select on storage.objects for select
  using (
    bucket_id = 'job-files'
    and name ~ '^[^/]+/[^/]+\.zip$'
    and (
      auth.uid()::text = (storage.foldername(name))[1]
      or exists (
        select 1
        from public.jobs
        join public.job_threads on job_threads.job_id = jobs.id
        where job_threads.worker_id = auth.uid()
          and job_threads.status = 'accepted'
          and public.job_zip_path(jobs.brief) = storage.objects.name
      )
    )
  );
create policy job_files_delete on storage.objects for delete
  using (
    bucket_id = 'job-files'
    and auth.uid()::text = (storage.foldername(name))[1]
  );
