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
alter table public.profiles add column if not exists tip_address text;
alter table public.profiles add column if not exists tipping_enabled boolean not null default false;
alter table public.profiles add column if not exists joined_at timestamptz;
alter table public.profiles add column if not exists payouts jsonb not null default '[]'::jsonb;
alter table public.profiles add column if not exists preferred_payout text;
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

grant select on public.profiles, public.plugins, public.rankings, public.notes, public.guides, public.clips, public.gas, public.sounds, public.sound_plugins to anon, authenticated;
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

create or replace function public.write_allowed(bucket text, cap int)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  n int := 0;
  uid uuid := auth.uid();
begin
  if uid is null then
    return false;
  end if;
  if bucket = 'notes' then
    select count(*) into n from public.notes where user_id = uid and created_at > now() - interval '10 minutes';
  elsif bucket = 'guides' then
    select count(*) into n from public.guides where user_id = uid and created_at > now() - interval '10 minutes';
  elsif bucket = 'gas' then
    select count(*) into n from public.gas where voter_id = uid and created_at > now() - interval '10 minutes';
  elsif bucket = 'jobs' then
    select count(*) into n from public.jobs where poster_id = uid and created_at > now() - interval '10 minutes';
  elsif bucket = 'job_messages' then
    select count(*) into n from public.job_messages where author_id = uid and created_at > now() - interval '10 minutes';
  else
    return false;
  end if;
  return n < cap;
end;
$$;

revoke all on function public.write_allowed(text, int) from public, anon;
grant execute on function public.write_allowed(text, int) to authenticated;

drop policy if exists notes_read on public.notes;
drop policy if exists notes_insert on public.notes;
drop policy if exists notes_delete on public.notes;
create policy notes_read on public.notes for select using (true);
create policy notes_insert on public.notes for insert to authenticated
  with check (auth.uid() = user_id and public.write_allowed('notes', 30));
create policy notes_delete on public.notes for delete using (auth.uid() = user_id);

drop policy if exists guides_read on public.guides;
drop policy if exists guides_insert on public.guides;
drop policy if exists guides_delete on public.guides;
create policy guides_read on public.guides for select using (true);
create policy guides_insert on public.guides for insert to authenticated
  with check (auth.uid() = user_id and public.write_allowed('guides', 30));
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
create policy gas_insert on public.gas for insert to authenticated
  with check (auth.uid() = voter_id and public.write_allowed('gas', 30));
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

grant select on public.feed_events to anon, authenticated;

grant select on table public.profiles to anon, authenticated;
grant insert, update on table public.profiles to authenticated;

insert into storage.buckets (id, name, public)
values ('clips', 'clips', true)
on conflict (id) do nothing;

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
create policy sounds_storage_read on storage.objects for select using (bucket_id = 'sounds');
create policy sounds_storage_write on storage.objects for insert
  with check (bucket_id = 'sounds' and auth.uid()::text = (storage.foldername(name))[1]);
create policy sounds_storage_update on storage.objects for update
  using (bucket_id = 'sounds' and auth.uid()::text = (storage.foldername(name))[1]);
create policy sounds_storage_delete on storage.objects for delete
  using (bucket_id = 'sounds' and auth.uid()::text = (storage.foldername(name))[1]);

drop policy if exists clips_storage_read on storage.objects;
drop policy if exists clips_storage_write on storage.objects;
drop policy if exists clips_storage_delete on storage.objects;
create policy clips_storage_read on storage.objects for select using (bucket_id = 'clips');
create policy clips_storage_write on storage.objects for insert
  with check (bucket_id = 'clips' and auth.uid()::text = (storage.foldername(name))[1]);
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

grant select on public.jobs to anon, authenticated;
revoke select on public.job_threads, public.job_messages from anon;
grant select on public.job_threads, public.job_messages to authenticated;
grant insert, update on public.jobs to authenticated;
grant insert, update on public.job_threads to authenticated;
grant insert on public.job_messages to authenticated;

drop policy if exists jobs_read on public.jobs;
drop policy if exists jobs_insert on public.jobs;
drop policy if exists jobs_update on public.jobs;
create policy jobs_read on public.jobs for select using (true);
create policy jobs_insert on public.jobs for insert to authenticated
  with check (auth.uid() = poster_id and public.write_allowed('jobs', 10));
create policy jobs_update on public.jobs for update
  using (auth.uid() = poster_id or auth.uid() = assignee_id or status = 'open')
  with check (auth.uid() = poster_id or auth.uid() = assignee_id);

drop policy if exists job_threads_read on public.job_threads;
drop policy if exists job_threads_insert on public.job_threads;
drop policy if exists job_threads_update on public.job_threads;
create policy job_threads_read on public.job_threads for select to authenticated using (
  auth.uid() = worker_id
  or exists (
    select 1 from public.jobs where jobs.id = job_id and jobs.poster_id = auth.uid()
  )
);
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
create policy job_messages_read on public.job_messages for select to authenticated using (
  exists (
    select 1 from public.job_threads t
    join public.jobs j on j.id = t.job_id
    where t.id = thread_id
      and (t.worker_id = auth.uid() or j.poster_id = auth.uid())
  )
);
create policy job_messages_insert on public.job_messages for insert to authenticated
  with check (auth.uid() = author_id and public.write_allowed('job_messages', 30));

-- Same caps as migrations/001_hygiene.sql. NOT VALID so a long row already stored still reads.
create or replace function public.job_text_ok(brief text)
returns boolean
language plpgsql
immutable
as $$
declare
  packed jsonb;
begin
  if brief is null then
    return false;
  end if;
  if left(brief, 1) <> '{' then
    return char_length(brief) <= 400;
  end if;
  begin
    packed := brief::jsonb;
  exception when others then
    return char_length(brief) <= 8000;
  end;
  if packed->>'v' is distinct from '1' then
    return char_length(brief) <= 8000;
  end if;
  return char_length(coalesce(packed->>'problem', '')) <= 400
    and char_length(coalesce(packed->>'work', '')) <= 400
    and char_length(coalesce(packed->>'done', '')) <= 400
    and char_length(brief) <= 8000;
end;
$$;

revoke all on function public.job_text_ok(text) from public;
grant execute on function public.job_text_ok(text) to anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'notes_body_len') then
    alter table public.notes add constraint notes_body_len check (
      (plugin_id = 'song-of-the-day' and char_length(body) <= 8000)
      or (plugin_id <> 'song-of-the-day' and char_length(body) <= 1000)
    ) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'guides_title_len') then
    alter table public.guides add constraint guides_title_len check (char_length(title) <= 120) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'guides_body_len') then
    alter table public.guides add constraint guides_body_len check (char_length(body) <= 4000) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'clips_title_len') then
    alter table public.clips add constraint clips_title_len check (char_length(title) <= 120) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_bio_len') then
    -- Visible bio is 500. The column still holds the older marks, so the column cap is wider.
    alter table public.profiles add constraint profiles_bio_len check (char_length(bio) <= 4000) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'job_messages_body_len') then
    alter table public.job_messages add constraint job_messages_body_len check (char_length(body) <= 2000) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'jobs_brief_len') then
    alter table public.jobs add constraint jobs_brief_len check (public.job_text_ok(brief)) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'jobs_length_len') then
    alter table public.jobs add constraint jobs_length_len check (char_length(length) <= 32) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'jobs_worker_address_len') then
    alter table public.jobs add constraint jobs_worker_address_len check (worker_address is null or char_length(worker_address) <= 120) not valid;
  end if;
end $$;

-- The one-time profile backfill from bio marks is in migrations/001_hygiene.sql.
-- Paste that file once in the SQL editor. It is safe to run again.

-- Bell. The owner can read and update their own rows.
-- The actor can insert a row only for someone else.
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in (
    'job_auto_accepted',
    'job_message',
    'job_completed',
    'auto_accept_added',
    'gas',
    'super_fire',
    'plugin_post',
    'pay_waiting',
    'tip_expired',
    'bounty_expired',
    'bounty_paid'
  )),
  actor_id uuid references public.profiles (id) on delete set null,
  target_id text,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_created on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
revoke all on table public.notifications from anon, authenticated;
grant select, update on public.notifications to authenticated;
grant insert on public.notifications to authenticated;

drop policy if exists notifications_read on public.notifications;
create policy notifications_read on public.notifications for select to authenticated using (auth.uid() = user_id);
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
drop policy if exists notifications_insert on public.notifications;
create policy notifications_insert on public.notifications for insert to authenticated
  with check (auth.uid() = actor_id and auth.uid() is distinct from user_id);

create or replace function public.notify_followers(p_plugin text, p_target text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or p_plugin is null or p_plugin = '' then
    return;
  end if;
  insert into public.notifications (user_id, kind, actor_id, target_id)
  select follows.user_id, 'plugin_post', auth.uid(), nullif(p_target, '')
  from public.follows
  where follows.plugin_id = p_plugin
    and follows.user_id <> auth.uid();
end
$$;

revoke all on function public.notify_followers(text, text) from public, anon;
grant execute on function public.notify_followers(text, text) to authenticated;


-- Username tips and job bounties. Idempotent. The same statements are in migrations/004_username_tips.sql.
-- Username tips and job bounty invoices. Safe to re-run.
-- Skipped when this database has no profiles table.

create or replace function public._tips_exec(statement text)
returns void
language plpgsql
as $fn$
begin
  if to_regclass('public.profiles') is null then
    return;
  end if;
  execute statement;
end
$fn$;

select public._tips_exec($t1$
create table if not exists public.standing_invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount_sat integer not null check (amount_sat >= 100 and amount_sat <= 50000),
  invoice text not null check (left(invoice, 4) = 'lnbc'),
  expires_at timestamptz not null,
  consumed boolean not null default false,
  created_at timestamptz not null default now()
)
$t1$);

select public._tips_exec($t2$
create unique index if not exists standing_invoices_one_open
  on public.standing_invoices (user_id, amount_sat)
  where consumed = false
$t2$);

select public._tips_exec($t3$
create table if not exists public.tip_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  amount_sat integer not null check (amount_sat >= 100 and amount_sat <= 50000),
  status text not null default 'waiting' check (status in ('waiting', 'invoice_ready', 'paid', 'expired')),
  invoice text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (requester_id <> recipient_id),
  check (invoice is null or left(invoice, 4) = 'lnbc')
)
$t3$);

select public._tips_exec($t4$
alter table public.standing_invoices enable row level security
$t4$);
select public._tips_exec($t5$
alter table public.tip_requests enable row level security
$t5$);
select public._tips_exec($t6$
revoke all on table public.standing_invoices from anon, authenticated
$t6$);
select public._tips_exec($t7$
revoke all on table public.tip_requests from anon, authenticated
$t7$);
select public._tips_exec($t8$
grant select, insert, delete on public.standing_invoices to authenticated
$t8$);
select public._tips_exec($t9$
grant select, insert, update on public.tip_requests to authenticated
$t9$);

select public._tips_exec($t10$
drop policy if exists standing_invoices_read on public.standing_invoices
$t10$);
select public._tips_exec($t11$
create policy standing_invoices_read on public.standing_invoices for select to authenticated
  using (auth.uid() = user_id)
$t11$);
select public._tips_exec($t12$
drop policy if exists standing_invoices_insert on public.standing_invoices
$t12$);
select public._tips_exec($t13$
create policy standing_invoices_insert on public.standing_invoices for insert to authenticated
  with check (
    auth.uid() = user_id
    and left(invoice, 4) = 'lnbc'
    and expires_at > now()
    and (
      select count(*) from public.standing_invoices existing
      where existing.user_id = auth.uid() and existing.consumed = false and existing.expires_at > now()
    ) < 6
  )
$t13$);
select public._tips_exec($t14$
drop policy if exists standing_invoices_delete on public.standing_invoices
$t14$);
select public._tips_exec($t15$
create policy standing_invoices_delete on public.standing_invoices for delete to authenticated
  using (auth.uid() = user_id)
$t15$);

select public._tips_exec($t16$
drop policy if exists tip_requests_read on public.tip_requests
$t16$);
select public._tips_exec($t17$
create policy tip_requests_read on public.tip_requests for select to authenticated
  using (auth.uid() = requester_id or auth.uid() = recipient_id)
$t17$);
select public._tips_exec($t18$
drop policy if exists tip_requests_insert on public.tip_requests
$t18$);
select public._tips_exec($t19$
create policy tip_requests_insert on public.tip_requests for insert to authenticated
  with check (
    auth.uid() = requester_id
    and requester_id <> recipient_id
    and status = 'waiting'
    and invoice is null
    and expires_at > now()
    and expires_at <= now() + interval '11 minutes'
  )
$t19$);
select public._tips_exec($t20$
drop policy if exists tip_requests_update on public.tip_requests
$t20$);
select public._tips_exec($t21$
create policy tip_requests_update on public.tip_requests for update to authenticated
  using (auth.uid() = requester_id or auth.uid() = recipient_id)
  with check (auth.uid() = requester_id or auth.uid() = recipient_id)
$t21$);

select public._tips_exec($t22$
create or replace function public.tip_requests_guard()
returns trigger
language plpgsql
security invoker
set search_path = public
as $body$
begin
  if new.requester_id is distinct from old.requester_id
     or new.recipient_id is distinct from old.recipient_id
     or new.amount_sat is distinct from old.amount_sat
     or new.expires_at is distinct from old.expires_at
     or new.id is distinct from old.id
  then
    raise exception 'tip request is frozen';
  end if;
  if auth.uid() = old.recipient_id then
    if old.status <> 'waiting' or new.status <> 'invoice_ready' or old.expires_at <= now() then
      raise exception 'recipient can only ready a waiting request';
    end if;
    if new.invoice is null or left(new.invoice, 4) <> 'lnbc' then
      raise exception 'mainnet invoice required';
    end if;
    return new;
  end if;
  if auth.uid() = old.requester_id then
    if new.invoice is distinct from old.invoice then
      raise exception 'sender cannot change the invoice';
    end if;
    if new.status = 'paid' and old.status = 'invoice_ready' then
      return new;
    end if;
    if new.status = 'expired' and old.status in ('waiting', 'invoice_ready') then
      return new;
    end if;
    raise exception 'sender cannot set that status';
  end if;
  raise exception 'not a party';
end
$body$
$t22$);

select public._tips_exec($t23$
drop trigger if exists tip_requests_guard on public.tip_requests
$t23$);
select public._tips_exec($t24$
create trigger tip_requests_guard
  before update on public.tip_requests
  for each row execute function public.tip_requests_guard()
$t24$);

select public._tips_exec($t25$
create or replace function public.peek_standing_invoice(p_user uuid, p_amount int)
returns text
language plpgsql
security definer
set search_path = public
as $body$
declare
  found text;
begin
  if auth.uid() is null or p_amount < 100 or p_amount > 50000 then
    return null;
  end if;
  select invoice into found
  from public.standing_invoices
  where user_id = p_user
    and amount_sat = p_amount
    and consumed = false
    and expires_at > now()
    and left(invoice, 4) = 'lnbc'
  order by expires_at desc
  limit 1;
  return found;
end
$body$
$t25$);

select public._tips_exec($t26$
create or replace function public.claim_standing_invoice(p_user uuid, p_amount int, p_invoice text)
returns boolean
language plpgsql
security definer
set search_path = public
as $body$
declare
  claimed uuid;
begin
  if auth.uid() is null or p_amount < 100 or p_amount > 50000 or p_invoice is null or left(p_invoice, 4) <> 'lnbc' then
    return false;
  end if;
  update public.standing_invoices
    set consumed = true
    where id = (
      select id from public.standing_invoices
      where user_id = p_user
        and amount_sat = p_amount
        and invoice = p_invoice
        and consumed = false
        and expires_at > now()
      limit 1
      for update skip locked
    )
    returning id into claimed;
  return claimed is not null;
end
$body$
$t26$);

select public._tips_exec($t27$
revoke all on function public.peek_standing_invoice(uuid, int) from public, anon
$t27$);
select public._tips_exec($t28$
revoke all on function public.claim_standing_invoice(uuid, int, text) from public, anon
$t28$);
select public._tips_exec($t29$
grant execute on function public.peek_standing_invoice(uuid, int) to authenticated
$t29$);
select public._tips_exec($t30$
grant execute on function public.claim_standing_invoice(uuid, int, text) to authenticated
$t30$);

-- Bounty invoices need the jobs table. Skip that half when jobs are absent.
create or replace function public._tips_exec(statement text)
returns void
language plpgsql
as $fn$
begin
  if to_regclass('public.profiles') is null or to_regclass('public.jobs') is null or to_regclass('public.job_threads') is null then
    return;
  end if;
  execute statement;
end
$fn$;

select public._tips_exec($b1$
create table if not exists public.bounty_invoices (
  id uuid primary key default gen_random_uuid(),
  job_id text not null references public.jobs (id) on delete cascade,
  thread_id text not null references public.job_threads (id) on delete cascade,
  worker_id uuid not null references public.profiles (id) on delete cascade,
  amount_sat integer not null check (amount_sat >= 100 and amount_sat <= 50000),
  invoice text not null check (left(invoice, 4) = 'lnbc'),
  expires_at timestamptz not null,
  consumed boolean not null default false,
  created_at timestamptz not null default now()
)
$b1$);

select public._tips_exec($b2$
create unique index if not exists bounty_invoices_one_open
  on public.bounty_invoices (thread_id)
  where consumed = false
$b2$);

select public._tips_exec($b3$
alter table public.bounty_invoices enable row level security
$b3$);
select public._tips_exec($b4$
revoke all on table public.bounty_invoices from anon, authenticated
$b4$);
select public._tips_exec($b5$
grant select, insert, delete on public.bounty_invoices to authenticated
$b5$);
select public._tips_exec($b6$
drop policy if exists bounty_invoices_read on public.bounty_invoices
$b6$);
select public._tips_exec($b7$
create policy bounty_invoices_read on public.bounty_invoices for select to authenticated
  using (auth.uid() = worker_id)
$b7$);
select public._tips_exec($b8$
drop policy if exists bounty_invoices_insert on public.bounty_invoices
$b8$);
select public._tips_exec($b9$
create policy bounty_invoices_insert on public.bounty_invoices for insert to authenticated
  with check (
    auth.uid() = worker_id
    and left(invoice, 4) = 'lnbc'
    and expires_at > now()
    and exists (
      select 1 from public.job_threads
      where job_threads.id = thread_id
        and job_threads.job_id = job_id
        and job_threads.worker_id = auth.uid()
        and job_threads.status = 'accepted'
    )
  )
$b9$);
select public._tips_exec($b10$
drop policy if exists bounty_invoices_delete on public.bounty_invoices
$b10$);
select public._tips_exec($b11$
create policy bounty_invoices_delete on public.bounty_invoices for delete to authenticated
  using (auth.uid() = worker_id)
$b11$);

select public._tips_exec($b12$
create or replace function public.peek_bounty_invoice(p_job text, p_amount int)
returns text
language plpgsql
security definer
set search_path = public
as $body$
declare
  found text;
begin
  if auth.uid() is null or p_amount < 100 or p_amount > 50000 then
    return null;
  end if;
  if not exists (
    select 1 from public.jobs
    where id = p_job and poster_id = auth.uid() and bounty_sats = p_amount
  ) then
    return null;
  end if;
  select invoice into found
  from public.bounty_invoices
  where job_id = p_job
    and amount_sat = p_amount
    and consumed = false
    and expires_at > now()
    and left(invoice, 4) = 'lnbc'
  order by expires_at desc
  limit 1;
  return found;
end
$body$
$b12$);

select public._tips_exec($b13$
create or replace function public.claim_bounty_invoice(p_job text, p_amount int, p_invoice text)
returns boolean
language plpgsql
security definer
set search_path = public
as $body$
declare
  claimed uuid;
begin
  if auth.uid() is null or p_amount < 100 or p_amount > 50000 or p_invoice is null or left(p_invoice, 4) <> 'lnbc' then
    return false;
  end if;
  if not exists (
    select 1 from public.jobs
    where id = p_job and poster_id = auth.uid() and bounty_sats = p_amount
  ) then
    return false;
  end if;
  update public.bounty_invoices
    set consumed = true
    where id = (
      select id from public.bounty_invoices
      where job_id = p_job
        and amount_sat = p_amount
        and invoice = p_invoice
        and consumed = false
        and expires_at > now()
      limit 1
      for update skip locked
    )
    returning id into claimed;
  return claimed is not null;
end
$body$
$b13$);

select public._tips_exec($b14$
revoke all on function public.peek_bounty_invoice(text, int) from public, anon
$b14$);
select public._tips_exec($b15$
revoke all on function public.claim_bounty_invoice(text, int, text) from public, anon
$b15$);
select public._tips_exec($b16$
grant execute on function public.peek_bounty_invoice(text, int) to authenticated
$b16$);
select public._tips_exec($b17$
grant execute on function public.claim_bounty_invoice(text, int, text) to authenticated
$b17$);

drop function if exists public._tips_exec(text);


-- Tip invoice locks. The same statements are in migrations/005_tip_locks.sql.

-- Pin tip invoices to the wallet that created them, and stop a stranger from burning one.
-- Safe to re-run. Skipped when this database has no profiles table.

create or replace function public._tips_exec(statement text)
returns void
language plpgsql
as $fn$
begin
  if to_regclass('public.profiles') is null then
    return;
  end if;
  execute statement;
end
$fn$;

select public._tips_exec($k1$
alter table public.profiles add column if not exists pay_pubkey text
$k1$);

select public._tips_exec($k2$
alter table public.profiles drop constraint if exists profiles_pay_pubkey_fmt
$k2$);
select public._tips_exec($k3$
alter table public.profiles add constraint profiles_pay_pubkey_fmt
  check (pay_pubkey is null or pay_pubkey ~ '^[0-9a-f]{64}$')
$k3$);
select public._tips_exec($k4$
create unique index if not exists profiles_pay_pubkey
  on public.profiles (pay_pubkey)
  where pay_pubkey is not null
$k4$);

select public._tips_exec($k5$
create or replace function public.profiles_pay_pubkey_guard()
returns trigger
language plpgsql
set search_path = public
as $body$
begin
  if tg_op = 'INSERT' then
    if new.pay_pubkey is not null and current_setting('tips.pay_key_write', true) is distinct from 'on' then
      raise exception 'pay key is locked';
    end if;
    return new;
  end if;
  if new.pay_pubkey is distinct from old.pay_pubkey
     and current_setting('tips.pay_key_write', true) is distinct from 'on' then
    raise exception 'pay key is locked';
  end if;
  return new;
end
$body$
$k5$);

select public._tips_exec($k6$
drop trigger if exists profiles_pay_pubkey_guard on public.profiles
$k6$);
select public._tips_exec($k7$
create trigger profiles_pay_pubkey_guard
  before insert or update on public.profiles
  for each row execute function public.profiles_pay_pubkey_guard()
$k7$);

select public._tips_exec($k8$
create or replace function public.set_pay_pubkey(p_key text)
returns boolean
language plpgsql
security definer
set search_path = public
as $body$
declare
  current_key text;
begin
  if auth.uid() is null or p_key is null or p_key !~ '^[0-9a-f]{64}$' then
    return false;
  end if;
  select pay_pubkey into current_key from public.profiles where id = auth.uid();
  if not found then
    return false;
  end if;
  if current_key is not null then
    return current_key = p_key;
  end if;
  perform set_config('tips.pay_key_write', 'on', true);
  update public.profiles
    set pay_pubkey = p_key
    where id = auth.uid() and pay_pubkey is null;
  if found then
    return true;
  end if;
  select pay_pubkey into current_key from public.profiles where id = auth.uid();
  return current_key is not distinct from p_key;
end
$body$
$k8$);

select public._tips_exec($k9$
revoke all on function public.set_pay_pubkey(text) from public, anon
$k9$);
select public._tips_exec($k10$
grant execute on function public.set_pay_pubkey(text) to authenticated
$k10$);

select public._tips_exec($k11$
alter table public.standing_invoices add column if not exists invoice_sig text
$k11$);
select public._tips_exec($k12$
alter table public.standing_invoices add column if not exists held_by uuid
$k12$);
select public._tips_exec($k13$
alter table public.standing_invoices add column if not exists held_until timestamptz
$k13$);
select public._tips_exec($k14$
alter table public.standing_invoices drop constraint if exists standing_invoices_sig_fmt
$k14$);
select public._tips_exec($k15$
alter table public.standing_invoices add constraint standing_invoices_sig_fmt
  check (invoice_sig is null or invoice_sig ~ '^[0-9a-f]{128}$')
$k15$);

select public._tips_exec($k16$
alter table public.tip_requests add column if not exists invoice_sig text
$k16$);
select public._tips_exec($k17$
alter table public.tip_requests drop constraint if exists tip_requests_sig_fmt
$k17$);
select public._tips_exec($k18$
alter table public.tip_requests add constraint tip_requests_sig_fmt
  check (invoice_sig is null or invoice_sig ~ '^[0-9a-f]{128}$')
$k18$);

select public._tips_exec($k19$
create table if not exists public.standing_holds (
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  caller_id uuid not null references public.profiles (id) on delete cascade,
  held_at timestamptz not null default now(),
  primary key (recipient_id, caller_id)
)
$k19$);
select public._tips_exec($k20$
alter table public.standing_holds enable row level security
$k20$);
select public._tips_exec($k21$
revoke all on table public.standing_holds from anon, authenticated
$k21$);

select public._tips_exec($k22$
drop policy if exists standing_invoices_insert on public.standing_invoices
$k22$);
select public._tips_exec($k23$
create policy standing_invoices_insert on public.standing_invoices for insert to authenticated
  with check (
    auth.uid() = user_id
    and left(invoice, 4) = 'lnbc'
    and invoice_sig ~ '^[0-9a-f]{128}$'
    and expires_at > now()
    and (
      select count(*) from public.standing_invoices existing
      where existing.user_id = auth.uid() and existing.consumed = false and existing.expires_at > now()
    ) < 6
  )
$k23$);

select public._tips_exec($k24$
create or replace function public.tip_requests_guard()
returns trigger
language plpgsql
set search_path = public
as $body$
begin
  if new.requester_id is distinct from old.requester_id
     or new.recipient_id is distinct from old.recipient_id
     or new.amount_sat is distinct from old.amount_sat
     or new.expires_at is distinct from old.expires_at
     or new.id is distinct from old.id
  then
    raise exception 'tip request is frozen';
  end if;
  if auth.uid() = old.recipient_id then
    if old.status <> 'waiting' or new.status <> 'invoice_ready' or old.expires_at <= now() then
      raise exception 'recipient can only ready a waiting request';
    end if;
    if new.invoice is null or left(new.invoice, 4) <> 'lnbc' or new.invoice_sig !~ '^[0-9a-f]{128}$' then
      raise exception 'signed mainnet invoice required';
    end if;
    return new;
  end if;
  if auth.uid() = old.requester_id then
    if new.invoice is distinct from old.invoice or new.invoice_sig is distinct from old.invoice_sig then
      raise exception 'sender cannot change the invoice';
    end if;
    if new.status = 'paid' and old.status = 'invoice_ready' then
      return new;
    end if;
    if new.status = 'expired' and old.status in ('waiting', 'invoice_ready') then
      return new;
    end if;
    raise exception 'sender cannot set that status';
  end if;
  raise exception 'not a party';
end
$body$
$k24$);

select public._tips_exec($k25$
drop function if exists public.peek_standing_invoice(uuid, int)
$k25$);
select public._tips_exec($k26$
create function public.peek_standing_invoice(p_user uuid, p_amount int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $body$
declare
  found_id uuid;
  already_held boolean;
  last_hold timestamptz;
  found_invoice text;
  found_sig text;
begin
  if auth.uid() is null or p_amount < 100 or p_amount > 50000 then
    return null;
  end if;
  select id, coalesce(held_by = auth.uid() and held_until > now(), false)
    into found_id, already_held
  from public.standing_invoices
  where user_id = p_user
    and amount_sat = p_amount
    and consumed = false
    and expires_at > now()
    and left(invoice, 4) = 'lnbc'
    and invoice_sig ~ '^[0-9a-f]{128}$'
    and (held_until is null or held_until <= now() or held_by = auth.uid())
  order by expires_at desc
  limit 1
  for update skip locked;
  if found_id is null then
    return null;
  end if;
  if already_held then
    select invoice, invoice_sig into found_invoice, found_sig
    from public.standing_invoices
    where id = found_id;
    return jsonb_build_object('invoice', found_invoice, 'sig', found_sig);
  end if;
  select held_at into last_hold
  from public.standing_holds
  where recipient_id = p_user and caller_id = auth.uid();
  if last_hold is not null and last_hold > now() - interval '10 minutes' then
    return null;
  end if;
  insert into public.standing_holds (recipient_id, caller_id, held_at)
  values (p_user, auth.uid(), now())
  on conflict (recipient_id, caller_id) do update set held_at = excluded.held_at;
  update public.standing_invoices
    set held_by = auth.uid(),
        held_until = now() + interval '3 minutes'
    where id = found_id
    returning invoice, invoice_sig into found_invoice, found_sig;
  return jsonb_build_object('invoice', found_invoice, 'sig', found_sig);
end
$body$
$k26$);

select public._tips_exec($k27$
create or replace function public.claim_standing_invoice(p_user uuid, p_amount int, p_invoice text)
returns boolean
language plpgsql
security definer
set search_path = public
as $body$
declare
  claimed uuid;
begin
  if auth.uid() is null or auth.uid() is distinct from p_user then
    return false;
  end if;
  if p_amount < 100 or p_amount > 50000 or p_invoice is null or left(p_invoice, 4) <> 'lnbc' then
    return false;
  end if;
  update public.standing_invoices
    set consumed = true
    where user_id = auth.uid()
      and amount_sat = p_amount
      and invoice = p_invoice
      and consumed = false
    returning id into claimed;
  return claimed is not null;
end
$body$
$k27$);

select public._tips_exec($k28$
create or replace function public.standing_hold_open(p_user uuid, p_amount int, p_invoice text)
returns boolean
language plpgsql
security definer
set search_path = public
as $body$
begin
  if auth.uid() is null or p_invoice is null then
    return false;
  end if;
  return exists (
    select 1 from public.standing_invoices
    where user_id = p_user
      and amount_sat = p_amount
      and invoice = p_invoice
      and consumed = false
      and expires_at > now()
      and held_by = auth.uid()
      and held_until > now()
  );
end
$body$
$k28$);

select public._tips_exec($k29$
revoke all on function public.peek_standing_invoice(uuid, int) from public, anon
$k29$);
select public._tips_exec($k30$
revoke all on function public.claim_standing_invoice(uuid, int, text) from public, anon
$k30$);
select public._tips_exec($k31$
revoke all on function public.standing_hold_open(uuid, int, text) from public, anon
$k31$);
select public._tips_exec($k32$
grant execute on function public.peek_standing_invoice(uuid, int) to authenticated
$k32$);
select public._tips_exec($k33$
grant execute on function public.claim_standing_invoice(uuid, int, text) to authenticated
$k33$);
select public._tips_exec($k34$
grant execute on function public.standing_hold_open(uuid, int, text) to authenticated
$k34$);

create or replace function public._tips_exec(statement text)
returns void
language plpgsql
as $fn$
begin
  if to_regclass('public.profiles') is null or to_regclass('public.bounty_invoices') is null then
    return;
  end if;
  execute statement;
end
$fn$;

select public._tips_exec($b1$
alter table public.bounty_invoices add column if not exists invoice_sig text
$b1$);
select public._tips_exec($b2$
alter table public.bounty_invoices drop constraint if exists bounty_invoices_sig_fmt
$b2$);
select public._tips_exec($b3$
alter table public.bounty_invoices add constraint bounty_invoices_sig_fmt
  check (invoice_sig is null or invoice_sig ~ '^[0-9a-f]{128}$')
$b3$);
select public._tips_exec($b4$
drop policy if exists bounty_invoices_insert on public.bounty_invoices
$b4$);
select public._tips_exec($b5$
create policy bounty_invoices_insert on public.bounty_invoices for insert to authenticated
  with check (
    auth.uid() = worker_id
    and left(invoice, 4) = 'lnbc'
    and invoice_sig ~ '^[0-9a-f]{128}$'
    and expires_at > now()
    and exists (
      select 1 from public.job_threads
      where job_threads.id = thread_id
        and job_threads.job_id = job_id
        and job_threads.worker_id = auth.uid()
        and job_threads.status = 'accepted'
    )
  )
$b5$);
select public._tips_exec($b6$
drop function if exists public.peek_bounty_invoice(text, int)
$b6$);
select public._tips_exec($b7$
create function public.peek_bounty_invoice(p_job text, p_amount int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $body$
declare
  found_invoice text;
  found_sig text;
begin
  if auth.uid() is null or p_amount < 100 or p_amount > 50000 then
    return null;
  end if;
  if not exists (
    select 1 from public.jobs
    where id = p_job and poster_id = auth.uid() and bounty_sats = p_amount
  ) then
    return null;
  end if;
  select invoice, invoice_sig into found_invoice, found_sig
  from public.bounty_invoices
  where job_id = p_job
    and amount_sat = p_amount
    and consumed = false
    and expires_at > now()
    and left(invoice, 4) = 'lnbc'
    and invoice_sig ~ '^[0-9a-f]{128}$'
  order by expires_at desc
  limit 1;
  if found_invoice is null then
    return null;
  end if;
  return jsonb_build_object('invoice', found_invoice, 'sig', found_sig);
end
$body$
$b7$);
select public._tips_exec($b8$
revoke all on function public.peek_bounty_invoice(text, int) from public, anon
$b8$);
select public._tips_exec($b9$
grant execute on function public.peek_bounty_invoice(text, int) to authenticated
$b9$);

drop function if exists public._tips_exec(text);

-- The account remembers that a wallet exists. It does not store the seed.
create or replace function public._tips_exec(statement text)
returns void
language plpgsql
as $fn$
begin
  if to_regclass('public.profiles') is null then
    return;
  end if;
  execute statement;
end
$fn$;

select public._tips_exec($w1$
alter table public.profiles add column if not exists has_wallet boolean not null default false
$w1$);

select public._tips_exec($w2$
update public.profiles
set has_wallet = true
where has_wallet = false
  and (
    (tip_address is not null and btrim(tip_address) <> '')
    or pay_pubkey is not null
  )
$w2$);

select public._tips_exec($w3$
create or replace function public.profiles_has_wallet_guard()
returns trigger
language plpgsql
set search_path = public
as $body$
begin
  if tg_op = 'UPDATE' and old.has_wallet and not new.has_wallet then
    new.has_wallet := true;
  end if;
  return new;
end
$body$
$w3$);

select public._tips_exec($w4$
drop trigger if exists profiles_has_wallet_guard on public.profiles
$w4$);

select public._tips_exec($w5$
create trigger profiles_has_wallet_guard
  before update on public.profiles
  for each row execute function public.profiles_has_wallet_guard()
$w5$);

drop function if exists public._tips_exec(text);

