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
    ) < 3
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
