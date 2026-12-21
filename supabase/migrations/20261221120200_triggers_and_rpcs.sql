-- Triggers (accounts, ownership, default labels, integrity rules, activity)
-- and the RPCs the client and the admin-users function call.
-- Trigger functions live in `private`: they are never callable over the API.

-- Accounts -------------------------------------------------------------------
-- Users are created by the admin-users Edge Function with user_metadata
-- { username, display_name }. The username check constraint rejects bad
-- values, which also rolls back the auth user insert.
-- Login emails are synthetic: <username>@users.kyrosdev.github.io (the same
-- constant is in src/lib/auth.ts and supabase/functions/_shared/common.ts).

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  colors text[] := array['slate', 'red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet', 'pink'];
  uname text;
  display text;
begin
  uname := lower(coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'username'), ''),
    split_part(coalesce(new.email, ''), '@', 1)));
  display := coalesce(nullif(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), ''), uname);
  insert into public.profiles (id, username, display_name, avatar_color)
  values (new.id, uname, left(display, 60), colors[1 + floor(random() * array_length(colors, 1))::int]);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- The login email always follows profiles.username. Nobody can point an
-- account at another address (for example through the user's own
-- updateUser({ email }) flow); a username change by an admin updates the
-- profile first, then the auth email.
create or replace function private.guard_auth_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from (
    select p.username || '@users.kyrosdev.github.io' from public.profiles p where p.id = new.id
  ) then
    raise exception 'O e-mail de login segue o nome de usuário e não pode ser alterado.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger guard_auth_email
  before update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function private.guard_auth_email();

-- The site always keeps at least one active admin.
create or replace function private.guard_last_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.is_admin and not old.disabled
     and (tg_op = 'DELETE' or not new.is_admin or new.disabled)
     and not exists (
       select 1 from public.profiles p
       where p.id <> old.id and p.is_admin and not p.disabled
     ) then
    raise exception 'O site precisa de pelo menos um administrador ativo.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger guard_last_admin
  before update of is_admin, disabled or delete on public.profiles
  for each row execute function private.guard_last_admin();

-- Your own full profile (other users only see the public columns).
create or replace function public.my_profile()
returns setof public.profiles
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.profiles where id = (select auth.uid());
$$;

-- Every account with admin-only fields, for the admin panel.
create or replace function public.admin_list_users()
returns setof public.profiles
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_site_admin() then
    raise exception 'Só administradores.' using errcode = '42501';
  end if;
  return query select * from public.profiles order by display_name;
end;
$$;

-- First-run setup -------------------------------------------------------------

-- Public: the login page shows the one-time "Criar administrador" form only
-- while the setup latch is open and no account exists at all.
create or replace function public.needs_setup()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not (select s.bootstrapped from private.app_state s)
    and not exists (select 1 from auth.users);
$$;

-- Service role only (admin-users function, after it created the account).
-- Promotes `p_user` when the latch is still open and that account is the
-- only one. Closes the latch for good in the same transaction. The advisory
-- lock serializes concurrent attempts.
create or replace function public.promote_first_admin(p_user uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('gamedev-board:first-admin'));
  if (select s.bootstrapped from private.app_state s) then
    return false;
  end if;
  if (select count(*) from auth.users) <> 1
     or not exists (select 1 from auth.users u where u.id = p_user) then
    return false;
  end if;
  update public.profiles set is_admin = true where id = p_user;
  if not found then
    return false;
  end if;
  update private.app_state set bootstrapped = true;
  return true;
end;
$$;

-- Service role only: ends every session of a disabled account, so its
-- refresh tokens stop working at once. Best effort: if this database role
-- may not write to the auth schema, it returns false and the ban plus the
-- is_active_user() checks still apply.
create or replace function public.revoke_user_sessions(p_user uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from auth.refresh_tokens where user_id = p_user::text;
  delete from auth.sessions where user_id = p_user;
  return true;
exception when others then
  raise warning 'revoke_user_sessions failed: %', sqlerrm;
  return false;
end;
$$;

-- Workspaces -----------------------------------------------------------------

create or replace function private.handle_new_workspace()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.created_by is not null then
    insert into public.workspace_members (workspace_id, user_id, role)
    values (new.id, new.created_by, 'owner')
    on conflict (workspace_id, user_id) do update set role = 'owner';
  end if;
  return null;
end;
$$;

create trigger on_workspace_created
  after insert on public.workspaces
  for each row execute function private.handle_new_workspace();

-- Only site admins create workspaces. A plain insert could not return the
-- new row (the owner membership that makes it visible comes from the
-- trigger above), so creation goes through this function.
create or replace function public.create_workspace(p_name text)
returns public.workspaces
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws public.workspaces;
begin
  if not private.is_site_admin() then
    raise exception 'Só administradores do site criam workspaces.' using errcode = '42501';
  end if;
  insert into public.workspaces (name, created_by)
  values (btrim(p_name), (select auth.uid()))
  returning * into ws;
  return ws;
end;
$$;

-- Member management --------------------------------------------------------
-- Workspace owners/admins manage their workspace; site admins manage any.

-- People that can be added to `p_workspace`: for site admins and for
-- owners/admins of that workspace only.
create or replace function public.directory_users(p_workspace uuid)
returns table (id uuid, username text, display_name text, avatar_color text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (private.is_site_admin() or private.is_workspace_admin(p_workspace)) then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  return query
    select p.id, p.username, p.display_name, p.avatar_color
    from public.profiles p
    where not p.disabled
    order by p.display_name;
end;
$$;

create or replace function public.add_workspace_member(p_workspace uuid, p_user uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (private.is_workspace_admin(p_workspace) or private.is_site_admin()) then
    raise exception 'Só o dono, um admin do workspace ou um admin do site pode adicionar membros.' using errcode = '42501';
  end if;
  if p_role not in ('admin', 'member') and not (p_role = 'owner' and private.is_site_admin()) then
    raise exception 'Papel inválido.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_user and not disabled) then
    raise exception 'Usuário não encontrado.' using errcode = 'P0002';
  end if;
  insert into public.workspace_members (workspace_id, user_id, role)
  values (p_workspace, p_user, p_role)
  on conflict (workspace_id, user_id) do nothing;
  if not found then
    raise exception 'Essa pessoa já é membro.' using errcode = '23505';
  end if;
end;
$$;

-- Removes what a departing member leaves behind on the workspace's cards.
create or replace function private.cleanup_departed_member(p_workspace uuid, p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.card_members cm
  using public.cards c, public.boards b
  where cm.card_id = c.id and c.board_id = b.id
    and b.workspace_id = p_workspace and cm.user_id = p_user;
  delete from public.board_stars s
  using public.boards b
  where s.board_id = b.id and b.workspace_id = p_workspace and s.user_id = p_user;
$$;

create or replace function public.set_member_role(p_workspace uuid, p_user uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_role text;
  target_role text;
  site_admin boolean := private.is_site_admin();
begin
  select role into caller_role from public.workspace_members
  where workspace_id = p_workspace and user_id = (select auth.uid());
  if not site_admin and (caller_role is distinct from 'owner' or not private.is_active_user()) then
    raise exception 'Só o dono pode mudar papéis.' using errcode = '42501';
  end if;
  if p_role not in ('admin', 'member') and not (p_role = 'owner' and site_admin) then
    raise exception 'Papel inválido.' using errcode = '22023';
  end if;
  select role into target_role from public.workspace_members
  where workspace_id = p_workspace and user_id = p_user;
  if target_role is null then
    raise exception 'Membro não encontrado.' using errcode = 'P0002';
  end if;
  if target_role = 'owner' and not site_admin then
    raise exception 'O papel do dono não pode ser alterado.' using errcode = '42501';
  end if;
  if target_role = 'owner' and p_role <> 'owner' and not exists (
    select 1 from public.workspace_members
    where workspace_id = p_workspace and role = 'owner' and user_id <> p_user
  ) then
    raise exception 'O workspace precisa de pelo menos um dono.' using errcode = '42501';
  end if;
  update public.workspace_members set role = p_role
  where workspace_id = p_workspace and user_id = p_user;
end;
$$;

create or replace function public.remove_member(p_workspace uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_role text;
  target_role text;
  site_admin boolean := private.is_site_admin();
begin
  select role into caller_role from public.workspace_members
  where workspace_id = p_workspace and user_id = (select auth.uid());
  if not site_admin and (caller_role is null or caller_role not in ('owner', 'admin') or not private.is_active_user()) then
    raise exception 'Só o dono ou um admin pode remover membros.' using errcode = '42501';
  end if;
  if p_user = (select auth.uid()) then
    raise exception 'Use "Sair do workspace" para sair.' using errcode = '22023';
  end if;
  select role into target_role from public.workspace_members
  where workspace_id = p_workspace and user_id = p_user;
  if target_role is null then
    raise exception 'Membro não encontrado.' using errcode = 'P0002';
  end if;
  if not site_admin and (target_role = 'owner' or (caller_role = 'admin' and target_role = 'admin')) then
    raise exception 'Você não pode remover este membro.' using errcode = '42501';
  end if;
  if target_role = 'owner' and not exists (
    select 1 from public.workspace_members
    where workspace_id = p_workspace and role = 'owner' and user_id <> p_user
  ) then
    raise exception 'O workspace precisa de pelo menos um dono.' using errcode = '42501';
  end if;
  delete from public.workspace_members where workspace_id = p_workspace and user_id = p_user;
  perform private.cleanup_departed_member(p_workspace, p_user);
end;
$$;

create or replace function public.leave_workspace(p_workspace uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_role text;
begin
  select role into caller_role from public.workspace_members
  where workspace_id = p_workspace and user_id = (select auth.uid());
  if caller_role is null then
    raise exception 'Você não é membro deste workspace.' using errcode = 'P0002';
  end if;
  if caller_role = 'owner' and not exists (
    select 1 from public.workspace_members
    where workspace_id = p_workspace and role = 'owner' and user_id <> (select auth.uid())
  ) then
    raise exception 'Você é o único dono: não pode sair do workspace.' using errcode = '42501';
  end if;
  delete from public.workspace_members
  where workspace_id = p_workspace and user_id = (select auth.uid());
  perform private.cleanup_departed_member(p_workspace, (select auth.uid()));
end;
$$;

-- Default labels on new boards ------------------------------------------------

create or replace function private.seed_board_labels()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.labels (board_id, name, color)
  select new.id, '', c
  from unnest(array['green', 'yellow', 'orange', 'red', 'purple', 'blue']) as c;
  return null;
end;
$$;

create trigger on_board_created
  after insert on public.boards
  for each row execute function private.seed_board_labels();

-- Integrity rules ------------------------------------------------------------

create or replace function private.boards_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.created_by := old.created_by;
  if new.workspace_id is distinct from old.workspace_id then
    raise exception 'Um quadro não muda de workspace.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger boards_before_update
  before update on public.boards
  for each row execute function private.boards_before_update();

create or replace function private.cards_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    new.created_by := old.created_by;
    if new.board_id is distinct from old.board_id
       and private.board_workspace(new.board_id) is distinct from private.board_workspace(old.board_id) then
      raise exception 'O cartão só pode ir para quadros do mesmo workspace.' using errcode = '42501';
    end if;
  end if;
  -- The cover image must be one of this card's own attachments.
  if new.cover_attachment_id is not null and not exists (
    select 1 from public.attachments a where a.id = new.cover_attachment_id and a.card_id = new.id
  ) then
    raise exception 'A capa precisa ser um anexo deste cartão.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger cards_before_write
  before insert or update on public.cards
  for each row execute function private.cards_before_write();

-- Labels belong to a board: drop the old board's labels after a move.
create or replace function private.cards_after_board_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.card_labels cl
  using public.labels l
  where cl.card_id = new.id and l.id = cl.label_id and l.board_id <> new.board_id;
  return null;
end;
$$;

create trigger cards_after_board_change
  after update of board_id on public.cards
  for each row
  when (old.board_id is distinct from new.board_id)
  execute function private.cards_after_board_change();

-- A card can only carry labels of its own board.
create or replace function private.card_labels_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.cards c join public.labels l on l.board_id = c.board_id
    where c.id = new.card_id and l.id = new.label_id
  ) then
    raise exception 'A etiqueta é de outro quadro.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger card_labels_check
  before insert or update on public.card_labels
  for each row execute function private.card_labels_check();

-- Attachment rows must point at the card's own storage folder:
-- <workspace_id>/<card_id>/<file>.
create or replace function private.attachments_check_path()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  prefix text;
begin
  select b.workspace_id::text || '/' || c.id::text || '/' into prefix
  from public.cards c join public.boards b on b.id = c.board_id
  where c.id = new.card_id;
  if prefix is null
     or left(new.storage_path, length(prefix)) <> prefix
     or length(new.storage_path) = length(prefix)
     or position('/' in substr(new.storage_path, length(prefix) + 1)) > 0 then
    raise exception 'Caminho de anexo inválido.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger attachments_check_path
  before insert or update on public.attachments
  for each row execute function private.attachments_check_path();

-- Activity -----------------------------------------------------------------
-- Written by triggers so the client cannot fake or forget it.

create or replace function private.log_card_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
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

  return null;
end;
$$;

create trigger cards_activity
  after insert or update on public.cards
  for each row execute function private.log_card_activity();

create or replace function private.log_card_member_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.activity (board_id, card_id, user_id, type, data)
  select c.board_id, c.id, (select auth.uid()), 'member_added', jsonb_build_object(
    'title', c.title,
    'member_id', new.user_id,
    'member_name', (select p.display_name from public.profiles p where p.id = new.user_id))
  from public.cards c where c.id = new.card_id;
  return null;
end;
$$;

create trigger card_members_activity
  after insert on public.card_members
  for each row execute function private.log_card_member_activity();

create or replace function private.log_comment_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.activity (board_id, card_id, user_id, type, data)
  select c.board_id, c.id, new.user_id, 'comment_added', jsonb_build_object(
    'title', c.title,
    'excerpt', left(new.body, 140))
  from public.cards c where c.id = new.card_id;
  return null;
end;
$$;

create trigger comments_activity
  after insert on public.comments
  for each row execute function private.log_comment_activity();

create or replace function private.log_checklist_item_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.activity (board_id, card_id, user_id, type, data)
  select c.board_id, c.id, (select auth.uid()), 'checklist_item_done', jsonb_build_object(
    'title', c.title,
    'item', new.text)
  from public.checklists cl
  join public.cards c on c.id = cl.card_id
  where cl.id = new.checklist_id;
  return null;
end;
$$;

create trigger checklist_items_activity
  after update of done on public.checklist_items
  for each row
  when (new.done and not old.done)
  execute function private.log_checklist_item_activity();

-- Function privileges -----------------------------------------------------------
-- Supabase grants EXECUTE on new public functions to anon and authenticated.
-- Lock every RPC down to the roles that need it.

revoke execute on function public.my_profile() from public, anon;
revoke execute on function public.admin_list_users() from public, anon;
revoke execute on function public.needs_setup() from public;
revoke execute on function public.promote_first_admin(uuid) from public, anon, authenticated;
revoke execute on function public.revoke_user_sessions(uuid) from public, anon, authenticated;
revoke execute on function public.create_workspace(text) from public, anon;
revoke execute on function public.directory_users(uuid) from public, anon;
revoke execute on function public.add_workspace_member(uuid, uuid, text) from public, anon;
revoke execute on function public.set_member_role(uuid, uuid, text) from public, anon;
revoke execute on function public.remove_member(uuid, uuid) from public, anon;
revoke execute on function public.leave_workspace(uuid) from public, anon;

grant execute on function public.needs_setup() to anon, authenticated, service_role;
grant execute on function public.promote_first_admin(uuid) to service_role;
grant execute on function public.revoke_user_sessions(uuid) to service_role;
grant execute on function public.my_profile() to authenticated;
grant execute on function public.admin_list_users() to authenticated;
grant execute on function public.create_workspace(text) to authenticated;
grant execute on function public.directory_users(uuid) to authenticated;
grant execute on function public.add_workspace_member(uuid, uuid, text) to authenticated;
grant execute on function public.set_member_role(uuid, uuid, text) to authenticated;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
grant execute on function public.leave_workspace(uuid) to authenticated;

-- Trigger functions and private helpers are not callable by API roles
-- (`private` revokes EXECUTE by default; this makes it explicit).
revoke execute on all functions in schema private from public, anon;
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
