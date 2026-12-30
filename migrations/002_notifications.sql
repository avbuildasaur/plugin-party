-- In-app notifications. Safe to re-run. Does not delete rows.
-- If this database has no profiles table, every change is skipped.

create or replace function public._notifications_exec(statement text)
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

select public._notifications_exec($n1$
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
    'plugin_post'
  )),
  actor_id uuid references public.profiles (id) on delete set null,
  target_id text,
  read boolean not null default false,
  created_at timestamptz not null default now()
)
$n1$);

select public._notifications_exec($n2$
create index if not exists notifications_user_created on public.notifications (user_id, created_at desc)
$n2$);

select public._notifications_exec($n3$
alter table public.notifications enable row level security
$n3$);

select public._notifications_exec($n4$
revoke all on table public.notifications from anon, authenticated
$n4$);

select public._notifications_exec($n5$
grant select, update on public.notifications to authenticated
$n5$);

select public._notifications_exec($n6$
grant insert on public.notifications to authenticated
$n6$);

select public._notifications_exec($n7$
drop policy if exists notifications_read on public.notifications
$n7$);

select public._notifications_exec($n8$
create policy notifications_read on public.notifications for select to authenticated using (auth.uid() = user_id)
$n8$);

select public._notifications_exec($n9$
drop policy if exists notifications_update on public.notifications
$n9$);

select public._notifications_exec($n10$
create policy notifications_update on public.notifications for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id)
$n10$);

select public._notifications_exec($n11$
drop policy if exists notifications_insert on public.notifications
$n11$);

select public._notifications_exec($n12$
create policy notifications_insert on public.notifications for insert to authenticated
  with check (auth.uid() = actor_id and auth.uid() is distinct from user_id)
$n12$);

select public._notifications_exec($n13$
create or replace function public.notify_followers(p_plugin text, p_target text)
returns void
language plpgsql
security definer
set search_path = public
as $body$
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
$body$
$n13$);

select public._notifications_exec($n14$
revoke all on function public.notify_followers(text, text) from public, anon
$n14$);

select public._notifications_exec($n15$
grant execute on function public.notify_followers(text, text) to authenticated
$n15$);

drop function if exists public._notifications_exec(text);
