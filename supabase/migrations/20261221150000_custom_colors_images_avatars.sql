-- Custom colors, background images, workspace images, card cover size and
-- profile photos.

-- Colors: a palette key (or preset id) or any #rrggbb -----------------------
-- Existing keys stay valid: they all match the key pattern.

alter table public.boards drop constraint if exists boards_background_check;
alter table public.boards add constraint boards_background_check
  check (background ~ '^(#[0-9a-fA-F]{6}|[a-z][a-z0-9-]{0,39})$');

alter table public.cards drop constraint if exists cards_cover_color_check;
alter table public.cards add constraint cards_cover_color_check
  check (cover_color is null or cover_color ~ '^(#[0-9a-fA-F]{6}|[a-z][a-z0-9-]{0,39})$');

alter table public.labels drop constraint if exists labels_color_check;
alter table public.labels add constraint labels_color_check
  check (color ~ '^(#[0-9a-fA-F]{6}|[a-z][a-z0-9-]{0,39})$');

alter table public.profiles drop constraint if exists profiles_avatar_color_check;
alter table public.profiles add constraint profiles_avatar_color_check
  check (avatar_color ~ '^(#[0-9a-fA-F]{6}|[a-z][a-z0-9-]{0,39})$');

-- New columns ----------------------------------------------------------------

-- Board background image (bucket "backgrounds"). When set it wins over
-- `background`, which stays as the fallback color or preset.
alter table public.boards
  add column background_path text
    check (background_path is null or background_path ~ '^[0-9a-f-]{36}/boards/[^/]+$'),
  add column background_thumb_path text
    check (background_thumb_path is null or background_thumb_path ~ '^[0-9a-f-]{36}/boards/[^/]+$');

-- Workspace icon (letter on color by default, or an image) and banner.
alter table public.workspaces
  add column icon_color text not null default 'blue'
    check (icon_color ~ '^(#[0-9a-fA-F]{6}|[a-z][a-z0-9-]{0,39})$'),
  add column icon_path text
    check (icon_path is null or icon_path ~ '^[0-9a-f-]{36}/workspace/[^/]+$'),
  add column banner_path text
    check (banner_path is null or banner_path ~ '^[0-9a-f-]{36}/workspace/[^/]+$');

-- Card cover: "normal" (strip on top) or "full" (image fills the card).
alter table public.cards
  add column cover_size text not null default 'normal' check (cover_size in ('normal', 'full'));

-- Profile photo (bucket "avatars", path <user_id>/<file>).
alter table public.profiles
  add column avatar_path text
    check (avatar_path is null or avatar_path ~ ('^' || id::text || '/[^/]+$'));

-- Folder of a stored image must be the row's workspace.
create or replace function private.check_board_image_paths()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.background_path is not null and split_part(new.background_path, '/', 1) <> new.workspace_id::text)
     or (new.background_thumb_path is not null and split_part(new.background_thumb_path, '/', 1) <> new.workspace_id::text) then
    raise exception 'Imagem de outro workspace.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function private.check_workspace_image_paths()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.icon_path is not null and split_part(new.icon_path, '/', 1) <> new.id::text)
     or (new.banner_path is not null and split_part(new.banner_path, '/', 1) <> new.id::text) then
    raise exception 'Imagem de outro workspace.' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function private.check_board_image_paths(), private.check_workspace_image_paths()
  from public, anon, authenticated;

create trigger boards_check_image_paths
  before insert or update of background_path, background_thumb_path on public.boards
  for each row execute function private.check_board_image_paths();
create trigger workspaces_check_image_paths
  before insert or update of icon_path, banner_path on public.workspaces
  for each row execute function private.check_workspace_image_paths();

-- Profiles: the photo path is public like the name; only the owner sets it.
grant select (avatar_path) on public.profiles to authenticated;
grant update (avatar_path) on public.profiles to authenticated;

-- Live: a new photo reaches the person's workspaces like a new name does.
drop trigger if exists profiles_broadcast on public.profiles;
create trigger profiles_broadcast after update of display_name, avatar_color, avatar_path on public.profiles
  for each row execute function private.broadcast_profile_change();

create or replace function private.broadcast_profile_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws uuid;
begin
  if new.display_name is not distinct from old.display_name
     and new.avatar_color is not distinct from old.avatar_color
     and new.avatar_path is not distinct from old.avatar_path then
    return null;
  end if;
  for ws in select workspace_id from public.workspace_members where user_id = new.id loop
    perform private.send_change('workspace:' || ws::text, 'profiles', 'UPDATE');
  end loop;
  return null;
end;
$$;

-- Storage buckets --------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('backgrounds', 'backgrounds', false), ('avatars', 'avatars', false)
on conflict (id) do nothing;

do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit') then
    execute 'update storage.buckets set file_size_limit = 5242880 where id = ''backgrounds''';
    execute 'update storage.buckets set file_size_limit = 2097152 where id = ''avatars''';
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'storage' and table_name = 'buckets' and column_name = 'allowed_mime_types') then
    execute 'update storage.buckets set allowed_mime_types = array[''image/png'', ''image/jpeg'', ''image/webp'', ''image/gif'']
             where id in (''backgrounds'', ''avatars'')';
  end if;
end;
$$;

-- backgrounds: <workspace_id>/boards/<file> (any member writes),
--              <workspace_id>/workspace/<file> (workspace admins, site admins).
create or replace function private.can_read_background(path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  ws text := split_part(path, '/', 1);
begin
  if ws !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return private.is_workspace_member(ws::uuid) or private.is_site_admin();
end;
$$;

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
    return private.is_workspace_member(ws::uuid) or private.is_site_admin();
  elsif area = 'workspace' then
    return private.is_workspace_admin(ws::uuid) or private.is_site_admin();
  end if;
  return false;
end;
$$;

-- avatars: <user_id>/<file>. The owner writes; people who share a workspace
-- with the owner (and site admins) read.
create or replace function private.can_read_avatar(path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  owner_part text := split_part(path, '/', 1);
begin
  if owner_part !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return private.is_active_user() and (
    owner_part::uuid = (select auth.uid())
    or private.shares_workspace(owner_part::uuid)
    or private.is_site_admin()
  );
end;
$$;

create or replace function private.can_write_avatar(path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_active_user()
    and split_part(path, '/', 1) = (select auth.uid())::text
    and split_part(path, '/', 2) <> ''
    and split_part(path, '/', 3) = '';
$$;

revoke execute on function private.can_read_background(text), private.can_write_background(text),
  private.can_read_avatar(text), private.can_write_avatar(text) from public, anon;
grant execute on function private.can_read_background(text), private.can_write_background(text),
  private.can_read_avatar(text), private.can_write_avatar(text) to authenticated;

create policy backgrounds_objects_select on storage.objects
  for select to authenticated
  using (bucket_id = 'backgrounds' and private.can_read_background(name));
create policy backgrounds_objects_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'backgrounds' and private.can_write_background(name));
create policy backgrounds_objects_update on storage.objects
  for update to authenticated
  using (bucket_id = 'backgrounds' and private.can_write_background(name))
  with check (bucket_id = 'backgrounds' and private.can_write_background(name));
create policy backgrounds_objects_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'backgrounds' and private.can_write_background(name));

create policy avatars_objects_select on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and private.can_read_avatar(name));
create policy avatars_objects_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and private.can_write_avatar(name));
create policy avatars_objects_update on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and private.can_write_avatar(name))
  with check (bucket_id = 'avatars' and private.can_write_avatar(name));
create policy avatars_objects_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and private.can_write_avatar(name));

-- The people directory also returns the photo (new return type: drop first).
drop function if exists public.directory_users(uuid);
create function public.directory_users(p_workspace uuid)
returns table (id uuid, username text, display_name text, avatar_color text, avatar_path text)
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
    select p.id, p.username, p.display_name, p.avatar_color, p.avatar_path
    from public.profiles p
    where not p.disabled
    order by p.display_name;
end;
$$;

revoke execute on function public.directory_users(uuid) from public, anon;
grant execute on function public.directory_users(uuid) to authenticated;
