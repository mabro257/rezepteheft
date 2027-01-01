-- Rezepte-App: Erinnerung an die Vorbereitung
-- Nach schema.sql einmal im SQL Editor ausführen. Kann gefahrlos wiederholt
-- werden. Vorher werkzeuge/erinnerung-einrichten.mjs starten, das trägt unten
-- die Prüfsumme ein. Die Prüfsumme ist nicht geheim, der Schlüssel schon.
--
-- Jede Zeile ist ein Gerät. Direkt erreichbar ist die Tabelle für niemanden:
-- Eintragen geht nur angemeldet, auslesen nur mit dem geheimen Schlüssel.

create table if not exists public.reminders (
  endpoint text primary key check (endpoint like 'https://%' and length(endpoint) < 1000),
  user_id uuid not null references auth.users (id) on delete cascade,
  p256dh text not null check (length(p256dh) < 200),
  auth text not null check (length(auth) < 100),
  hour smallint not null check (hour between 0 and 23),
  sent_on date,
  created_at timestamptz not null default now()
);
create index if not exists reminders_user on public.reminders (user_id);
alter table public.reminders enable row level security;
revoke all on public.reminders from anon, authenticated;

create table if not exists private.reminder_key (hash text primary key);
alter table private.reminder_key enable row level security;
revoke all on private.reminder_key from public, anon, authenticated;
delete from private.reminder_key;
insert into private.reminder_key (hash) values ('d7166507a739f9655e5f4b09e6e4092c10518045bf574536dba57927e1e39150');

-- Dieses Gerät eintragen oder die Uhrzeit ändern. Höchstens zehn je Konto.
-- Ein erneuter Eintrag mit gleicher Uhrzeit löst keine zweite Erinnerung aus.
create or replace function public.save_reminder(p_endpoint text, p_p256dh text, p_auth text, p_hour integer) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  insert into public.reminders as old (endpoint, user_id, p256dh, auth, hour)
    values (p_endpoint, me, p_p256dh, p_auth, p_hour)
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh,
      auth = excluded.auth, hour = excluded.hour, created_at = now(),
      sent_on = case when old.hour = excluded.hour then old.sent_on end;
  delete from public.reminders r where r.user_id = me and r.endpoint not in
    (select x.endpoint from public.reminders x where x.user_id = me order by x.created_at desc limit 10);
end $$;

create or replace function private.check_reminder_key(p_key text) returns void
language plpgsql stable security definer set search_path = ''
as $$ begin
  if not exists (select 1 from private.reminder_key k
    where k.hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex'))
  then raise exception 'forbidden' using errcode = '42501'; end if;
end $$;
revoke all on function private.check_reminder_key(text) from public;

-- Geräte, deren Uhrzeit erreicht ist, mit den Mahlzeiten ihres Haushalts. Jedes
-- höchstens einmal am Tag. Fällt ein Lauf aus, wird zwei Stunden nachgeholt.
create or replace function public.due_reminders(p_key text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  t timestamp := now() at time zone 'Europe/Berlin';
  result jsonb;
begin
  perform private.check_reminder_key(p_key);
  with due as (
    update public.reminders r set sent_on = t::date
      where r.sent_on is distinct from t::date
        and r.hour between extract(hour from t) - 2 and extract(hour from t)
      returning r.endpoint, r.p256dh, r.auth, r.user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth,
      'meals', coalesce(p.data -> 'meals', '[]'::jsonb))), '[]'::jsonb)
    into result
    from due d
    join public.members m on m.user_id = d.user_id
    join public.plans p on p.household_id = m.household_id;
  return result;
end $$;

create or replace function public.drop_reminder(p_key text, p_endpoint text) returns void
language plpgsql security definer set search_path = ''
as $$ begin
  perform private.check_reminder_key(p_key);
  delete from public.reminders r where r.endpoint = p_endpoint;
end $$;

revoke all on function public.save_reminder(text, text, text, integer) from public, anon;
grant execute on function public.save_reminder(text, text, text, integer) to authenticated;
revoke all on function public.due_reminders(text) from public, authenticated;
revoke all on function public.drop_reminder(text, text) from public, authenticated;
grant execute on function public.due_reminders(text) to anon;
grant execute on function public.drop_reminder(text, text) to anon;
