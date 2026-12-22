-- Card templates ("Modelos de cartão", docs/dev-tools-spec.md section 2).
-- Per workspace: title, description, cover color, area, function and
-- checklists (item text only). Members read them, editors (owner, admin,
-- member) write them, and public.create_card_from_template turns one into a
-- card. Live: every change goes to workspace:<id> (table card_templates).
-- Safe to run twice.

-- Checklist shape ---------------------------------------------------------------

-- [{ "title": text 1..200, "items": [text 1..500] }], up to 10 checklists and
-- 50 items each. Immutable so the table check can use it.
create or replace function private.valid_template_checklists(p jsonb)
returns boolean
language sql
immutable
security definer
set search_path = ''
as $$
  select jsonb_typeof(p) = 'array'
    and jsonb_array_length(p) <= 10
    and not exists (
      select 1 from jsonb_array_elements(p) cl
      where jsonb_typeof(cl) <> 'object'
        or jsonb_typeof(cl -> 'title') is distinct from 'string'
        or char_length(btrim(cl ->> 'title')) not between 1 and 200
        or jsonb_typeof(cl -> 'items') is distinct from 'array'
        or jsonb_array_length(cl -> 'items') > 50
        or exists (
          select 1 from jsonb_array_elements(cl -> 'items') it
          where jsonb_typeof(it) <> 'string'
            or char_length(btrim(it #>> '{}')) not between 1 and 500
        )
    );
$$;

-- The table check runs it as the writing user.
revoke execute on function private.valid_template_checklists(jsonb) from public, anon;
grant execute on function private.valid_template_checklists(jsonb) to authenticated;

-- Table ------------------------------------------------------------------------------

create table if not exists public.card_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  title text not null check (char_length(btrim(title)) between 1 and 500),
  description jsonb,
  -- Same rule as cards.cover_color.
  cover_color text check (cover_color is null or cover_color ~ '^(#[0-9a-fA-F]{6}|[a-z][a-z0-9-]{0,39})$'),
  area_id uuid references public.areas (id) on delete set null,
  function_id uuid references public.team_functions (id) on delete set null,
  checklists jsonb not null default '[]' check (private.valid_template_checklists(checklists)),
  position text collate "C" not null,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists card_templates_workspace_idx on public.card_templates (workspace_id);
create index if not exists card_templates_created_by_idx on public.card_templates (created_by);
create index if not exists card_templates_area_idx on public.card_templates (area_id);
create index if not exists card_templates_function_idx on public.card_templates (function_id);

-- Privileges and RLS -------------------------------------------------------------

revoke all on public.card_templates from anon, authenticated;
grant select, insert, update, delete on public.card_templates to authenticated;
grant all on public.card_templates to service_role;

alter table public.card_templates enable row level security;

drop policy if exists card_templates_select on public.card_templates;
create policy card_templates_select on public.card_templates
  for select to authenticated
  using (private.is_workspace_member(workspace_id) or private.is_site_admin());
drop policy if exists card_templates_insert on public.card_templates;
create policy card_templates_insert on public.card_templates
  for insert to authenticated
  with check (private.can_edit_workspace(workspace_id) and created_by = (select auth.uid()));
drop policy if exists card_templates_update on public.card_templates;
create policy card_templates_update on public.card_templates
  for update to authenticated
  using (private.can_edit_workspace(workspace_id))
  with check (private.can_edit_workspace(workspace_id));
drop policy if exists card_templates_delete on public.card_templates;
create policy card_templates_delete on public.card_templates
  for delete to authenticated
  using (private.can_edit_workspace(workspace_id));

-- Integrity ------------------------------------------------------------------------

-- Trimmed name and title; workspace and author never change; updated_at kept
-- by the database.
create or replace function private.card_templates_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  new.title := btrim(new.title);
  if tg_op = 'UPDATE' then
    if new.workspace_id is distinct from old.workspace_id then
      raise exception 'template_other_workspace' using errcode = 'P0001';
    end if;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

revoke execute on function private.card_templates_before_write() from public, anon, authenticated;

drop trigger if exists card_templates_before_write on public.card_templates;
create trigger card_templates_before_write
  before insert or update on public.card_templates
  for each row execute function private.card_templates_before_write();

-- Live --------------------------------------------------------------------------------

create or replace function private.broadcast_card_template()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws uuid := case when tg_op = 'DELETE' then old.workspace_id else new.workspace_id end;
begin
  perform private.send_change('workspace:' || ws::text, 'card_templates', tg_op);
  return null;
end;
$$;

revoke execute on function private.broadcast_card_template() from public, anon, authenticated;

drop trigger if exists card_templates_broadcast on public.card_templates;
create trigger card_templates_broadcast
  after insert or update or delete on public.card_templates
  for each row execute function private.broadcast_card_template();

-- Create a card from a template --------------------------------------------------------

-- Runs as the caller: the cards, checklists and checklist_items policies
-- decide (viewers get the row-level security error). The template and the
-- list must be in the same workspace. Checklists and items get the first
-- keys of the client's fractional indexing ("a0", "a1", ... "az", base62
-- digits 0-9A-Za-z), which covers the 10 checklists and 50 items limit.
create or replace function public.create_card_from_template(
  p_template uuid,
  p_list uuid,
  p_position text,
  p_title text default null,
  p_release uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  digits constant text := '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  tpl public.card_templates%rowtype;
  v_board uuid;
  v_ws uuid;
  v_card uuid;
  v_checklist uuid;
  cl record;
  it record;
begin
  select * into tpl from public.card_templates t where t.id = p_template;
  if not found then
    raise exception 'template_not_found' using errcode = 'P0001';
  end if;

  select l.board_id, b.workspace_id into v_board, v_ws
  from public.lists l
  join public.boards b on b.id = l.board_id
  where l.id = p_list and l.archived_at is null and b.archived_at is null;
  if v_board is null then
    raise exception 'template_list_not_found' using errcode = 'P0001';
  end if;
  if v_ws is distinct from tpl.workspace_id then
    raise exception 'template_other_workspace' using errcode = 'P0001';
  end if;

  insert into public.cards (board_id, list_id, title, description, position, cover_color, area_id, function_id, release_id)
  values (
    v_board,
    p_list,
    coalesce(nullif(btrim(p_title), ''), tpl.title),
    tpl.description,
    p_position,
    tpl.cover_color,
    tpl.area_id,
    tpl.function_id,
    p_release
  )
  returning id into v_card;

  for cl in
    select e.value, e.ord from jsonb_array_elements(tpl.checklists) with ordinality as e(value, ord)
  loop
    insert into public.checklists (card_id, title, position)
    values (v_card, btrim(cl.value ->> 'title'), 'a' || substr(digits, cl.ord::int, 1))
    returning id into v_checklist;

    for it in
      select x.value, x.ord from jsonb_array_elements_text(cl.value -> 'items') with ordinality as x(value, ord)
    loop
      insert into public.checklist_items (checklist_id, text, position)
      values (v_checklist, btrim(it.value), 'a' || substr(digits, it.ord::int, 1));
    end loop;
  end loop;

  return v_card;
end;
$$;

revoke execute on function public.create_card_from_template(uuid, uuid, text, text, uuid) from public, anon;
grant execute on function public.create_card_from_template(uuid, uuid, text, text, uuid) to authenticated;
