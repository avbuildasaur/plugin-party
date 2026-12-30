-- Production hygiene. Safe to re-run. Does not delete rows.
-- Guests still read the job board. They cannot read a conversation.
-- If this database has no Plugin Party tables (the preview PGLite), every
-- statement is skipped and the dev server keeps booting.

create or replace function public._hygiene_exec(statement text)
returns void
language plpgsql
as $fn$
begin
  if to_regclass('public.profiles') is null
     or to_regclass('public.jobs') is null
     or to_regclass('public.notes') is null
     or to_regclass('public.job_threads') is null then
    return;
  end if;
  execute statement;
end
$fn$;

select public._hygiene_exec($h1$
-- Production hygiene. Safe to re-run. Does not delete rows.
-- Guests still read the job board. They cannot read a conversation.
-- Profile marks stay in bio. Columns are filled beside them.

alter table public.profiles add column if not exists tip_address text
$h1$);
select public._hygiene_exec($h2$
alter table public.profiles add column if not exists tipping_enabled boolean not null default false
$h2$);
select public._hygiene_exec($h3$
alter table public.profiles add column if not exists joined_at timestamptz
$h3$);
select public._hygiene_exec($h4$
alter table public.profiles add column if not exists payouts jsonb not null default '[]'::jsonb
$h4$);
select public._hygiene_exec($h5$
alter table public.profiles add column if not exists preferred_payout text
$h5$);
select public._hygiene_exec($h6$
create or replace function public.read_profile_marks(
  bio text,
  out joined_at timestamptz,
  out tip_address text,
  out tipping_enabled boolean,
  out payouts jsonb,
  out preferred_payout text
)
language plpgsql
immutable
as $$
declare
  rest text := coalesce(bio, '');
  guard int := 0;
  joined_ms bigint := null;
  addr text := null;
  disabled boolean := false;
  pays_raw text := null;
  padded text;
  decoded jsonb;
  item jsonb;
  method jsonb;
begin
  payouts := '[]'::jsonb;
  tipping_enabled := false;
  while guard < 12 loop
    guard := guard + 1;
    if rest ~ '^\[joined:[0-9]{10,}\]' then
      joined_ms := substring(rest from '^\[joined:([0-9]{10,})\]')::bigint;
      rest := regexp_replace(rest, '^\[joined:[0-9]{10,}\]\n?', '');
    elsif rest ~ '^\[wave:[a-zA-Z0-9]+\]' then
      addr := substring(rest from '^\[wave:([a-zA-Z0-9]+)\]');
      rest := regexp_replace(rest, '^\[wave:[a-zA-Z0-9]+\]\n?', '');
    elsif rest ~ '^\[waveoff\]' then
      disabled := true;
      rest := regexp_replace(rest, '^\[waveoff\]\n?', '');
    elsif rest ~ '^\[pays:[A-Za-z0-9_-]+\]' then
      pays_raw := substring(rest from '^\[pays:([A-Za-z0-9_-]+)\]');
      rest := regexp_replace(rest, '^\[pays:[A-Za-z0-9_-]+\]\n?', '');
    else
      exit;
    end if;
  end loop;

  if joined_ms is not null then
    joined_at := to_timestamp(joined_ms / 1000.0);
  end if;
  tip_address := addr;
  tipping_enabled := addr is not null and not disabled;

  if pays_raw is null or pays_raw = '' then
    return;
  end if;
  begin
    padded := replace(replace(pays_raw, '-', '+'), '_', '/');
    if char_length(padded) % 4 <> 0 then
      padded := padded || repeat('=', 4 - (char_length(padded) % 4));
    end if;
    decoded := convert_from(decode(padded, 'base64'), 'utf8')::jsonb;
    preferred_payout := decoded->>'p';
    if jsonb_typeof(decoded->'m') = 'array' then
      for item in select value from jsonb_array_elements(decoded->'m') loop
        if jsonb_typeof(item) <> 'array' or jsonb_array_length(item) < 4 then
          continue;
        end if;
        if item->>1 not in ('venmo', 'cashapp', 'other') then
          continue;
        end if;
        method := jsonb_build_object('id', item->>0, 'kind', item->>1, 'label', item->>2, 'detail', item->>3);
        payouts := payouts || jsonb_build_array(method);
      end loop;
    end if;
  exception when others then
    payouts := '[]'::jsonb;
    preferred_payout := null;
  end;
end;
$$
$h6$);
select public._hygiene_exec($h7$
revoke all on function public.read_profile_marks(text) from public, anon, authenticated
$h7$);
select public._hygiene_exec($h8$
update public.profiles as profile
set
  tip_address = coalesce(profile.tip_address, marks.tip_address),
  tipping_enabled = case
    when profile.tip_address is not null then profile.tipping_enabled
    when marks.tip_address is not null then marks.tipping_enabled
    else profile.tipping_enabled
  end,
  joined_at = coalesce(profile.joined_at, marks.joined_at),
  payouts = case
    when profile.payouts <> '[]'::jsonb then profile.payouts
    else coalesce(marks.payouts, '[]'::jsonb)
  end,
  preferred_payout = coalesce(nullif(profile.preferred_payout, ''), marks.preferred_payout)
from public.profiles as source
cross join lateral public.read_profile_marks(source.bio) as marks
where profile.id = source.id
$h8$);
select public._hygiene_exec($h9$
revoke select on public.job_threads, public.job_messages from anon
$h9$);
select public._hygiene_exec($h10$
grant select on public.job_threads, public.job_messages to authenticated
$h10$);
select public._hygiene_exec($h11$
drop policy if exists job_threads_read on public.job_threads
$h11$);
select public._hygiene_exec($h12$
create policy job_threads_read on public.job_threads for select to authenticated using (
  auth.uid() = worker_id
  or exists (
    select 1 from public.jobs j
    where j.id = job_id and j.poster_id = auth.uid()
  )
)
$h12$);
select public._hygiene_exec($h13$
drop policy if exists job_messages_read on public.job_messages
$h13$);
select public._hygiene_exec($h14$
create policy job_messages_read on public.job_messages for select to authenticated using (
  exists (
    select 1 from public.job_threads t
    join public.jobs j on j.id = t.job_id
    where t.id = thread_id
      and (t.worker_id = auth.uid() or j.poster_id = auth.uid())
  )
)
$h14$);
select public._hygiene_exec($h15$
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
$$
$h15$);
select public._hygiene_exec($h16$
revoke all on function public.job_text_ok(text) from public
$h16$);
select public._hygiene_exec($h17$
grant execute on function public.job_text_ok(text) to anon, authenticated
$h17$);
select public._hygiene_exec($h18$
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'notes_body_len') then
    -- A note is 2000 characters. Song of the day stores JSON in this column, so it is not cut to 2000.
    alter table public.notes add constraint notes_body_len check (
      (plugin_id = 'song-of-the-day' and char_length(body) <= 8000)
      or (plugin_id <> 'song-of-the-day' and char_length(body) <= 2000)
    ) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'guides_title_len') then
    alter table public.guides add constraint guides_title_len check (char_length(title) <= 120) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'guides_body_len') then
    alter table public.guides add constraint guides_body_len check (char_length(body) <= 2000) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'clips_title_len') then
    alter table public.clips add constraint clips_title_len check (char_length(title) <= 120) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_bio_len') then
    -- Visible bio is 500 characters. The column also still holds the older marks.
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
end $$
$h18$);
select public._hygiene_exec($h19$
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
$$
$h19$);
select public._hygiene_exec($h20$
revoke all on function public.write_allowed(text, int) from public, anon
$h20$);
select public._hygiene_exec($h21$
grant execute on function public.write_allowed(text, int) to authenticated
$h21$);
select public._hygiene_exec($h22$
drop policy if exists notes_insert on public.notes
$h22$);
select public._hygiene_exec($h23$
create policy notes_insert on public.notes for insert to authenticated
  with check (auth.uid() = user_id and public.write_allowed('notes', 30))
$h23$);
select public._hygiene_exec($h24$
drop policy if exists guides_insert on public.guides
$h24$);
select public._hygiene_exec($h25$
create policy guides_insert on public.guides for insert to authenticated
  with check (auth.uid() = user_id and public.write_allowed('guides', 30))
$h25$);
select public._hygiene_exec($h26$
drop policy if exists gas_insert on public.gas
$h26$);
select public._hygiene_exec($h27$
create policy gas_insert on public.gas for insert to authenticated
  with check (auth.uid() = voter_id and public.write_allowed('gas', 30))
$h27$);
select public._hygiene_exec($h28$
drop policy if exists jobs_insert on public.jobs
$h28$);
select public._hygiene_exec($h29$
create policy jobs_insert on public.jobs for insert to authenticated
  with check (auth.uid() = poster_id and public.write_allowed('jobs', 10))
$h29$);
select public._hygiene_exec($h30$
drop policy if exists job_messages_insert on public.job_messages
$h30$);
select public._hygiene_exec($h31$
create policy job_messages_insert on public.job_messages for insert to authenticated
  with check (auth.uid() = author_id and public.write_allowed('job_messages', 30))
$h31$);
drop function if exists public._hygiene_exec(text);
