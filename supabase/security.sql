-- Plugin Party security cutover. Paste this into the Supabase SQL editor once.
-- Safe to re-run. Does not delete files.
--
-- Deploy the media-url edge function before you rely on playback:
--   supabase functions deploy media-url --no-verify-jwt
-- The function signs a 300 second URL. The browser never receives a storage path
-- except inside that short URL.

-- SEC-06. The email column stays, but nobody can select it.
revoke select on table public.profiles from anon, authenticated;
grant select (
  id, name, username, bio, link, avatar_url, behind_the_scenes,
  streak_current, streak_longest, streak_last_date, created_at, solana_address
) on table public.profiles to anon, authenticated;
grant insert, update on table public.profiles to authenticated;

create or replace function public.my_email()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select auth.jwt() ->> 'email';
$$;

revoke all on function public.my_email() from public, anon;
grant execute on function public.my_email() to authenticated;

-- SEC-05. A job zip is readable only by its poster, or the accepted worker
-- on the job whose packed path equals the object name exactly.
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

drop policy if exists job_files_select on storage.objects;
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

-- Private record of a song or job sound. No client grant.
create table if not exists public.media_objects (
  kind text not null check (kind in ('song', 'job-hear')),
  media_id text not null,
  bucket text not null,
  path text not null,
  owner_id uuid,
  primary key (kind, media_id)
);

alter table public.media_objects enable row level security;
revoke all on table public.media_objects from anon, authenticated;

create table if not exists public.media_mints (
  id bigint generated always as identity primary key,
  actor text not null,
  created_at timestamptz not null default now()
);

create index if not exists media_mints_actor_created on public.media_mints (actor, created_at desc);
alter table public.media_mints enable row level security;
revoke all on table public.media_mints from anon, authenticated;

-- Move existing song and job paths out of public JSON, then strip them.
insert into public.media_objects (kind, media_id, bucket, path, owner_id)
select 'song', notes.id::text, 'sounds', notes.body::jsonb ->> 'path', notes.user_id
from public.notes
where notes.plugin_id = 'song-of-the-day'
  and left(notes.body, 1) = '{'
  and coalesce(notes.body::jsonb ->> 'path', '') ~ '^[^/]+/[^/]+$'
on conflict (kind, media_id) do nothing;

update public.notes
set body = (body::jsonb - 'path')::text
where plugin_id = 'song-of-the-day'
  and left(body, 1) = '{'
  and body::jsonb ? 'path';

insert into public.media_objects (kind, media_id, bucket, path, owner_id)
select 'job-hear', jobs.id, 'sounds', jobs.hear ->> 'path', jobs.poster_id
from public.jobs
where jobs.hear ->> 'via' = 'file'
  and coalesce(jobs.hear ->> 'path', '') ~ '^[^/]+/[^/]+$'
on conflict (kind, media_id) do nothing;

update public.jobs
set hear = hear - 'path'
where hear ? 'path';

create or replace function public.keep_media_path()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  object_path text;
  uid text := auth.uid()::text;
begin
  if new.hear is null then
    return new;
  end if;
  object_path := new.hear ->> 'path';
  if object_path is not null and uid is not null
     and object_path ~ ('^' || uid || '/[0-9a-f-]{36}\.(wav|mp3|ogg|oga|flac|m4a|aac|aiff|aif|opus|webm)$')
     and object_path !~ '\.\.'
     and exists (
       select 1 from storage.objects
       where bucket_id = 'sounds' and name = object_path
     )
  then
    insert into public.media_objects (kind, media_id, bucket, path, owner_id)
    values ('job-hear', coalesce(new.hear ->> 'mediaId', new.id), 'sounds', object_path, auth.uid())
    on conflict (kind, media_id) do update
      set path = excluded.path
      where public.media_objects.owner_id = excluded.owner_id;
  end if;
  if object_path is not null then
    new.hear := new.hear - 'path';
  end if;
  return new;
end;
$$;

drop trigger if exists jobs_keep_media_path on public.jobs;
create trigger jobs_keep_media_path
  before insert or update on public.jobs
  for each row execute function public.keep_media_path();

revoke all on function public.keep_media_path() from public, anon, authenticated;

create or replace function public.register_media(kind text, media_id text, object_path text)
returns void
language plpgsql
security definer
set search_path = public, storage
as $$
declare
  uid text := auth.uid()::text;
begin
  if uid is null then
    raise exception 'Sign in again.';
  end if;
  if kind not in ('song', 'job-hear') or media_id is null or char_length(media_id) > 80 then
    raise exception 'That file is not allowed.';
  end if;
  if object_path !~ ('^' || uid || '/[0-9a-f-]{36}\.(wav|mp3|ogg|oga|flac|m4a|aac|aiff|aif|opus|webm)$') or object_path ~ '\.\.' then
    raise exception 'That file is not allowed.';
  end if;
  if not exists (
    select 1 from storage.objects
    where bucket_id = 'sounds' and name = object_path
  ) then
    raise exception 'Upload the file first.';
  end if;
  insert into public.media_objects (kind, media_id, bucket, path, owner_id)
  values (kind, media_id, 'sounds', object_path, auth.uid())
  on conflict (kind, media_id) do update
    set path = excluded.path, bucket = excluded.bucket
    where public.media_objects.owner_id = excluded.owner_id;
end;
$$;

revoke all on function public.register_media(text, text, text) from public, anon;
grant execute on function public.register_media(text, text, text) to authenticated;

-- SEC-04 and SEC-09. Size, type, path, and quota are enforced on the write.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'sounds', 'sounds', false, 44040192,
  array['audio/wav','audio/x-wav','audio/mpeg','audio/mp3','audio/ogg','audio/flac','audio/mp4','audio/aac','audio/aiff','audio/x-aiff','audio/opus','audio/webm','video/webm']
)
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'clips', 'clips', false, 12582912,
  array['video/mp4','video/webm','video/quicktime']
)
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'job-files', 'job-files', false, 52428800,
  array['application/zip','application/x-zip-compressed']
)
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.media_upload_log (
  id bigint generated always as identity primary key,
  actor text not null,
  created_at timestamptz not null default now()
);

create index if not exists media_upload_log_actor_created on public.media_upload_log (actor, created_at desc);
alter table public.media_upload_log enable row level security;
revoke all on table public.media_upload_log from anon, authenticated, public;

create or replace function public.limit_media_upload()
returns trigger
language plpgsql
security definer
set search_path = public, storage
as $$
declare
  uid text := (storage.foldername(new.name))[1];
  files int;
  used bigint;
  recent int;
  incoming bigint := 0;
begin
  if new.bucket_id not in ('sounds', 'clips', 'job-files') then
    return new;
  end if;
  if uid is null or uid <> auth.uid()::text or new.name ~ '\.\.' or array_length(storage.foldername(new.name), 1) is distinct from 1 then
    raise exception 'That file is not allowed.';
  end if;
  if new.bucket_id = 'sounds' and new.name !~ ('^' || uid || '/[0-9a-f-]{36}\.(wav|mp3|ogg|oga|flac|m4a|aac|aiff|aif|opus|webm)$') then
    raise exception 'That file is not allowed.';
  end if;
  if new.bucket_id = 'clips' and new.name !~ ('^' || uid || '/[0-9a-f-]{36}\.(mp4|webm|mov)$') then
    raise exception 'That file is not allowed.';
  end if;
  if new.bucket_id = 'job-files' and new.name !~ ('^' || uid || '/[0-9a-f-]{36}\.zip$') then
    raise exception 'That file is not allowed.';
  end if;

  if coalesce(new.metadata->>'size', '') ~ '^[0-9]+$' then
    incoming := (new.metadata->>'size')::bigint;
  elsif coalesce(new.metadata->>'contentLength', '') ~ '^[0-9]+$' then
    incoming := (new.metadata->>'contentLength')::bigint;
  end if;

  select count(*), coalesce(sum(
    case
      when coalesce(metadata->>'size', '') ~ '^[0-9]+$' then (metadata->>'size')::bigint
      when coalesce(metadata->>'contentLength', '') ~ '^[0-9]+$' then (metadata->>'contentLength')::bigint
      else 0
    end
  ), 0)
    into files, used
  from storage.objects
  where bucket_id = new.bucket_id and (storage.foldername(name))[1] = uid;

  if new.bucket_id = 'sounds' and (files >= 100 or used + incoming > 1073741824) then
    raise exception 'Sound storage is full. Delete one before adding another.';
  end if;
  if new.bucket_id = 'clips' and files >= 50 then
    raise exception 'Clip storage is full. Delete one before adding another.';
  end if;
  if new.bucket_id = 'job-files' and files >= 20 then
    raise exception 'Project file storage is full. Delete one before adding another.';
  end if;

  insert into public.media_upload_log (actor) values (uid);
  delete from public.media_upload_log where created_at < now() - interval '2 hours';
  select count(*) into recent
  from public.media_upload_log
  where actor = uid and created_at > now() - interval '1 hour';
  if recent > 30 then
    raise exception 'Upload limit reached. Try again in an hour.';
  end if;
  return new;
end;
$$;

drop trigger if exists media_upload_guard on storage.objects;
create trigger media_upload_guard
  before insert on storage.objects
  for each row execute function public.limit_media_upload();

revoke all on function public.limit_media_upload() from public, anon, authenticated;

create or replace function public.enforce_owned_path()
returns trigger
language plpgsql
as $$
declare
  uid text := auth.uid()::text;
  pattern text;
begin
  if tg_op = 'UPDATE' and new.storage_path is not distinct from old.storage_path then
    return new;
  end if;
  if tg_table_name = 'clips' then
    pattern := '^' || uid || '/[0-9a-f-]{36}\.(mp4|webm|mov)$';
  else
    pattern := '^' || uid || '/[0-9a-f-]{36}\.(wav|mp3|ogg|oga|flac|m4a|aac|aiff|aif|opus|webm)$';
  end if;
  if uid is null or new.storage_path !~ pattern or new.storage_path ~ '\.\.' or split_part(new.storage_path, '/', 1) <> coalesce(new.user_id::text, '') then
    raise exception 'storage path is not allowed';
  end if;
  return new;
end;
$$;

drop trigger if exists sounds_enforce_path on public.sounds;
create trigger sounds_enforce_path
  before insert or update on public.sounds
  for each row execute function public.enforce_owned_path();

drop trigger if exists clips_enforce_path on public.clips;
create trigger clips_enforce_path
  before insert or update on public.clips
  for each row execute function public.enforce_owned_path();

revoke all on function public.enforce_owned_path() from public, anon, authenticated;

drop policy if exists sounds_storage_read on storage.objects;
drop policy if exists "public read sounds" on storage.objects;
drop policy if exists sounds_storage_write on storage.objects;
drop policy if exists sounds_storage_update on storage.objects;
create policy sounds_storage_write on storage.objects for insert
  with check (
    bucket_id = 'sounds'
    and auth.uid()::text = (storage.foldername(name))[1]
    and name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.(wav|mp3|ogg|oga|flac|m4a|aac|aiff|aif|opus|webm)$')
    and name !~ '\.\.'
  );
create policy sounds_storage_update on storage.objects for update
  using (bucket_id = 'sounds' and auth.uid()::text = (storage.foldername(name))[1]);

drop policy if exists clips_storage_read on storage.objects;
drop policy if exists clips_storage_write on storage.objects;

-- Drop any other whole-bucket read, whatever it was named in the dashboard.
do $$
declare
  pol record;
begin
  for pol in
    select policyname
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and cmd = 'SELECT'
      and (
        coalesce(qual, '') ~ 'bucket_id[[:space:]]*=[[:space:]]*''sounds'''
        or coalesce(qual, '') ~ 'bucket_id[[:space:]]*=[[:space:]]*''clips'''
      )
  loop
    execute format('drop policy if exists %I on storage.objects', pol.policyname);
  end loop;
end $$;

create policy clips_storage_write on storage.objects for insert
  with check (
    bucket_id = 'clips'
    and auth.uid()::text = (storage.foldername(name))[1]
    and name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.(mp4|webm|mov)$')
    and name !~ '\.\.'
  );

drop policy if exists job_files_insert on storage.objects;
create policy job_files_insert on storage.objects for insert
  with check (
    bucket_id = 'job-files'
    and auth.uid()::text = (storage.foldername(name))[1]
    and name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.zip$')
    and name !~ '\.\.'
  );

-- SEC-10. Guests do not get the tables. A page function returns at most 20 rows and no path.
revoke all on table public.sounds from public, anon, authenticated;
revoke all on table public.clips from public, anon, authenticated;
revoke all on table public.sound_plugins from public, anon, authenticated;
grant select (id, user_id, title, created_at) on table public.sounds to authenticated;
grant select (id, user_id, plugin_id, title, created_at) on table public.clips to authenticated;
grant select on table public.sound_plugins to authenticated;
grant insert, delete on table public.sounds to authenticated;
grant insert, delete on table public.clips to authenticated;
grant insert, delete on table public.sound_plugins to authenticated;
revoke select (email) on table public.profiles from public, anon, authenticated;

create or replace function public.clamp_page(lim int)
returns int
language sql
immutable
as $$
  select least(greatest(coalesce(lim, 20), 1), 20);
$$;

revoke all on function public.clamp_page(int) from public, anon, authenticated;

create or replace function public.plugin_sounds(plugin_id text, lim int default 20)
returns table (id text, title text, user_id text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  cap int := public.clamp_page(lim);
begin
  if plugin_id is null or char_length(trim(plugin_id)) = 0 then
    raise exception 'plugin is required';
  end if;
  return query
    select s.id::text, s.title, s.user_id::text, s.created_at
    from public.sound_plugins sp
    join public.sounds s on s.id::text = sp.sound_id::text
    where sp.plugin_id = plugin_sounds.plugin_id
    order by s.created_at desc
    limit cap;
end;
$$;

create or replace function public.plugin_clips(plugin_id text, lim int default 20)
returns table (id text, title text, user_id text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  cap int := public.clamp_page(lim);
begin
  if plugin_id is null or char_length(trim(plugin_id)) = 0 then
    raise exception 'plugin is required';
  end if;
  return query
    select c.id::text, c.title, c.user_id::text, c.created_at
    from public.clips c
    where c.plugin_id = plugin_clips.plugin_id
    order by c.created_at desc
    limit cap;
end;
$$;

create or replace function public.profile_sounds(user_id uuid, lim int default 20)
returns table (id text, title text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  cap int := public.clamp_page(lim);
begin
  if user_id is null then
    raise exception 'profile is required';
  end if;
  return query
    select s.id::text, s.title, s.created_at
    from public.sounds s
    where s.user_id::text = profile_sounds.user_id::text
    order by s.created_at desc
    limit cap;
end;
$$;

create or replace function public.profile_sound_count(user_id uuid)
returns int
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if user_id is null then
    raise exception 'profile is required';
  end if;
  return (select count(*)::int from public.sounds s where s.user_id::text = profile_sound_count.user_id::text);
end;
$$;

create or replace function public.profile_clip_count(user_id uuid)
returns int
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if user_id is null then
    raise exception 'profile is required';
  end if;
  return (select count(*)::int from public.clips c where c.user_id = profile_clip_count.user_id);
end;
$$;

create or replace function public.feed_sounds(before timestamptz, lim int default 20)
returns table (id text, title text, user_id text, plugin_id text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  cap int := public.clamp_page(lim);
  cursor_at timestamptz := coalesce(before, now());
begin
  return query
    select s.id::text, s.title, s.user_id::text,
      (select sp.plugin_id from public.sound_plugins sp where sp.sound_id::text = s.id::text order by sp.plugin_id limit 1),
      s.created_at
    from public.sounds s
    where s.created_at < cursor_at
    order by s.created_at desc
    limit cap;
end;
$$;

create or replace function public.feed_clips(before timestamptz, lim int default 20)
returns table (id text, title text, user_id text, plugin_id text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  cap int := public.clamp_page(lim);
  cursor_at timestamptz := coalesce(before, now());
begin
  return query
    select c.id::text, c.title, c.user_id::text, c.plugin_id, c.created_at
    from public.clips c
    where c.created_at < cursor_at
    order by c.created_at desc
    limit cap;
end;
$$;

revoke all on function public.plugin_sounds(text, int) from public;
revoke all on function public.plugin_clips(text, int) from public;
revoke all on function public.profile_sounds(uuid, int) from public;
revoke all on function public.profile_sound_count(uuid) from public;
revoke all on function public.profile_clip_count(uuid) from public;
revoke all on function public.feed_sounds(timestamptz, int) from public;
revoke all on function public.feed_clips(timestamptz, int) from public;
grant execute on function public.plugin_sounds(text, int) to anon, authenticated;
grant execute on function public.plugin_clips(text, int) to anon, authenticated;
grant execute on function public.profile_sounds(uuid, int) to anon, authenticated;
grant execute on function public.profile_sound_count(uuid) to anon, authenticated;
grant execute on function public.profile_clip_count(uuid) to anon, authenticated;
grant execute on function public.feed_sounds(timestamptz, int) to anon, authenticated;
grant execute on function public.feed_clips(timestamptz, int) to anon, authenticated;

do $$
begin
  if to_regclass('public.feed_events') is not null then
    execute 'revoke select on table public.feed_events from anon';
  end if;
end $$;
