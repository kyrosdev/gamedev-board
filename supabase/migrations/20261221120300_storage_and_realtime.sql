-- Attachments bucket and realtime (database broadcast + presence).

-- Storage ------------------------------------------------------------------
-- Private bucket. Object paths: <workspace_id>/<card_id>/<uuid>-<filename>

insert into storage.buckets (id, name, public)
values ('attachments', 'attachments', false)
on conflict (id) do nothing;

-- 10 MB per file. The column is set only when this storage version has it.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit'
  ) then
    execute 'update storage.buckets set file_size_limit = 10485760 where id = ''attachments''';
  end if;
end;
$$;

-- True when `path` is <workspace>/<card>/<file>, the card belongs to that
-- workspace and the current user is a member of it.
create or replace function private.can_access_attachment_path(path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  ws_part text := split_part(path, '/', 1);
  card_part text := split_part(path, '/', 2);
begin
  if ws_part !~ uuid_re or card_part !~ uuid_re or split_part(path, '/', 3) = '' then
    return false;
  end if;
  return exists (
    select 1
    from public.cards c
    join public.boards b on b.id = c.board_id
    where c.id = card_part::uuid and b.workspace_id = ws_part::uuid
  ) and private.is_workspace_member(ws_part::uuid);
end;
$$;

grant execute on function private.can_access_attachment_path(text) to authenticated;

create policy attachments_objects_select on storage.objects
  for select to authenticated
  using (bucket_id = 'attachments' and private.can_access_attachment_path(name));
create policy attachments_objects_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'attachments' and private.can_access_attachment_path(name));
create policy attachments_objects_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'attachments' and private.can_access_attachment_path(name));

-- Service role only (admin-users, before deleting an account): Auth refuses
-- to delete a user who owns Storage objects. The files belong to cards, so
-- they stay; only the ownership is cleared.
create or replace function public.release_storage_objects(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'storage' and table_name = 'objects' and column_name = 'owner_id') then
    execute 'update storage.objects set owner_id = null where owner_id = $1' using p_user::text;
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'storage' and table_name = 'objects' and column_name = 'owner') then
    execute 'update storage.objects set owner = null where owner = $1' using p_user;
  end if;
end;
$$;

revoke execute on function public.release_storage_objects(uuid) from public, anon, authenticated;
grant execute on function public.release_storage_objects(uuid) to service_role;

-- Realtime -----------------------------------------------------------------
-- Private broadcast channels, one per scope:
--   board:<board_id>          everything shown on an open board or card
--   workspace:<workspace_id>  board list, workspace name and members
--   user:<user_id>            your own memberships (added to or removed from
--                             a workspace)
-- Triggers below send a small "change" event for every insert, update and
-- delete; clients refetch what they show. This avoids two postgres_changes
-- limits: DELETE events cannot be filtered and carry only primary keys under
-- RLS, and child tables (comments, checklist items...) have no board_id.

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
  return false;
end;
$$;

grant execute on function private.can_access_realtime_topic(text) to authenticated;

-- Join a channel: receive broadcasts and presence.
create policy app_channel_receive on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and private.can_access_realtime_topic((select realtime.topic()))
  );

-- Track your own presence on a board channel. Clients never send broadcasts.
create policy board_channel_presence on realtime.messages
  for insert to authenticated
  with check (
    realtime.messages.extension = 'presence'
    and (select realtime.topic()) like 'board:%'
    and private.can_access_realtime_topic((select realtime.topic()))
  );

create or replace function private.send_change(topic text, tbl text, op text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- realtime.send(payload, event, topic, private)
  perform realtime.send(jsonb_build_object('table', tbl, 'op', op), 'change', topic, true);
exception when others then
  -- Never fail the user's write because of realtime.
  raise warning 'broadcast to % failed: %', topic, sqlerrm;
end;
$$;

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
  board uuid;
  topic text;
begin
  case tg_table_name
    when 'workspaces' then
      topics := array['workspace:' || (rec ->> 'id')];
    when 'workspace_members' then
      topics := array['workspace:' || (rec ->> 'workspace_id'), 'user:' || (rec ->> 'user_id')];
    when 'boards' then
      topics := array['board:' || (rec ->> 'id'), 'workspace:' || (rec ->> 'workspace_id')];
    when 'lists', 'labels' then
      topics := array['board:' || (rec ->> 'board_id')];
    when 'cards' then
      topics := array['board:' || (rec ->> 'board_id')];
      if prev is not null and (prev ->> 'board_id') is distinct from (rec ->> 'board_id') then
        topics := topics || ('board:' || (prev ->> 'board_id'));
      end if;
    when 'checklist_items' then
      board := private.card_board(private.checklist_card((rec ->> 'checklist_id')::uuid));
      if board is not null then
        topics := array['board:' || board::text];
      end if;
    else
      -- card_labels, card_members, checklists, comments, attachments
      board := private.card_board((rec ->> 'card_id')::uuid);
      if board is not null then
        topics := array['board:' || board::text];
      end if;
  end case;

  foreach topic in array topics loop
    perform private.send_change(topic, tg_table_name, tg_op);
  end loop;
  return null;
end;
$$;

create trigger workspaces_broadcast after update on public.workspaces
  for each row execute function private.broadcast_change();
create trigger workspace_members_broadcast after insert or update or delete on public.workspace_members
  for each row execute function private.broadcast_change();
create trigger boards_broadcast after insert or update or delete on public.boards
  for each row execute function private.broadcast_change();
create trigger lists_broadcast after insert or update or delete on public.lists
  for each row execute function private.broadcast_change();
create trigger cards_broadcast after insert or update or delete on public.cards
  for each row execute function private.broadcast_change();
create trigger labels_broadcast after insert or update or delete on public.labels
  for each row execute function private.broadcast_change();
create trigger card_labels_broadcast after insert or update or delete on public.card_labels
  for each row execute function private.broadcast_change();
create trigger card_members_broadcast after insert or update or delete on public.card_members
  for each row execute function private.broadcast_change();
create trigger checklists_broadcast after insert or update or delete on public.checklists
  for each row execute function private.broadcast_change();
create trigger checklist_items_broadcast after insert or update or delete on public.checklist_items
  for each row execute function private.broadcast_change();
create trigger comments_broadcast after insert or update or delete on public.comments
  for each row execute function private.broadcast_change();
create trigger attachments_broadcast after insert or update or delete on public.attachments
  for each row execute function private.broadcast_change();
