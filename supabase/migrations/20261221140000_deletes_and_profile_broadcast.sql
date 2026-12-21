-- Workspace deletion (site admins only), live delete events for workspaces,
-- and live profile changes (display name, avatar color).

-- Workspaces: only site admins delete. Everything inside cascades.
create policy workspaces_delete on public.workspaces
  for delete to authenticated
  using (private.is_site_admin());

-- Tell open pages when a workspace goes away (updates were already sent).
drop trigger if exists workspaces_broadcast on public.workspaces;
create trigger workspaces_broadcast after update or delete on public.workspaces
  for each row execute function private.broadcast_change();

-- Profile changes reach every workspace the person belongs to, so member
-- avatars, card members and comment authors refresh for other viewers.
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
     and new.avatar_color is not distinct from old.avatar_color then
    return null;
  end if;
  for ws in select workspace_id from public.workspace_members where user_id = new.id loop
    perform private.send_change('workspace:' || ws::text, 'profiles', 'UPDATE');
  end loop;
  return null;
end;
$$;

revoke execute on function private.broadcast_profile_change() from public, anon, authenticated;

create trigger profiles_broadcast after update of display_name, avatar_color on public.profiles
  for each row execute function private.broadcast_profile_change();
