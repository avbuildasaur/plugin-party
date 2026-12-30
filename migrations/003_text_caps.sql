-- Notes stop at 1000 characters. Guides stop at 4000.
-- Song of the day still stores JSON and keeps the wider cap.
-- Safe to re-run. Skipped when this database has no notes table.

create or replace function public._text_caps_exec(statement text)
returns void
language plpgsql
as $fn$
begin
  if to_regclass('public.notes') is null or to_regclass('public.guides') is null then
    return;
  end if;
  execute statement;
end
$fn$;

select public._text_caps_exec($c1$
alter table public.notes drop constraint if exists notes_body_len
$c1$);

select public._text_caps_exec($c2$
alter table public.notes add constraint notes_body_len check (
  (plugin_id = 'song-of-the-day' and char_length(body) <= 8000)
  or (plugin_id <> 'song-of-the-day' and char_length(body) <= 1000)
) not valid
$c2$);

select public._text_caps_exec($c3$
alter table public.guides drop constraint if exists guides_body_len
$c3$);

select public._text_caps_exec($c4$
alter table public.guides add constraint guides_body_len check (char_length(body) <= 4000) not valid
$c4$);

drop function if exists public._text_caps_exec(text);
