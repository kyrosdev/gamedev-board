-- Areas ("Ramos": Programação, Interface...), team functions ("Funções":
-- Scripter, UI Designer...) and the functions of each person. All three are
-- site-wide: every active user reads them, only site admins write them.
-- A card can belong to one area (cards.area_id).
-- Safe to run twice.

-- Tables -----------------------------------------------------------------------

create table if not exists public.areas (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  -- Palette key or #rrggbb, same rule as the other colors.
  color text not null check (color ~ '^(#[0-9a-fA-F]{6}|[a-z][a-z0-9-]{0,39})$'),
  position text collate "C" not null,
  created_at timestamptz not null default now()
);

-- A function belongs to one area and shows in the area's color.
create table if not exists public.team_functions (
  id uuid primary key default gen_random_uuid(),
  area_id uuid not null references public.areas (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  position text collate "C" not null,
  created_at timestamptz not null default now()
);
create index if not exists team_functions_area_idx on public.team_functions (area_id);

-- A person can have several functions.
create table if not exists public.profile_functions (
  user_id uuid not null references public.profiles (id) on delete cascade,
  function_id uuid not null references public.team_functions (id) on delete cascade,
  primary key (user_id, function_id)
);
create index if not exists profile_functions_function_idx on public.profile_functions (function_id);

-- One area per card (or none). Deleting the area only clears it.
alter table public.cards add column if not exists area_id uuid references public.areas (id) on delete set null;
create index if not exists cards_area_idx on public.cards (area_id);

-- Privileges and RLS -------------------------------------------------------------

revoke all on public.areas, public.team_functions, public.profile_functions from anon, authenticated;
grant select, insert, update, delete on public.areas, public.team_functions, public.profile_functions to authenticated;
grant all on public.areas, public.team_functions, public.profile_functions to service_role;

alter table public.areas enable row level security;
alter table public.team_functions enable row level security;
alter table public.profile_functions enable row level security;

drop policy if exists areas_select on public.areas;
create policy areas_select on public.areas
  for select to authenticated
  using (private.is_active_user());
drop policy if exists areas_insert on public.areas;
create policy areas_insert on public.areas
  for insert to authenticated
  with check (private.is_site_admin());
drop policy if exists areas_update on public.areas;
create policy areas_update on public.areas
  for update to authenticated
  using (private.is_site_admin())
  with check (private.is_site_admin());
drop policy if exists areas_delete on public.areas;
create policy areas_delete on public.areas
  for delete to authenticated
  using (private.is_site_admin());

drop policy if exists team_functions_select on public.team_functions;
create policy team_functions_select on public.team_functions
  for select to authenticated
  using (private.is_active_user());
drop policy if exists team_functions_insert on public.team_functions;
create policy team_functions_insert on public.team_functions
  for insert to authenticated
  with check (private.is_site_admin());
drop policy if exists team_functions_update on public.team_functions;
create policy team_functions_update on public.team_functions
  for update to authenticated
  using (private.is_site_admin())
  with check (private.is_site_admin());
drop policy if exists team_functions_delete on public.team_functions;
create policy team_functions_delete on public.team_functions
  for delete to authenticated
  using (private.is_site_admin());

drop policy if exists profile_functions_select on public.profile_functions;
create policy profile_functions_select on public.profile_functions
  for select to authenticated
  using (private.is_active_user());
drop policy if exists profile_functions_insert on public.profile_functions;
create policy profile_functions_insert on public.profile_functions
  for insert to authenticated
  with check (private.is_site_admin());
drop policy if exists profile_functions_update on public.profile_functions;
create policy profile_functions_update on public.profile_functions
  for update to authenticated
  using (private.is_site_admin())
  with check (private.is_site_admin());
drop policy if exists profile_functions_delete on public.profile_functions;
create policy profile_functions_delete on public.profile_functions
  for delete to authenticated
  using (private.is_site_admin());

-- cards.area_id needs no policy of its own: cards_update (edit rights,
-- not viewers) already covers every card column.

-- Live -----------------------------------------------------------------------------
-- A person's functions show next to their name, like the avatar: reuse the
-- profile change event on every workspace they belong to. Area and function
-- edits are rare and site-wide; clients refetch them after their own writes.

create or replace function private.broadcast_profile_functions_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws uuid;
  member uuid := case when tg_op = 'DELETE' then old.user_id else new.user_id end;
begin
  for ws in select workspace_id from public.workspace_members where user_id = member loop
    perform private.send_change('workspace:' || ws::text, 'profiles', 'UPDATE');
  end loop;
  return null;
end;
$$;

revoke execute on function private.broadcast_profile_functions_change() from public, anon, authenticated;

drop trigger if exists profile_functions_broadcast on public.profile_functions;
create trigger profile_functions_broadcast after insert or update or delete on public.profile_functions
  for each row execute function private.broadcast_profile_functions_change();

-- Seed (only on an empty areas table) ----------------------------------------------

do $$
begin
  if exists (select 1 from public.areas) then
    return;
  end if;
  with seed (area, color, pos, fn) as (
    values
      ('Programação', 'blue', 'a0', 'Scripter'),
      ('Build', 'orange', 'a1', 'Builder'),
      ('Interface', 'purple', 'a2', 'UI Designer'),
      ('Modelagem', 'green', 'a3', 'Modeler'),
      ('Animação', 'pink', 'a4', 'Animator'),
      ('VFX', 'red', 'a5', 'VFX Artist'),
      ('Áudio', 'sky', 'a6', 'Sound Designer'),
      ('Game Design', 'yellow', 'a7', 'Game Designer'),
      ('Testes', 'lime', 'a8', 'Tester')
  ),
  ins as (
    insert into public.areas (name, color, position)
    select area, color, pos from seed
    returning id, name
  )
  insert into public.team_functions (area_id, name, position)
  select ins.id, seed.fn, seed.pos from ins join seed on seed.area = ins.name;
end;
$$;
