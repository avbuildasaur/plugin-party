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
