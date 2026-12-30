-- Plugin Party schema. Safe to re-run.
-- Row security is on. Guests can read the public catalog and posts.
-- Writes are limited to the signed-in user's own rows.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  email text not null default '',
  behind_the_scenes boolean not null default false,
  streak_current integer not null default 0,
  streak_longest integer not null default 0,
  streak_last_date date,
  bio text not null default '',
  link text not null default '',
  avatar_url text,
  constraint profiles_streak_nonnegative check (streak_current >= 0 and streak_longest >= 0 and streak_longest >= streak_current)
);

alter table public.profiles add column if not exists bio text not null default '';
alter table public.profiles add column if not exists link text not null default '';
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists username text;
alter table public.profiles add column if not exists solana_address text;
alter table public.profiles add column if not exists created_at timestamptz;
create unique index if not exists profiles_solana_address on public.profiles (solana_address) where solana_address is not null;
grant select (solana_address) on table public.profiles to anon, authenticated;

create table if not exists public.plugins (
  id text primary key,
  name text not null,
  maker text not null,
  category text not null,
  price_type text not null,
  daw text not null,
  image text,
  summary text,
  url text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create unique index if not exists plugins_name_lower on public.plugins (lower(name));

create table if not exists public.rankings (
  user_id uuid not null references public.profiles (id) on delete cascade,
  plugin_id text not null references public.plugins (id) on delete cascade,
  category text not null,
  elo double precision not null,
  position integer not null,
  ranked_at timestamptz not null default now(),
  comparisons jsonb not null default '[]'::jsonb,
  primary key (user_id, plugin_id)
);

create index if not exists rankings_user_category on public.rankings (user_id, category, position);

create table if not exists public.friendships (
  user_id uuid not null references public.profiles (id) on delete cascade,
  friend_id uuid not null references public.profiles (id) on delete cascade,
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

create table if not exists public.follows (
  user_id uuid not null references public.profiles (id) on delete cascade,
  plugin_id text not null references public.plugins (id) on delete cascade,
  primary key (user_id, plugin_id)
);

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  plugin_id text not null references public.plugins (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.guides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  plugin_id text not null references public.plugins (id) on delete cascade,
  title text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.clips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  plugin_id text not null references public.plugins (id) on delete cascade,
  title text not null,
  storage_path text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.gas (
  post_kind text not null check (post_kind in ('note', 'guide', 'clip', 'sound', 'ranking')),
  post_id text not null,
  author_id uuid not null references public.profiles (id) on delete cascade,
  voter_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_kind, post_id, voter_id)
);
-- Super fires reuse this table. post_id "super:<id>" is 10 gas for the author.
-- post_id "supercast:<id>" is 2 gas for the person who spent the daily super fire.

alter table public.profiles enable row level security;
alter table public.plugins enable row level security;
alter table public.rankings enable row level security;
alter table public.friendships enable row level security;
alter table public.follows enable row level security;
alter table public.notes enable row level security;
alter table public.guides enable row level security;
alter table public.clips enable row level security;
alter table public.gas enable row level security;
alter table public.sounds enable row level security;
alter table public.sound_plugins enable row level security;

revoke all on table public.profiles from anon, authenticated;
revoke all on table public.plugins from anon, authenticated;
revoke all on table public.rankings from anon, authenticated;
revoke all on table public.friendships from anon, authenticated;
revoke all on table public.follows from anon, authenticated;
revoke all on table public.notes from anon, authenticated;
revoke all on table public.guides from anon, authenticated;
revoke all on table public.clips from anon, authenticated;
revoke all on table public.gas from anon, authenticated;
revoke all on table public.sounds from anon, authenticated;
revoke all on table public.sound_plugins from anon, authenticated;

grant select on public.plugins, public.rankings, public.notes, public.guides, public.gas to anon, authenticated;
grant select (
  id, name, username, bio, link, avatar_url, behind_the_scenes,
  streak_current, streak_longest, streak_last_date, created_at, solana_address
) on table public.profiles to anon, authenticated;
grant select on public.friendships, public.follows to authenticated;
grant insert, update on public.profiles to authenticated;
grant insert on public.plugins to authenticated;
grant update on public.plugins to authenticated;
grant insert, update, delete on public.rankings to authenticated;
grant insert, delete on public.friendships to authenticated;
grant insert, delete on public.follows to authenticated;
grant insert, delete on public.notes, public.guides, public.clips to authenticated;
grant insert, delete on public.gas to authenticated;
grant insert, delete on public.sounds, public.sound_plugins to authenticated;
grant select (id, user_id, title, created_at) on table public.sounds to authenticated;
grant select (id, user_id, plugin_id, title, created_at) on table public.clips to authenticated;
grant select on table public.sound_plugins to authenticated;

create table if not exists public.plugin_chains (
  user_id uuid not null references public.profiles (id) on delete cascade,
  slot smallint not null,
  title text not null default '',
  plugin_ids text[] not null default '{}',
  primary key (user_id, slot),
  constraint plugin_chains_slot check (slot between 1 and 3),
  constraint plugin_chains_length check (cardinality(plugin_ids) <= 8)
);

alter table public.plugin_chains enable row level security;
drop policy if exists plugin_chains_read on public.plugin_chains;
drop policy if exists plugin_chains_insert on public.plugin_chains;
drop policy if exists plugin_chains_update on public.plugin_chains;
drop policy if exists plugin_chains_delete on public.plugin_chains;
create policy plugin_chains_read on public.plugin_chains for select using (true);
create policy plugin_chains_insert on public.plugin_chains for insert with check (auth.uid() = user_id);
create policy plugin_chains_update on public.plugin_chains for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy plugin_chains_delete on public.plugin_chains for delete using (auth.uid() = user_id);

grant select on public.plugin_chains to anon, authenticated;
grant insert, update, delete on public.plugin_chains to authenticated;

drop policy if exists profiles_read on public.profiles;
drop policy if exists profiles_insert on public.profiles;
drop policy if exists profiles_update on public.profiles;
create policy profiles_read on public.profiles for select using (true);
create policy profiles_insert on public.profiles for insert with check (auth.uid() = id);
create policy profiles_update on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists plugins_read on public.plugins;
drop policy if exists plugins_insert on public.plugins;
drop policy if exists plugins_update on public.plugins;
create policy plugins_read on public.plugins for select using (true);
create policy plugins_insert on public.plugins for insert with check (auth.uid() is not null and created_by = auth.uid());
create policy plugins_update on public.plugins for update using (created_by = auth.uid()) with check (created_by = auth.uid());

drop policy if exists rankings_read on public.rankings;
drop policy if exists rankings_write on public.rankings;
drop policy if exists rankings_update on public.rankings;
drop policy if exists rankings_delete on public.rankings;
create policy rankings_read on public.rankings for select using (true);
create policy rankings_write on public.rankings for insert with check (auth.uid() = user_id);
create policy rankings_update on public.rankings for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy rankings_delete on public.rankings for delete using (auth.uid() = user_id);

drop policy if exists friendships_read on public.friendships;
drop policy if exists friendships_insert on public.friendships;
drop policy if exists friendships_delete on public.friendships;
create policy friendships_read on public.friendships for select using (auth.uid() = user_id or auth.uid() = friend_id);
create policy friendships_insert on public.friendships for insert with check (auth.uid() = user_id);
create policy friendships_delete on public.friendships for delete using (auth.uid() = user_id or auth.uid() = friend_id);

drop policy if exists follows_read on public.follows;
drop policy if exists follows_insert on public.follows;
drop policy if exists follows_delete on public.follows;
create policy follows_read on public.follows for select using (auth.uid() = user_id);
create policy follows_insert on public.follows for insert with check (auth.uid() = user_id);
create policy follows_delete on public.follows for delete using (auth.uid() = user_id);

drop policy if exists notes_read on public.notes;
drop policy if exists notes_insert on public.notes;
drop policy if exists notes_delete on public.notes;
create policy notes_read on public.notes for select using (true);
create policy notes_insert on public.notes for insert with check (auth.uid() = user_id);
create policy notes_delete on public.notes for delete using (auth.uid() = user_id);

drop policy if exists guides_read on public.guides;
drop policy if exists guides_insert on public.guides;
drop policy if exists guides_delete on public.guides;
create policy guides_read on public.guides for select using (true);
create policy guides_insert on public.guides for insert with check (auth.uid() = user_id);
create policy guides_delete on public.guides for delete using (auth.uid() = user_id);

drop policy if exists clips_read on public.clips;
drop policy if exists clips_insert on public.clips;
drop policy if exists clips_delete on public.clips;
create policy clips_read on public.clips for select using (true);
create policy clips_insert on public.clips for insert with check (auth.uid() = user_id);
create policy clips_delete on public.clips for delete using (auth.uid() = user_id);

drop policy if exists gas_read on public.gas;
drop policy if exists gas_insert on public.gas;
drop policy if exists gas_delete on public.gas;
create policy gas_read on public.gas for select using (true);
create policy gas_insert on public.gas for insert with check (auth.uid() = voter_id);
create policy gas_delete on public.gas for delete using (auth.uid() = voter_id and voter_id <> author_id);

drop policy if exists "allow select sounds" on public.sounds;
drop policy if exists "public read sounds" on public.sounds;
drop policy if exists "allow insert sounds" on public.sounds;
drop policy if exists sounds_read on public.sounds;
drop policy if exists sounds_insert on public.sounds;
drop policy if exists sounds_delete on public.sounds;
create policy sounds_read on public.sounds for select using (true);
create policy sounds_insert on public.sounds for insert with check (auth.uid()::text = user_id);
create policy sounds_delete on public.sounds for delete using (auth.uid()::text = user_id);

drop policy if exists "allow select sound_plugins" on public.sound_plugins;
drop policy if exists "public read sound_plugins" on public.sound_plugins;
drop policy if exists "allow insert sound_plugins" on public.sound_plugins;
drop policy if exists sound_plugins_read on public.sound_plugins;
drop policy if exists sound_plugins_insert on public.sound_plugins;
drop policy if exists sound_plugins_delete on public.sound_plugins;
create policy sound_plugins_read on public.sound_plugins for select using (true);
create policy sound_plugins_insert on public.sound_plugins for insert with check (
  exists (
    select 1 from public.sounds
    where sounds.id = sound_id and sounds.user_id = auth.uid()::text
  )
);
create policy sound_plugins_delete on public.sound_plugins for delete using (
  exists (
    select 1 from public.sounds
    where sounds.id = sound_id and sounds.user_id = auth.uid()::text
  )
);

create or replace function public.mirror_friendship()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.friendships (user_id, friend_id)
  values (new.friend_id, new.user_id)
  on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists friendships_mirror on public.friendships;
create trigger friendships_mirror
  after insert on public.friendships
  for each row execute function public.mirror_friendship();

drop function if exists public.search_profiles(text);
create or replace function public.search_profiles(query text)
returns table (id uuid, name text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.name
  from public.profiles p
  where auth.uid() is not null
    and char_length(trim(query)) >= 2
    and p.id <> auth.uid()
    and (
      position(lower(trim(query)) in lower(p.name)) > 0
      or position(lower(trim(query)) in lower(coalesce(p.username, ''))) > 0
      or position(lower(trim(query)) in lower(p.email)) > 0
    )
  order by p.name
  limit 8;
$$;

revoke all on function public.mirror_friendship() from public, anon, authenticated;
revoke all on function public.search_profiles(text) from public, anon;
grant execute on function public.search_profiles(text) to authenticated;

create or replace view public.feed_events
with (security_invoker = true) as
select 'note'::text as kind, id::text as id, user_id, plugin_id, created_at, null::text as title, body
from public.notes
union all
select 'guide', id::text, user_id, plugin_id, created_at, title, body from public.guides
union all
select 'clip', id::text, user_id, plugin_id, created_at, title, null::text from public.clips
union all
select 'ranking', user_id::text || ':' || plugin_id, user_id, plugin_id, ranked_at, null::text, null::text from public.rankings;

grant select on public.feed_events to authenticated;

grant insert, update on table public.profiles to authenticated;

-- Buckets are private. Playback uses a short signed URL from the media-url function.
-- Re-run supabase/security.sql after this file. It is the cutover.

insert into storage.buckets (id, name, public)
values ('clips', 'clips', false)
on conflict (id) do update set public = false;

insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

drop policy if exists "public read sounds" on storage.objects;
drop policy if exists "public upload sounds" on storage.objects;
drop policy if exists "public update sounds" on storage.objects;
drop policy if exists "public delete sounds" on storage.objects;
drop policy if exists sounds_storage_read on storage.objects;
drop policy if exists sounds_storage_write on storage.objects;
drop policy if exists sounds_storage_update on storage.objects;
drop policy if exists sounds_storage_delete on storage.objects;
create policy sounds_storage_write on storage.objects for insert
  with check (
    bucket_id = 'sounds'
    and auth.uid()::text = (storage.foldername(name))[1]
    and name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.(wav|mp3|ogg|oga|flac|m4a|aac|aiff|aif|opus|webm)$')
    and name !~ '\.\.'
  );
create policy sounds_storage_update on storage.objects for update
  using (bucket_id = 'sounds' and auth.uid()::text = (storage.foldername(name))[1]);
create policy sounds_storage_delete on storage.objects for delete
  using (bucket_id = 'sounds' and auth.uid()::text = (storage.foldername(name))[1]);

drop policy if exists clips_storage_read on storage.objects;
drop policy if exists clips_storage_write on storage.objects;
drop policy if exists clips_storage_delete on storage.objects;
create policy clips_storage_write on storage.objects for insert
  with check (
    bucket_id = 'clips'
    and auth.uid()::text = (storage.foldername(name))[1]
    and name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.(mp4|webm|mov)$')
    and name !~ '\.\.'
  );
create policy clips_storage_delete on storage.objects for delete
  using (bucket_id = 'clips' and auth.uid()::text = (storage.foldername(name))[1]);

drop policy if exists avatars_storage_read on storage.objects;
drop policy if exists avatars_storage_write on storage.objects;
drop policy if exists avatars_storage_update on storage.objects;
drop policy if exists avatars_storage_delete on storage.objects;
create policy avatars_storage_read on storage.objects for select using (bucket_id = 'avatars');
create policy avatars_storage_write on storage.objects for insert
  with check (bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]);
create policy avatars_storage_update on storage.objects for update
  using (bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]);
create policy avatars_storage_delete on storage.objects for delete
  using (bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]);

-- Job board. The server is the source of truth. The browser caches it.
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
grant insert, update on public.jobs to authenticated;
grant insert, update on public.job_threads to authenticated;
grant insert on public.job_messages to authenticated;

drop policy if exists jobs_read on public.jobs;
drop policy if exists jobs_insert on public.jobs;
drop policy if exists jobs_update on public.jobs;
create policy jobs_read on public.jobs for select using (true);
create policy jobs_insert on public.jobs for insert with check (auth.uid() = poster_id);
create policy jobs_update on public.jobs for update
  using (auth.uid() = poster_id or auth.uid() = assignee_id or status = 'open')
  with check (auth.uid() = poster_id or auth.uid() = assignee_id);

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
