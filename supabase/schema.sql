-- Rezepte-App: gemeinsamer Essensplan
-- Einmal im SQL Editor des Supabase-Projekts ausführen. Kann gefahrlos
-- wiederholt werden, vorhandene Daten bleiben erhalten.
--
-- Ein Konto gehört zu genau einem Haushalt, ein Haushalt hat genau einen Plan.
-- Direkt erreichbar ist nur der Plan des eigenen Haushalts. Alles andere läuft
-- über die zwei Funktionen am Ende.

create schema if not exists private;

create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  joined_at timestamptz not null default now()
);
create index if not exists members_household on public.members (household_id);

create table if not exists public.plans (
  household_id uuid primary key references public.households (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  version integer not null default 0,
  updated_at timestamptz not null default now(),
  constraint plans_size check (octet_length(data::text) < 300000)
);

alter table public.households enable row level security;
alter table public.members enable row level security;
alter table public.plans enable row level security;

revoke all on public.households, public.members, public.plans from anon, authenticated;
grant select on public.plans to authenticated;
grant update (data) on public.plans to authenticated;

-- Haushalt des angemeldeten Kontos. "security definer", weil die Tabelle
-- members für Konten gesperrt ist.
create or replace function private.household_id() returns uuid
language sql stable security definer set search_path = ''
as $$ select household_id from public.members where user_id = (select auth.uid()) $$;
revoke all on function private.household_id() from public;
grant usage on schema private to authenticated;
grant execute on function private.household_id() to authenticated;

drop policy if exists plan_read on public.plans;
create policy plan_read on public.plans for select to authenticated
  using (household_id = (select private.household_id()));
drop policy if exists plan_write on public.plans;
create policy plan_write on public.plans for update to authenticated
  using (household_id = (select private.household_id()))
  with check (household_id = (select private.household_id()));

-- Die Version zählt der Server. Die App ändert nur, wenn sie die aktuelle
-- Version kennt, und führt sonst erst zusammen.
create or replace function private.plan_version() returns trigger
language plpgsql set search_path = ''
as $$ begin
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;
revoke all on function private.plan_version() from public;
drop trigger if exists plan_version on public.plans;
create trigger plan_version before update on public.plans
  for each row execute function private.plan_version();

-- Eigener Haushalt; beim ersten Anmelden wird er angelegt.
create or replace function public.my_household() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  h uuid;
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select household_id into h from public.members where user_id = me;
  if h is null then
    insert into public.households (code)
      values (upper(left(replace(gen_random_uuid()::text, '-', ''), 12))) returning id into h;
    insert into public.members (user_id, household_id) values (me, h);
    insert into public.plans (household_id) values (h);
  end if;
  return (select jsonb_build_object(
    'id', x.id, 'code', x.code,
    'members', (select jsonb_agg(u.email order by m.joined_at)
                from public.members m join auth.users u on u.id = m.user_id
                where m.household_id = x.id))
    from public.households x where x.id = h);
end $$;

-- Mit dem Code in einen anderen Haushalt wechseln. Ein leer gewordener
-- Haushalt wird samt Plan gelöscht; die App nimmt die Mahlzeiten vorher mit.
create or replace function public.join_household(p_code text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  old uuid;
  h uuid;
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select id into h from public.households
    where code = upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g'))
    for update;
  if h is null then raise exception 'unknown code' using errcode = 'P0002'; end if;
  select household_id into old from public.members where user_id = me;
  if old is distinct from h then
    insert into public.members (user_id, household_id) values (me, h)
      on conflict (user_id) do update set household_id = excluded.household_id, joined_at = now();
    delete from public.households x where x.id = old
      and not exists (select 1 from public.members m where m.household_id = old);
  end if;
  return public.my_household();
end $$;

revoke all on function public.my_household() from public, anon;
revoke all on function public.join_household(text) from public, anon;
grant execute on function public.my_household() to authenticated;
grant execute on function public.join_household(text) to authenticated;
