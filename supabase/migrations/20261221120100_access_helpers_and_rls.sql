-- Access helpers, table privileges and Row Level Security.
--
-- Helpers are SECURITY DEFINER so policies can call them without recursing
-- into the RLS of the tables they read. They live in `private` (not exposed
-- by the Data API); policies run as the signed-in user, who gets EXECUTE on
-- them and USAGE on the schema, nothing else.

grant usage on schema private to authenticated, service_role;

-- The caller has a profile that is not disabled. Every access helper below
-- requires it, so disabling an account cuts data access at once, even while
-- its last access token is still valid.
create or replace function private.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and not p.disabled
  );
$$;

-- Site admin (manages accounts and workspace membership).
create or replace function private.is_site_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_admin and not p.disabled
  );
$$;

create or replace function private.is_workspace_member(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_active_user() and exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
  );
$$;

create or replace function private.is_workspace_admin(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_active_user() and exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'admin')
  );
$$;

create or replace function private.board_workspace(board uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.workspace_id from public.boards b where b.id = board;
$$;

create or replace function private.card_board(card uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.board_id from public.cards c where c.id = card;
$$;

create or replace function private.checklist_card(checklist uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select cl.card_id from public.checklists cl where cl.id = checklist;
$$;

create or replace function private.can_access_board(board uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.is_workspace_member(private.board_workspace(board)), false);
$$;

-- Owners/admins of the board's workspace, or a site admin.
create or replace function private.can_manage_board(board uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.is_workspace_admin(private.board_workspace(board)), false)
    or private.is_site_admin();
$$;

create or replace function private.can_access_card(card uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.can_access_board(private.card_board(card)), false);
$$;

-- True when the current user shares at least one workspace with `other`.
create or replace function private.shares_workspace(other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_active_user() and exists (
    select 1
    from public.workspace_members mine
    join public.workspace_members theirs on theirs.workspace_id = mine.workspace_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = other
  );
$$;

-- True when `member` belongs to the workspace of `card` (used to validate
-- card member assignment).
create or replace function private.is_card_workspace_member(card uuid, member uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.cards c
    join public.boards b on b.id = c.board_id
    join public.workspace_members m on m.workspace_id = b.workspace_id
    where c.id = card and m.user_id = member
  );
$$;

grant execute on function private.is_active_user() to authenticated;
grant execute on function private.is_site_admin() to authenticated;
grant execute on function private.is_workspace_member(uuid) to authenticated;
grant execute on function private.is_workspace_admin(uuid) to authenticated;
grant execute on function private.board_workspace(uuid) to authenticated;
grant execute on function private.card_board(uuid) to authenticated;
grant execute on function private.checklist_card(uuid) to authenticated;
grant execute on function private.can_access_board(uuid) to authenticated;
grant execute on function private.can_manage_board(uuid) to authenticated;
grant execute on function private.can_access_card(uuid) to authenticated;
grant execute on function private.shares_workspace(uuid) to authenticated;
grant execute on function private.is_card_workspace_member(uuid, uuid) to authenticated;

-- Table privileges ---------------------------------------------------------
-- Granted explicitly: Supabase's docs ask for explicit grants, and newer
-- projects may not give API roles access to new tables by default. anon
-- gets nothing (every page needs a session); RLS below picks the rows.

revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on
  public.workspaces, public.boards, public.board_stars, public.lists, public.cards,
  public.labels, public.card_labels, public.card_members, public.checklists,
  public.checklist_items, public.comments, public.attachments
  to authenticated;
grant select on public.workspace_members, public.activity to authenticated;
grant all on all tables in schema public to service_role;

-- profiles: other users only see the public columns. Your own discord_id,
-- is_admin and disabled come from my_profile(); site admins read everyone
-- through admin_list_users(). Users edit only display_name and avatar_color.
grant select (id, username, display_name, avatar_color, created_at) on public.profiles to authenticated;
grant update (display_name, avatar_color) on public.profiles to authenticated;

-- Enable RLS everywhere.
alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.boards enable row level security;
alter table public.board_stars enable row level security;
alter table public.lists enable row level security;
alter table public.cards enable row level security;
alter table public.labels enable row level security;
alter table public.card_labels enable row level security;
alter table public.card_members enable row level security;
alter table public.checklists enable row level security;
alter table public.checklist_items enable row level security;
alter table public.comments enable row level security;
alter table public.attachments enable row level security;
alter table public.activity enable row level security;

-- profiles: see yourself, people you share a workspace with, or everyone if
-- you are a site admin. Rows are created by the auth trigger only.
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or private.shares_workspace(id) or private.is_site_admin());
create policy profiles_update on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) and private.is_active_user())
  with check (id = (select auth.uid()));

-- workspaces: created by site admins through create_workspace(); members
-- read; workspace admins rename. No delete policy (not a Phase 1 feature).
create policy workspaces_select on public.workspaces
  for select to authenticated
  using (private.is_workspace_member(id) or private.is_site_admin());
create policy workspaces_update on public.workspaces
  for update to authenticated
  using (private.is_workspace_admin(id) or private.is_site_admin())
  with check (private.is_workspace_admin(id) or private.is_site_admin());

-- workspace_members: read only. Every write goes through SECURITY DEFINER
-- functions (create_workspace, add_workspace_member, set_member_role,
-- remove_member, leave_workspace).
create policy workspace_members_select on public.workspace_members
  for select to authenticated
  using (private.is_workspace_member(workspace_id) or private.is_site_admin());

-- boards: members create, read, edit and archive; only workspace
-- owners/admins (or a site admin) delete.
create policy boards_select on public.boards
  for select to authenticated
  using (private.is_workspace_member(workspace_id));
create policy boards_insert on public.boards
  for insert to authenticated
  with check (private.is_workspace_member(workspace_id) and created_by = (select auth.uid()));
create policy boards_update on public.boards
  for update to authenticated
  using (private.is_workspace_member(workspace_id))
  with check (private.is_workspace_member(workspace_id));
create policy boards_delete on public.boards
  for delete to authenticated
  using (private.is_workspace_admin(workspace_id) or private.is_site_admin());

-- board_stars: your own stars on boards you can see.
create policy board_stars_select on public.board_stars
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy board_stars_insert on public.board_stars
  for insert to authenticated
  with check (user_id = (select auth.uid()) and private.can_access_board(board_id));
create policy board_stars_delete on public.board_stars
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- lists: members create, edit and archive; only workspace admins delete.
create policy lists_select on public.lists
  for select to authenticated
  using (private.can_access_board(board_id));
create policy lists_insert on public.lists
  for insert to authenticated
  with check (private.can_access_board(board_id));
create policy lists_update on public.lists
  for update to authenticated
  using (private.can_access_board(board_id))
  with check (private.can_access_board(board_id));
create policy lists_delete on public.lists
  for delete to authenticated
  using (private.can_access_board(board_id) and private.can_manage_board(board_id));

create policy labels_all on public.labels
  for all to authenticated
  using (private.can_access_board(board_id))
  with check (private.can_access_board(board_id));

-- cards: board members. A move to another board also needs access there
-- (with check) and stays in the same workspace (trigger).
create policy cards_select on public.cards
  for select to authenticated
  using (private.can_access_board(board_id));
create policy cards_insert on public.cards
  for insert to authenticated
  with check (private.can_access_board(board_id) and created_by = (select auth.uid()));
create policy cards_update on public.cards
  for update to authenticated
  using (private.can_access_board(board_id))
  with check (private.can_access_board(board_id));
create policy cards_delete on public.cards
  for delete to authenticated
  using (private.can_access_board(board_id));

create policy card_labels_all on public.card_labels
  for all to authenticated
  using (private.can_access_card(card_id))
  with check (private.can_access_card(card_id));

create policy card_members_select on public.card_members
  for select to authenticated
  using (private.can_access_card(card_id));
create policy card_members_insert on public.card_members
  for insert to authenticated
  with check (private.can_access_card(card_id) and private.is_card_workspace_member(card_id, user_id));
create policy card_members_delete on public.card_members
  for delete to authenticated
  using (private.can_access_card(card_id));

create policy checklists_all on public.checklists
  for all to authenticated
  using (private.can_access_card(card_id))
  with check (private.can_access_card(card_id));

create policy checklist_items_all on public.checklist_items
  for all to authenticated
  using (private.can_access_card(private.checklist_card(checklist_id)))
  with check (private.can_access_card(private.checklist_card(checklist_id)));

-- comments: members read; authors write, edit and delete their own.
create policy comments_select on public.comments
  for select to authenticated
  using (private.can_access_card(card_id));
create policy comments_insert on public.comments
  for insert to authenticated
  with check (private.can_access_card(card_id) and user_id = (select auth.uid()));
create policy comments_update on public.comments
  for update to authenticated
  using (user_id = (select auth.uid()) and private.can_access_card(card_id))
  with check (user_id = (select auth.uid()) and private.can_access_card(card_id));
create policy comments_delete on public.comments
  for delete to authenticated
  using (user_id = (select auth.uid()) and private.can_access_card(card_id));

-- attachments: rows are immutable once written (no update policy).
create policy attachments_select on public.attachments
  for select to authenticated
  using (private.can_access_card(card_id));
create policy attachments_insert on public.attachments
  for insert to authenticated
  with check (private.can_access_card(card_id) and uploaded_by = (select auth.uid()));
create policy attachments_delete on public.attachments
  for delete to authenticated
  using (private.can_access_card(card_id));

-- activity: read only for clients. Rows come from triggers.
create policy activity_select on public.activity
  for select to authenticated
  using (private.can_access_board(board_id));
