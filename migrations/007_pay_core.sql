-- On-demand payments. A tip jar and a job payout stay. An invoice does not.
-- Safe to re-run. Skipped when this database has no profiles table.
-- Payments stay closed until pay_config.enabled is turned on, or both accounts are on the allowlist.

create or replace function public._pay_exec(statement text)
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

select public._pay_exec($h$
alter table public.profiles add column if not exists handle text
$h$);

select public._pay_exec($hidx$
create unique index if not exists profiles_handle_lower on public.profiles (lower(handle))
$hidx$);

select public._pay_exec($hfill$
update public.profiles as target
set handle = picked.handle
from (
  select id, lower(username) as handle,
    row_number() over (partition by lower(username) order by created_at nulls last, id) as n
  from public.profiles
  where handle is null
    and username is not null
    and lower(username) ~ '^[a-z0-9][a-z0-9._]{2,23}$'
    and lower(username) not in ('admin', 'support', 'pluginparty', 'wallet')
) as picked
where target.id = picked.id
  and picked.n = 1
  and not exists (
    select 1 from public.profiles existing
    where existing.handle is not null and lower(existing.handle) = picked.handle
  )
$hfill$);

select public._pay_exec($cfg$
create table if not exists public.pay_config (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  allowlist uuid[] not null default '{}',
  network text not null default 'mainnet',
  min_sat integer not null default 1000,
  max_sat integer not null default 50000,
  answer_seconds integer not null default 20,
  online_seconds integer not null default 90,
  max_open_per_payee integer not null default 8,
  max_per_payee_30d integer not null default 600
)
$cfg$);

select public._pay_exec($cfgrow$
insert into public.pay_config (id) values (true) on conflict (id) do nothing
$cfgrow$);

select public._pay_exec($links$
create table if not exists public.wallet_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  identity_pubkey text,
  device_pubkey text,
  status text not null default 'active' check (status in ('active', 'pending', 'revoked')),
  activates_at timestamptz,
  seen_at timestamptz,
  accepting boolean not null default false,
  created_at timestamptz not null default now()
)
$links$);

select public._pay_exec($linkidx$
create unique index if not exists wallet_links_one_active on public.wallet_links (user_id) where status = 'active'
$linkidx$);

select public._pay_exec($jars$
create table if not exists public.tip_jars (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  usd_cents integer not null check (usd_cents > 0 and usd_cents <= 100000),
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
)
$jars$);

select public._pay_exec($pays$
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('tip', 'direct', 'job')),
  payer_id uuid not null references public.profiles (id) on delete cascade,
  payee_id uuid not null references public.profiles (id) on delete cascade,
  payee_link_id uuid references public.wallet_links (id),
  job_id text,
  usd_cents integer,
  amount_sat integer not null,
  usd_per_btc numeric,
  idempotency_key text not null,
  state text not null check (state in (
    'requested', 'invoiced', 'sending', 'pending', 'settled',
    'declined', 'cancelled', 'failed', 'refunded', 'unknown', 'duplicate'
  )),
  invoice text,
  payment_hash text,
  signature text,
  invoice_expires_at timestamptz,
  fee_sat integer,
  failure_code text,
  proof text,
  settled_by text check (settled_by is null or settled_by in ('preimage', 'payee')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (payer_id, idempotency_key)
)
$pays$);

select public._pay_exec($payhash$
create unique index if not exists payments_hash on public.payments (payment_hash) where payment_hash is not null and state <> 'duplicate'
$payhash$);

select public._pay_exec($rls$
alter table public.pay_config enable row level security
$rls$);
select public._pay_exec($rls2$
alter table public.wallet_links enable row level security
$rls2$);
select public._pay_exec($rls3$
alter table public.tip_jars enable row level security
$rls3$);
select public._pay_exec($rls4$
alter table public.payments enable row level security
$rls4$);

select public._pay_exec($grant$
revoke all on table public.pay_config, public.wallet_links, public.tip_jars, public.payments from anon, authenticated
$grant$);

select public._pay_exec($read$
drop policy if exists payments_read on public.payments
$read$);
select public._pay_exec($read2$
create policy payments_read on public.payments for select to authenticated
  using (auth.uid() = payer_id or auth.uid() = payee_id)
$read2$);

select public._pay_exec($jarread$
drop policy if exists tip_jars_read on public.tip_jars
$jarread$);
select public._pay_exec($jarread2$
create policy tip_jars_read on public.tip_jars for select to authenticated using (true)
$jarread2$);
select public._pay_exec($jargrant$
grant select on public.tip_jars to anon, authenticated
$jargrant$);
select public._pay_exec($paygrant$
grant select on public.payments to authenticated
$paygrant$);

select public._pay_exec($fns$
create or replace function public.set_tip_jar(p_cents integer, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = public
as $body$
begin
  if auth.uid() is null or p_cents is null or p_cents <= 0 then
    raise exception 'amount';
  end if;
  if not exists (select 1 from public.wallet_links where user_id = auth.uid() and status = 'active') then
    raise exception 'not_allowed';
  end if;
  insert into public.tip_jars (user_id, usd_cents, enabled, updated_at)
  values (auth.uid(), p_cents, coalesce(p_enabled, true), now())
  on conflict (user_id) do update
    set usd_cents = excluded.usd_cents, enabled = excluded.enabled, updated_at = now();
end
$body$
$fns$);

select public._pay_exec($beat$
create or replace function public.wallet_heartbeat(p_accepting boolean)
returns void
language plpgsql
security definer
set search_path = public
as $body$
begin
  if auth.uid() is null then
    return;
  end if;
  update public.wallet_links
  set seen_at = now(), accepting = coalesce(p_accepting, false)
  where user_id = auth.uid() and status = 'active';
end
$body$
$beat$);

select public._pay_exec($off$
create or replace function public.wallet_offline()
returns void
language plpgsql
security definer
set search_path = public
as $body$
begin
  if auth.uid() is null then
    return;
  end if;
  update public.wallet_links set accepting = false where user_id = auth.uid() and status = 'active';
end
$body$
$off$);

select public._pay_exec($req$
create or replace function public.request_payment(
  p_kind text,
  p_payee uuid,
  p_job text,
  p_cents integer,
  p_sats integer,
  p_price numeric,
  p_key text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $body$
declare
  cfg public.pay_config;
  existing uuid;
  link_id uuid;
  jar_cents integer;
  jar_on boolean;
  online boolean;
  open_count integer;
  month_count integer;
begin
  if auth.uid() is null or p_payee is null or p_key is null or length(p_key) < 8 or length(p_key) > 80 then
    raise exception 'not_allowed';
  end if;
  if auth.uid() = p_payee then
    raise exception 'self';
  end if;
  if p_kind not in ('tip', 'direct', 'job') then
    raise exception 'not_allowed';
  end if;
  select * into cfg from public.pay_config where id;
  if cfg.id is null then
    raise exception 'not_allowed';
  end if;
  if not cfg.enabled and not (auth.uid() = any(cfg.allowlist) and p_payee = any(cfg.allowlist)) then
    raise exception 'not_allowed';
  end if;
  select id into existing from public.payments where payer_id = auth.uid() and idempotency_key = p_key;
  if existing is not null then
    return existing;
  end if;
  select id into link_id from public.wallet_links
  where user_id = p_payee and status = 'active'
  order by created_at desc limit 1;
  if link_id is null then
    raise exception 'payee_away';
  end if;
  if p_kind = 'tip' then
    select usd_cents, enabled into jar_cents, jar_on from public.tip_jars where user_id = p_payee;
    if jar_on is not true or jar_cents is distinct from p_cents then
      raise exception 'jar';
    end if;
  end if;
  if p_sats < cfg.min_sat or p_sats > cfg.max_sat then
    raise exception 'amount';
  end if;
  select accepting and seen_at > now() - make_interval(secs => cfg.online_seconds)
    into online
  from public.wallet_links where id = link_id;
  if online is not true then
    raise exception 'payee_away';
  end if;
  select count(*) into open_count from public.payments
  where payee_id = p_payee and state in ('requested', 'invoiced') and created_at > now() - interval '1 hour';
  if open_count >= case when p_kind = 'job' then cfg.max_open_per_payee else cfg.max_open_per_payee - 2 end then
    raise exception 'budget';
  end if;
  select count(*) into month_count from public.payments
  where payee_id = p_payee and created_at > now() - interval '30 days';
  if month_count >= cfg.max_per_payee_30d or (month_count >= 450 and p_kind <> 'job') then
    raise exception 'budget';
  end if;
  if p_kind <> 'job' and (
    select count(*) from public.payments
    where payer_id = auth.uid() and kind <> 'job' and created_at > now() - interval '1 hour'
  ) >= 10 then
    raise exception 'budget';
  end if;
  insert into public.payments (
    kind, payer_id, payee_id, payee_link_id, job_id, usd_cents, amount_sat, usd_per_btc, idempotency_key, state
  ) values (
    p_kind, auth.uid(), p_payee, link_id, nullif(p_job, ''), p_cents, p_sats, p_price, p_key, 'requested'
  )
  returning id into existing;
  return existing;
end
$body$
$req$);

select public._pay_exec($grants$
revoke all on function public.set_tip_jar(integer, boolean) from public, anon
$grants$);
select public._pay_exec($grants2$
grant execute on function public.set_tip_jar(integer, boolean) to authenticated
$grants2$);
select public._pay_exec($grants3$
revoke all on function public.wallet_heartbeat(boolean) from public, anon
$grants3$);
select public._pay_exec($grants4$
grant execute on function public.wallet_heartbeat(boolean) to authenticated
$grants4$);
select public._pay_exec($grants5$
revoke all on function public.wallet_offline() from public, anon
$grants5$);
select public._pay_exec($grants6$
grant execute on function public.wallet_offline() to authenticated
$grants6$);
select public._pay_exec($grants7$
revoke all on function public.request_payment(text, uuid, text, integer, integer, numeric, text) from public, anon
$grants7$);
select public._pay_exec($grants8$
grant execute on function public.request_payment(text, uuid, text, integer, integer, numeric, text) to authenticated
$grants8$);

select public._pay_exec($kind$
do $body$
declare
  cname text;
begin
  if to_regclass('public.notifications') is null then
    return;
  end if;
  select conname into cname
  from pg_constraint
  where conrelid = 'public.notifications'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%job_auto_accepted%';
  if cname is not null then
    execute format('alter table public.notifications drop constraint %I', cname);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.notifications'::regclass and conname = 'notifications_kind_check'
  ) then
    alter table public.notifications add constraint notifications_kind_check check (kind in (
      'job_auto_accepted', 'job_message', 'job_completed', 'auto_accept_added',
      'gas', 'super_fire', 'plugin_post', 'pay_waiting', 'tip_expired', 'bounty_expired', 'bounty_paid'
    ));
  end if;
end
$body$
$kind$);

select public._pay_exec($remind$
create or replace function public.note_pay_waiting(p_payee uuid)
returns void
language plpgsql
security definer
set search_path = public
as $body$
begin
  if auth.uid() is null or p_payee is null or auth.uid() = p_payee then
    return;
  end if;
  if to_regclass('public.notifications') is null then
    return;
  end if;
  if exists (
    select 1 from public.notifications
    where user_id = p_payee
      and actor_id = auth.uid()
      and kind = 'pay_waiting'
      and created_at > now() - interval '6 hours'
  ) then
    return;
  end if;
  insert into public.notifications (user_id, kind, actor_id)
  values (p_payee, 'pay_waiting', auth.uid());
end
$body$
$remind$);

select public._pay_exec($onejob$
create unique index if not exists payments_one_job on public.payments (job_id)
where job_id is not null
  and state in ('requested', 'invoiced', 'sending', 'pending', 'unknown', 'settled')
$onejob$);

select public._pay_exec($finish$
create or replace function public._pay_finish(p_id uuid, p_by text, p_proof text)
returns void
language plpgsql
security definer
set search_path = public
as $body$
declare
  row public.payments;
begin
  if auth.uid() is null or p_by not in ('preimage', 'payee') then
    raise exception 'not_allowed';
  end if;
  select * into row from public.payments where id = p_id for update;
  if not found then
    raise exception 'not_allowed';
  end if;
  if row.state in ('settled', 'duplicate') then
    return;
  end if;
  if p_by = 'payee' and auth.uid() is distinct from row.payee_id then
    raise exception 'not_allowed';
  end if;
  if p_by = 'preimage' and auth.uid() is distinct from row.payer_id and auth.uid() is distinct from row.payee_id then
    raise exception 'not_allowed';
  end if;
  if row.payment_hash is null or row.state not in ('invoiced', 'sending', 'pending', 'unknown', 'cancelled', 'failed') then
    raise exception 'not_allowed';
  end if;
  if row.job_id is not null and exists (
    select 1 from public.payments other
    where other.job_id = row.job_id
      and other.id <> row.id
      and other.state in ('requested', 'invoiced', 'sending', 'pending', 'unknown', 'settled')
  ) then
    update public.payments set state = 'duplicate', failure_code = 'duplicate', updated_at = now() where id = row.id;
    return;
  end if;
  update public.payments
  set state = 'settled', settled_by = p_by, proof = nullif(p_proof, ''), updated_at = now()
  where id = row.id;
  if row.kind = 'job' and row.job_id is not null then
    update public.jobs
    set bounty_sent = true, bounty_received = true
    where id = row.job_id and poster_id = row.payer_id;
  end if;
end
$body$
$finish$);

select public._pay_exec($fulfill$
create or replace function public.fulfill_payment(
  p_id uuid,
  p_invoice text,
  p_hash text,
  p_expires timestamptz,
  p_signature text
)
returns void
language plpgsql
security definer
set search_path = public
as $body$
declare
  row public.payments;
  cfg public.pay_config;
begin
  if auth.uid() is null or p_invoice is null or p_hash is null or p_signature is null then
    raise exception 'not_allowed';
  end if;
  if p_hash !~ '^[0-9a-fA-F]{64}$' or length(p_invoice) < 20 or length(p_invoice) > 2048 or left(p_invoice, 4) <> 'lnbc' then
    raise exception 'amount';
  end if;
  if length(p_signature) < 1 or length(p_signature) > 512 or p_expires is null or p_expires <= now() then
    raise exception 'amount';
  end if;
  select * into row from public.payments where id = p_id for update;
  if not found or row.payee_id is distinct from auth.uid() then
    raise exception 'not_allowed';
  end if;
  if row.state = 'invoiced' and lower(row.invoice) = lower(p_invoice) and lower(row.payment_hash) = lower(p_hash) then
    return;
  end if;
  if row.state <> 'requested' then
    raise exception 'not_allowed';
  end if;
  select * into cfg from public.pay_config where id;
  if row.created_at < now() - make_interval(secs => coalesce(cfg.answer_seconds, 20)) then
    raise exception 'late';
  end if;
  update public.payments
  set state = 'invoiced',
      invoice = lower(p_invoice),
      payment_hash = lower(p_hash),
      signature = p_signature,
      invoice_expires_at = p_expires,
      updated_at = now()
  where id = row.id;
end
$body$
$fulfill$);

select public._pay_exec($confirm$
create or replace function public.confirm_received(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $body$
begin
  perform public._pay_finish(p_id, 'payee', '');
end
$body$
$confirm$);

select public._pay_exec($settle$
create or replace function public.settle_payment(p_id uuid, p_preimage text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $body$
declare
  row public.payments;
  hashed text;
begin
  if p_preimage is null or p_preimage !~ '^[0-9a-fA-F]{64}$' then
    raise exception 'proof';
  end if;
  select * into row from public.payments where id = p_id;
  if not found or row.payment_hash is null then
    raise exception 'not_allowed';
  end if;
  hashed := encode(digest(decode(p_preimage, 'hex'), 'sha256'), 'hex');
  if hashed is distinct from lower(row.payment_hash) then
    raise exception 'proof';
  end if;
  perform public._pay_finish(p_id, 'preimage', lower(p_preimage));
end
$body$
$settle$);

select public._pay_exec($report$
create or replace function public.report_send(p_id uuid, p_state text, p_code text)
returns void
language plpgsql
security definer
set search_path = public
as $body$
declare
  row public.payments;
begin
  if auth.uid() is null or p_state not in ('pending', 'unknown', 'failed', 'refunded') then
    raise exception 'not_allowed';
  end if;
  select * into row from public.payments where id = p_id for update;
  if not found or row.payer_id is distinct from auth.uid() then
    raise exception 'not_allowed';
  end if;
  if row.state = p_state then
    return;
  end if;
  if not (
    (row.state = 'sending' and p_state in ('pending', 'unknown'))
    or (row.state = 'pending' and p_state in ('failed', 'refunded'))
    or (row.state = 'unknown' and p_state in ('pending', 'failed', 'refunded'))
  ) then
    raise exception 'not_allowed';
  end if;
  update public.payments
  set state = p_state, failure_code = nullif(left(coalesce(p_code, ''), 40), ''), updated_at = now()
  where id = row.id;
end
$body$
$report$);

select public._pay_exec($own$
create or replace function public.notify_own(p_kind text, p_target text)
returns void
language plpgsql
security definer
set search_path = public
as $body$
begin
  if auth.uid() is null or p_kind not in ('tip_expired', 'bounty_expired') then
    return;
  end if;
  if to_regclass('public.notifications') is null then
    return;
  end if;
  if exists (
    select 1 from public.notifications
    where user_id = auth.uid()
      and kind = p_kind
      and target_id is not distinct from nullif(p_target, '')
      and created_at > now() - interval '24 hours'
  ) then
    return;
  end if;
  insert into public.notifications (user_id, kind, actor_id, target_id)
  values (auth.uid(), p_kind, null, nullif(p_target, ''));
end
$body$
$own$);

select public._pay_exec($gown$
revoke all on function public.notify_own(text, text) from public, anon
$gown$);
select public._pay_exec($gown2$
grant execute on function public.notify_own(text, text) to authenticated
$gown2$);

select public._pay_exec($hide$
revoke all on function public._pay_finish(uuid, text, text) from public, anon, authenticated
$hide$);
select public._pay_exec($gremind$
revoke all on function public.note_pay_waiting(uuid) from public, anon
$gremind$);
select public._pay_exec($gremind2$
grant execute on function public.note_pay_waiting(uuid) to authenticated
$gremind2$);
select public._pay_exec($gfulfill$
revoke all on function public.fulfill_payment(uuid, text, text, timestamptz, text) from public, anon
$gfulfill$);
select public._pay_exec($gfulfill2$
grant execute on function public.fulfill_payment(uuid, text, text, timestamptz, text) to authenticated
$gfulfill2$);
select public._pay_exec($gconfirm$
revoke all on function public.confirm_received(uuid) from public, anon
$gconfirm$);
select public._pay_exec($gconfirm2$
grant execute on function public.confirm_received(uuid) to authenticated
$gconfirm2$);
select public._pay_exec($gsettle$
revoke all on function public.settle_payment(uuid, text) from public, anon
$gsettle$);
select public._pay_exec($gsettle2$
grant execute on function public.settle_payment(uuid, text) to authenticated
$gsettle2$);
select public._pay_exec($greport$
revoke all on function public.report_send(uuid, text, text) from public, anon
$greport$);
select public._pay_exec($greport2$
grant execute on function public.report_send(uuid, text, text) to authenticated
$greport2$);

select public._pay_exec($kindpaid$
do $body$
declare
  cname text;
begin
  if to_regclass('public.notifications') is null then
    return;
  end if;
  for cname in
    select conname
    from pg_constraint
    where conrelid = 'public.notifications'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%job_auto_accepted%'
  loop
    execute format('alter table public.notifications drop constraint %I', cname);
  end loop;
  alter table public.notifications add constraint notifications_kind_check check (kind in (
    'job_auto_accepted', 'job_message', 'job_completed', 'auto_accept_added',
    'gas', 'super_fire', 'plugin_post', 'pay_waiting', 'tip_expired', 'bounty_expired', 'bounty_paid'
  ));
end
$body$
$kindpaid$);
