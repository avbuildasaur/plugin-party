-- A custom amount, such as 200 sats, can sit beside the $1, $2, and $5 invoices.
-- Skipped when this database has no standing invoices yet.

create or replace function public._tips_exec(statement text)
returns void
language plpgsql
as $fn$
begin
  if to_regclass('public.standing_invoices') is null then
    return;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    return;
  end if;
  execute statement;
end
$fn$;

select public._tips_exec($cap$
drop policy if exists standing_invoices_insert on public.standing_invoices
$cap$);

select public._tips_exec($cap2$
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
$cap2$);

drop function if exists public._tips_exec(text);
