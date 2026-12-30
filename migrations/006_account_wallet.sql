-- The account remembers that a wallet exists. It does not store the seed.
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
