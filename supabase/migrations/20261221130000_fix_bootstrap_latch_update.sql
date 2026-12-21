-- Fix: requests through the Data API run with pg_safeupdate, which rejects an
-- UPDATE without a WHERE clause. promote_first_admin closed the setup latch
-- with `update private.app_state set bootstrapped = true;`, so the first-run
-- setup always failed. Same function, with a WHERE clause on the latch row.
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
  update private.app_state set bootstrapped = true where id;
  return true;
end;
$$;

revoke execute on function public.promote_first_admin(uuid) from public, anon, authenticated;
grant execute on function public.promote_first_admin(uuid) to service_role;
