-- Viewer role ("Visualizador"): reads everything a member reads, comments,
-- stars boards and edits their own profile. Cannot write boards, lists,
-- labels, cards or anything inside a card, nor storage objects, members or
-- settings. Owners, admins and members keep their rights.
-- Reads, comments, stars and realtime topics keep the access helpers;
-- every content write now goes through the edit helpers below.

-- Role constraint ---------------------------------------------------------------

alter table public.workspace_members drop constraint if exists workspace_members_role_check;
alter table public.workspace_members add constraint workspace_members_role_check
  check (role in ('owner', 'admin', 'member', 'viewer'));

-- Edit helpers -------------------------------------------------------------------

-- Active user with a role that may edit content in `ws` (not a viewer).
create or replace function private.can_edit_workspace(ws uuid)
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
      and m.role in ('owner', 'admin', 'member')
  );
$$;

create or replace function private.can_edit_board(board uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.can_edit_workspace(private.board_workspace(board)), false);
$$;

create or replace function private.can_edit_card(card uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.can_edit_board(private.card_board(card)), false);
$$;

-- Attachment objects: same path rules as reading, plus edit rights.
create or replace function private.can_write_attachment_path(path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can_access_attachment_path(path) then
    return false;
  end if;
  return private.can_edit_workspace(split_part(path, '/', 1)::uuid);
end;
$$;

revoke execute on function private.can_edit_workspace(uuid), private.can_edit_board(uuid),
  private.can_edit_card(uuid), private.can_write_attachment_path(text) from public, anon;
grant execute on function private.can_edit_workspace(uuid), private.can_edit_board(uuid),
  private.can_edit_card(uuid), private.can_write_attachment_path(text) to authenticated;

-- Background images: board images need edit rights (workspace images stay
-- admin only). Same signature, so the storage policies pick it up.
create or replace function private.can_write_background(path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  ws text := split_part(path, '/', 1);
  area text := split_part(path, '/', 2);
begin
  if ws !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     or split_part(path, '/', 3) = '' or split_part(path, '/', 4) <> '' then
    return false;
  end if;
  if area = 'boards' then
    return private.can_edit_workspace(ws::uuid) or private.is_site_admin();
  elsif area = 'workspace' then
    return private.is_workspace_admin(ws::uuid) or private.is_site_admin();
  end if;
  return false;
end;
$$;

-- Table policies -------------------------------------------------------------------

-- boards (delete stays owners/admins/site admins).
drop policy if exists boards_insert on public.boards;
create policy boards_insert on public.boards
  for insert to authenticated
  with check (private.can_edit_workspace(workspace_id) and created_by = (select auth.uid()));
drop policy if exists boards_update on public.boards;
create policy boards_update on public.boards
  for update to authenticated
  using (private.can_edit_workspace(workspace_id))
  with check (private.can_edit_workspace(workspace_id));

-- lists (delete stays owners/admins).
drop policy if exists lists_insert on public.lists;
create policy lists_insert on public.lists
  for insert to authenticated
  with check (private.can_edit_board(board_id));
drop policy if exists lists_update on public.lists;
create policy lists_update on public.lists
  for update to authenticated
  using (private.can_edit_board(board_id))
  with check (private.can_edit_board(board_id));

-- labels: split the old "for all" policy.
drop policy if exists labels_all on public.labels;
drop policy if exists labels_select on public.labels;
create policy labels_select on public.labels
  for select to authenticated
  using (private.can_access_board(board_id));
drop policy if exists labels_insert on public.labels;
create policy labels_insert on public.labels
  for insert to authenticated
  with check (private.can_edit_board(board_id));
drop policy if exists labels_update on public.labels;
create policy labels_update on public.labels
  for update to authenticated
  using (private.can_edit_board(board_id))
  with check (private.can_edit_board(board_id));
drop policy if exists labels_delete on public.labels;
create policy labels_delete on public.labels
  for delete to authenticated
  using (private.can_edit_board(board_id));

-- cards (also covers, release links and moves).
drop policy if exists cards_insert on public.cards;
create policy cards_insert on public.cards
  for insert to authenticated
  with check (private.can_edit_board(board_id) and created_by = (select auth.uid()));
drop policy if exists cards_update on public.cards;
create policy cards_update on public.cards
  for update to authenticated
  using (private.can_edit_board(board_id))
  with check (private.can_edit_board(board_id));
drop policy if exists cards_delete on public.cards;
create policy cards_delete on public.cards
  for delete to authenticated
  using (private.can_edit_board(board_id));

-- card_labels: split.
drop policy if exists card_labels_all on public.card_labels;
drop policy if exists card_labels_select on public.card_labels;
create policy card_labels_select on public.card_labels
  for select to authenticated
  using (private.can_access_card(card_id));
drop policy if exists card_labels_insert on public.card_labels;
create policy card_labels_insert on public.card_labels
  for insert to authenticated
  with check (private.can_edit_card(card_id));
drop policy if exists card_labels_update on public.card_labels;
create policy card_labels_update on public.card_labels
  for update to authenticated
  using (private.can_edit_card(card_id))
  with check (private.can_edit_card(card_id));
drop policy if exists card_labels_delete on public.card_labels;
create policy card_labels_delete on public.card_labels
  for delete to authenticated
  using (private.can_edit_card(card_id));

-- card_members
drop policy if exists card_members_insert on public.card_members;
create policy card_members_insert on public.card_members
  for insert to authenticated
  with check (private.can_edit_card(card_id) and private.is_card_workspace_member(card_id, user_id));
drop policy if exists card_members_delete on public.card_members;
create policy card_members_delete on public.card_members
  for delete to authenticated
  using (private.can_edit_card(card_id));

-- checklists: split.
drop policy if exists checklists_all on public.checklists;
drop policy if exists checklists_select on public.checklists;
create policy checklists_select on public.checklists
  for select to authenticated
  using (private.can_access_card(card_id));
drop policy if exists checklists_insert on public.checklists;
create policy checklists_insert on public.checklists
  for insert to authenticated
  with check (private.can_edit_card(card_id));
drop policy if exists checklists_update on public.checklists;
create policy checklists_update on public.checklists
  for update to authenticated
  using (private.can_edit_card(card_id))
  with check (private.can_edit_card(card_id));
drop policy if exists checklists_delete on public.checklists;
create policy checklists_delete on public.checklists
  for delete to authenticated
  using (private.can_edit_card(card_id));

-- checklist_items: split.
drop policy if exists checklist_items_all on public.checklist_items;
drop policy if exists checklist_items_select on public.checklist_items;
create policy checklist_items_select on public.checklist_items
  for select to authenticated
  using (private.can_access_card(private.checklist_card(checklist_id)));
drop policy if exists checklist_items_insert on public.checklist_items;
create policy checklist_items_insert on public.checklist_items
  for insert to authenticated
  with check (private.can_edit_card(private.checklist_card(checklist_id)));
drop policy if exists checklist_items_update on public.checklist_items;
create policy checklist_items_update on public.checklist_items
  for update to authenticated
  using (private.can_edit_card(private.checklist_card(checklist_id)))
  with check (private.can_edit_card(private.checklist_card(checklist_id)));
drop policy if exists checklist_items_delete on public.checklist_items;
create policy checklist_items_delete on public.checklist_items
  for delete to authenticated
  using (private.can_edit_card(private.checklist_card(checklist_id)));

-- attachments
drop policy if exists attachments_insert on public.attachments;
create policy attachments_insert on public.attachments
  for insert to authenticated
  with check (private.can_edit_card(card_id) and uploaded_by = (select auth.uid()));
drop policy if exists attachments_delete on public.attachments;
create policy attachments_delete on public.attachments
  for delete to authenticated
  using (private.can_edit_card(card_id));

-- Storage: attachment objects need edit rights to write.
drop policy if exists attachments_objects_insert on storage.objects;
create policy attachments_objects_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'attachments' and private.can_write_attachment_path(name));
drop policy if exists attachments_objects_delete on storage.objects;
create policy attachments_objects_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'attachments' and private.can_write_attachment_path(name));

-- Member management: accept 'viewer'. Same rules as before otherwise.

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
  if p_role not in ('admin', 'member', 'viewer') and not (p_role = 'owner' and private.is_site_admin()) then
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
  if p_role not in ('admin', 'member', 'viewer') and not (p_role = 'owner' and site_admin) then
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

revoke execute on function public.add_workspace_member(uuid, uuid, text) from public, anon;
revoke execute on function public.set_member_role(uuid, uuid, text) from public, anon;
grant execute on function public.add_workspace_member(uuid, uuid, text) to authenticated;
grant execute on function public.set_member_role(uuid, uuid, text) to authenticated;
