-- Game updates (releases), done lists, and live topics for the update page
-- and My tasks.
--
-- Live design (see docs/essentials-spec.md):
--   workspace:<ws>   also gets every release insert, update and delete.
--   release:<id>     everything shown on the update page: its cards (also a
--                    card that leaves the update), their children (labels,
--                    members, checklists, items, comments, attachments) and
--                    list/label changes that touch its cards. Joined by
--                    members of the release's workspace.
--   tasks:<user>     everything shown in My tasks for that person: cards
--                    they are a member of, their card_members rows, their
--                    cards' labels and list changes. Joined only by that
--                    user. A separate topic from user:<id>, whose listener
--                    (AppShell) refetches every workspace and board query.
-- Board and release renames, archives and recolors reach both pages through
-- workspace:<ws>, which they also join.

-- Releases -------------------------------------------------------------------

create table public.releases (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  version text check (version is null or char_length(btrim(version)) between 1 and 20),
  -- Palette key or #rrggbb, same rule as the other colors.
  color text not null default 'blue' check (color ~ '^(#[0-9a-fA-F]{6}|[a-z][a-z0-9-]{0,39})$'),
  status text not null default 'planning'
    check (status in ('planning', 'in_progress', 'testing', 'released', 'archived')),
  target_date date,
  position text collate "C" not null default 'a0',
  released_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index releases_workspace_idx on public.releases (workspace_id);
create index releases_created_by_idx on public.releases (created_by);
-- One "v1.4" per workspace ("V1.4" and "v1.4 " count as the same version).
create unique index releases_workspace_version_key on public.releases (workspace_id, lower(btrim(version)))
  where version is not null;

-- A card belongs to at most one update. Deleting the update only unlinks.
alter table public.cards add column release_id uuid references public.releases (id) on delete set null;
create index cards_release_idx on public.cards (release_id);

-- Done lists: a card counts as done when its list is a done list or its due
-- date is marked done (rule mirrored in src/lib/done.ts and private.card_is_done).
alter table public.lists add column is_done boolean not null default false;

-- When the card became done (null while not done). Kept by triggers below,
-- clients never write it. My tasks "Done in last 7 days" reads it.
alter table public.cards add column done_at timestamptz;
create index cards_done_at_idx on public.cards (done_at) where done_at is not null;

-- Existing cards with a done due date: best known time is their last edit.
-- Triggers off so the backfill does not bump updated_at or broadcast.
alter table public.cards disable trigger user;
update public.cards set done_at = updated_at where due_done;
alter table public.cards enable trigger user;

-- Helpers --------------------------------------------------------------------

create or replace function private.release_workspace(rel uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select r.workspace_id from public.releases r where r.id = rel;
$$;

-- Only SECURITY DEFINER code calls it (topic access, release check).
revoke execute on function private.release_workspace(uuid) from public, anon, authenticated;

-- Privileges and RLS -----------------------------------------------------------

revoke all on public.releases from anon, authenticated;
grant select, insert, update, delete on public.releases to authenticated;
grant all on public.releases to service_role;

alter table public.releases enable row level security;

-- Members read; workspace owners/admins and site admins write. Members put a
-- card in an update through the cards policies.
create policy releases_select on public.releases
  for select to authenticated
  using (private.is_workspace_member(workspace_id) or private.is_site_admin());
create policy releases_insert on public.releases
  for insert to authenticated
  with check (
    (private.is_workspace_admin(workspace_id) or private.is_site_admin())
    and created_by = (select auth.uid())
  );
create policy releases_update on public.releases
  for update to authenticated
  using (private.is_workspace_admin(workspace_id) or private.is_site_admin())
  with check (private.is_workspace_admin(workspace_id) or private.is_site_admin());
create policy releases_delete on public.releases
  for delete to authenticated
  using (private.is_workspace_admin(workspace_id) or private.is_site_admin());

-- Integrity --------------------------------------------------------------------

-- created_by and workspace never change; name and version are trimmed (empty
-- version = none); released_at is owned by the database: set when the status
-- becomes 'released', kept for 'released' and 'archived', cleared otherwise.
create or replace function private.releases_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  new.version := nullif(btrim(new.version), '');
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    if new.workspace_id is distinct from old.workspace_id then
      raise exception 'Um update não muda de workspace.' using errcode = '42501';
    end if;
    new.released_at := old.released_at;
    if new.status = 'released' and old.status is distinct from 'released' then
      new.released_at := now();
    end if;
  else
    new.released_at := case when new.status = 'released' then now() end;
  end if;
  if new.status in ('planning', 'in_progress', 'testing') then
    new.released_at := null;
  end if;
  return new;
end;
$$;

revoke execute on function private.releases_before_write() from public, anon, authenticated;

create trigger releases_before_write
  before insert or update on public.releases
  for each row execute function private.releases_before_write();

-- The update must belong to the card's workspace (on insert, on a release
-- change and on a board move).
create or replace function private.cards_check_release()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.release_id is not null
     and private.release_workspace(new.release_id) is distinct from private.board_workspace(new.board_id) then
    raise exception 'O update é de outro workspace.' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function private.cards_check_release() from public, anon, authenticated;

create trigger cards_check_release
  before insert or update of release_id, board_id on public.cards
  for each row execute function private.cards_check_release();

-- Done time ------------------------------------------------------------------------

create or replace function private.card_is_done(p_due_done boolean, p_list uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_due_done or coalesce((select l.is_done from public.lists l where l.id = p_list), false);
$$;

-- done_at follows the done rule on every card write; a client value is ignored.
create or replace function private.cards_set_done_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.card_is_done(new.due_done, new.list_id) then
    new.done_at := case when tg_op = 'UPDATE' then coalesce(old.done_at, now()) else now() end;
  else
    new.done_at := null;
  end if;
  return new;
end;
$$;

create trigger cards_set_done_at
  before insert or update on public.cards
  for each row execute function private.cards_set_done_at();

-- A list becomes (or stops being) a done list: its cards without a done due
-- date start (or stop) being done.
create or replace function private.lists_done_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.cards c
  set done_at = case when new.is_done then coalesce(c.done_at, now()) end
  where c.list_id = new.id and c.due_done = false;
  return null;
end;
$$;

revoke execute on function private.card_is_done(boolean, uuid), private.cards_set_done_at(),
  private.lists_done_changed() from public, anon, authenticated;

create trigger lists_done_changed
  after update of is_done on public.lists
  for each row when (new.is_done is distinct from old.is_done)
  execute function private.lists_done_changed();

-- Activity -----------------------------------------------------------------------
-- Same function as before plus 'release_changed'. Data:
-- { title, from, from_version, from_id, to, to_version, to_id } where from/to
-- are release names (null = no update).

create or replace function private.log_card_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  from_name text;
  from_version text;
  to_name text;
  to_version text;
begin
  if tg_op = 'INSERT' then
    insert into public.activity (board_id, card_id, user_id, type, data)
    values (new.board_id, new.id, actor, 'card_created', jsonb_build_object(
      'title', new.title,
      'list', (select l.name from public.lists l where l.id = new.list_id)));
    return null;
  end if;

  if new.list_id is distinct from old.list_id then
    insert into public.activity (board_id, card_id, user_id, type, data)
    values (new.board_id, new.id, actor, 'card_moved', jsonb_build_object(
      'title', new.title,
      'from_list', (select l.name from public.lists l where l.id = old.list_id),
      'to_list', (select l.name from public.lists l where l.id = new.list_id),
      'from_board', case when new.board_id <> old.board_id
        then (select b.name from public.boards b where b.id = old.board_id) end));
  end if;

  if new.archived_at is distinct from old.archived_at then
    insert into public.activity (board_id, card_id, user_id, type, data)
    values (new.board_id, new.id, actor,
      case when new.archived_at is null then 'card_restored' else 'card_archived' end,
      jsonb_build_object('title', new.title));
  end if;

  if new.due_at is distinct from old.due_at then
    insert into public.activity (board_id, card_id, user_id, type, data)
    values (new.board_id, new.id, actor, 'due_changed',
      jsonb_build_object('title', new.title, 'due_at', new.due_at));
  end if;

  if new.release_id is distinct from old.release_id then
    select r.name, r.version into from_name, from_version from public.releases r where r.id = old.release_id;
    select r.name, r.version into to_name, to_version from public.releases r where r.id = new.release_id;
    -- Deleting an update unlinks its cards (the release row is already gone):
    -- no entry for that.
    if new.release_id is not null or from_name is not null then
      insert into public.activity (board_id, card_id, user_id, type, data)
      values (new.board_id, new.id, actor, 'release_changed', jsonb_build_object(
        'title', new.title,
        'from', from_name, 'from_version', from_version, 'from_id', old.release_id,
        'to', to_name, 'to_version', to_version, 'to_id', new.release_id));
    end if;
  end if;

  return null;
end;
$$;

-- Realtime -------------------------------------------------------------------------

create or replace function private.can_access_realtime_topic(topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uuid_re constant text := '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$';
  part text;
begin
  part := substring(topic from '^board:' || uuid_re);
  if part is not null then
    return private.can_access_board(part::uuid);
  end if;
  part := substring(topic from '^workspace:' || uuid_re);
  if part is not null then
    return private.is_workspace_member(part::uuid);
  end if;
  part := substring(topic from '^user:' || uuid_re);
  if part is not null then
    return part::uuid = (select auth.uid()) and private.is_active_user();
  end if;
  part := substring(topic from '^release:' || uuid_re);
  if part is not null then
    return coalesce(private.is_workspace_member(private.release_workspace(part::uuid)), false);
  end if;
  part := substring(topic from '^tasks:' || uuid_re);
  if part is not null then
    return part::uuid = (select auth.uid()) and private.is_active_user();
  end if;
  return false;
end;
$$;

grant execute on function private.can_access_realtime_topic(text) to authenticated;

-- Topics for a change inside one card: its board, its update and (when
-- p_members) the My tasks topic of each card member.
create or replace function private.card_topics(p_card uuid, p_members boolean)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct t), '{}') from (
    select 'board:' || c.board_id::text as t from public.cards c where c.id = p_card
    union all
    select 'release:' || c.release_id::text from public.cards c
    where c.id = p_card and c.release_id is not null
    union all
    select 'tasks:' || m.user_id::text from public.card_members m
    where p_members and m.card_id = p_card
  ) s;
$$;

-- Update and My tasks topics of a set of cards (list and label changes).
create or replace function private.cards_fanout_topics(p_cards uuid[])
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct t), '{}') from (
    select 'release:' || c.release_id::text as t from public.cards c
    where c.id = any (p_cards) and c.release_id is not null
    union all
    select 'tasks:' || m.user_id::text from public.card_members m
    where m.card_id = any (p_cards)
  ) s;
$$;

revoke execute on function private.card_topics(uuid, boolean), private.cards_fanout_topics(uuid[])
  from public, anon, authenticated;

create or replace function private.broadcast_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  prev jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
  topics text[] := '{}';
  topic text;
begin
  case tg_table_name
    when 'workspaces' then
      topics := array['workspace:' || (rec ->> 'id')];
    when 'workspace_members' then
      topics := array['workspace:' || (rec ->> 'workspace_id'), 'user:' || (rec ->> 'user_id')];
    when 'boards' then
      topics := array['board:' || (rec ->> 'id'), 'workspace:' || (rec ->> 'workspace_id')];
    when 'releases' then
      topics := array['workspace:' || (rec ->> 'workspace_id'), 'release:' || (rec ->> 'id')];
    when 'lists' then
      topics := array['board:' || (rec ->> 'board_id')];
      -- Name, done flag or archive: shown on update pages and in My tasks.
      if tg_op = 'UPDATE' and (
        (prev ->> 'name') is distinct from (rec ->> 'name')
        or (prev ->> 'is_done') is distinct from (rec ->> 'is_done')
        or (prev ->> 'archived_at') is distinct from (rec ->> 'archived_at')) then
        topics := topics || private.cards_fanout_topics(array(
          select c.id from public.cards c
          where c.list_id = (rec ->> 'id')::uuid and c.archived_at is null));
      end if;
    when 'labels' then
      topics := array['board:' || (rec ->> 'board_id')];
      if tg_op = 'UPDATE' then
        topics := topics || private.cards_fanout_topics(array(
          select cl.card_id from public.card_labels cl where cl.label_id = (rec ->> 'id')::uuid));
      end if;
    when 'cards' then
      -- Only done_at (and updated_at) changed: a done list toggle rewrote it.
      -- The list's own event already reached the same topics.
      if prev is not null and (rec - 'done_at' - 'updated_at') = (prev - 'done_at' - 'updated_at') then
        return null;
      end if;
      topics := array['board:' || (rec ->> 'board_id')];
      if prev is not null and (prev ->> 'board_id') is distinct from (rec ->> 'board_id') then
        topics := topics || ('board:' || (prev ->> 'board_id'));
      end if;
      if (rec ->> 'release_id') is not null then
        topics := topics || ('release:' || (rec ->> 'release_id'));
      end if;
      if (prev ->> 'release_id') is not null and (prev ->> 'release_id') is distinct from (rec ->> 'release_id') then
        topics := topics || ('release:' || (prev ->> 'release_id'));
      end if;
      -- On delete the member rows are gone already; their own delete
      -- broadcasts reach tasks:<user>.
      topics := topics || array(
        select 'tasks:' || m.user_id::text from public.card_members m
        where m.card_id = (rec ->> 'id')::uuid);
    when 'card_members' then
      topics := private.card_topics((rec ->> 'card_id')::uuid, false)
        || ('tasks:' || (rec ->> 'user_id'));
    when 'card_labels' then
      topics := private.card_topics((rec ->> 'card_id')::uuid, true);
    when 'checklist_items' then
      topics := private.card_topics(private.checklist_card((rec ->> 'checklist_id')::uuid), true);
    else
      -- checklists, comments, attachments (badges on the update page and in My tasks)
      topics := private.card_topics((rec ->> 'card_id')::uuid, true);
  end case;

  foreach topic in array topics loop
    if topic is not null then
      perform private.send_change(topic, tg_table_name, tg_op);
    end if;
  end loop;
  return null;
end;
$$;

create trigger releases_broadcast after insert or update or delete on public.releases
  for each row execute function private.broadcast_change();
