-- In-site notifications (see docs/notificacoes-spec.md): a bell with a live
-- count that tells a person about mentions, comments, cards given to them,
-- cards meant for their function and due dates.
--
-- Rows are written only by the SECURITY DEFINER code below; clients read
-- their own rows and set read_at. Every insert, read_at change and delete
-- (cascades and cleanup included) sends one "change" event per recipient and
-- statement on inbox:<user_id>.
-- Safe to run twice.

-- Table --------------------------------------------------------------------------

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  -- Recipient.
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Who caused it (null for due date reminders).
  actor_id uuid references public.profiles (id) on delete set null,
  type text not null
    check (type in ('mention', 'comment', 'assigned', 'function_task', 'due_soon', 'overdue')),
  card_id uuid not null references public.cards (id) on delete cascade,
  -- mention and comment.
  comment_id uuid references public.comments (id) on delete cascade,
  -- function_task.
  function_id uuid references public.team_functions (id) on delete cascade,
  -- due_soon and overdue: the due date that caused it, so it is sent once.
  due_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_created_idx on public.notifications (user_id, created_at desc);
create unique index if not exists notifications_due_key on public.notifications (user_id, card_id, type, due_at)
  where type in ('due_soon', 'overdue');
-- Foreign key lookups (cascades from cards, comments, functions and profiles).
create index if not exists notifications_card_idx on public.notifications (card_id);
create index if not exists notifications_comment_idx on public.notifications (comment_id) where comment_id is not null;
create index if not exists notifications_function_idx on public.notifications (function_id) where function_id is not null;
create index if not exists notifications_actor_idx on public.notifications (actor_id) where actor_id is not null;

-- Privileges and RLS -------------------------------------------------------------

-- Clients read their own rows and mark them read. No insert, no delete.
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant all on public.notifications to service_role;

alter table public.notifications enable row level security;

drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()) and private.is_active_user());
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()) and private.is_active_user())
  with check (user_id = (select auth.uid()) and private.is_active_user());

-- Rules ----------------------------------------------------------------------------

-- Rules shared by every type: never the actor; the recipient is an active
-- member (any role) of the card's workspace; the card, its list and its
-- board are not archived.
create or replace function private.can_notify(p_user uuid, p_actor uuid, p_card uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user is not null and p_user is distinct from p_actor and exists (
    select 1
    from public.cards c
    join public.lists l on l.id = c.list_id
    join public.boards b on b.id = c.board_id
    join public.workspace_members m on m.workspace_id = b.workspace_id and m.user_id = p_user
    join public.profiles p on p.id = p_user and not p.disabled
    where c.id = p_card
      and c.archived_at is null and l.archived_at is null and b.archived_at is null
  );
$$;

-- Notifies the people in p_users who pass the rules, in one statement (one
-- live event per recipient). Returns who got it.
create or replace function private.notify(
  p_users uuid[], p_actor uuid, p_type text, p_card uuid,
  p_comment uuid default null, p_function uuid default null)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  recipients uuid[];
begin
  with ins as (
    insert into public.notifications (user_id, actor_id, type, card_id, comment_id, function_id)
    select distinct t.u, p_actor, p_type, p_card, p_comment, p_function
    from unnest(p_users) as t(u)
    where private.can_notify(t.u, p_actor, p_card)
    returning user_id
  )
  select coalesce(array_agg(ins.user_id), '{}') into recipients from ins;
  return recipients;
end;
$$;

revoke execute on function private.can_notify(uuid, uuid, uuid),
  private.notify(uuid[], uuid, text, uuid, uuid, uuid) from public, anon, authenticated;

-- Live ---------------------------------------------------------------------------------

-- One event per recipient and statement: a comment for five people sends
-- five, the hourly job sends one per person whatever their row count, and
-- "mark all as read" sends one to the other tabs of the same person. Deletes
-- (a card, comment or function removed, or the hourly cleanup) drop the
-- rows from open bells and counts.
create or replace function private.broadcast_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recipient uuid;
begin
  if tg_op = 'INSERT' then
    for recipient in select distinct n.user_id from new_rows n loop
      perform private.send_change('inbox:' || recipient::text, 'notifications', tg_op);
    end loop;
  elsif tg_op = 'DELETE' then
    for recipient in select distinct o.user_id from old_rows o loop
      perform private.send_change('inbox:' || recipient::text, 'notifications', tg_op);
    end loop;
  else
    -- Only read_at changes matter (an actor_id cleared by a profile delete
    -- does not).
    for recipient in
      select distinct n.user_id from new_rows n join old_rows o on o.id = n.id
      where n.read_at is distinct from o.read_at
    loop
      perform private.send_change('inbox:' || recipient::text, 'notifications', tg_op);
    end loop;
  end if;
  return null;
end;
$$;

revoke execute on function private.broadcast_notifications() from public, anon, authenticated;

drop trigger if exists notifications_broadcast_insert on public.notifications;
create trigger notifications_broadcast_insert after insert on public.notifications
  referencing new table as new_rows
  for each statement execute function private.broadcast_notifications();
drop trigger if exists notifications_broadcast_update on public.notifications;
create trigger notifications_broadcast_update after update on public.notifications
  referencing old table as old_rows new table as new_rows
  for each statement execute function private.broadcast_notifications();
drop trigger if exists notifications_broadcast_delete on public.notifications;
create trigger notifications_broadcast_delete after delete on public.notifications
  referencing old table as old_rows
  for each statement execute function private.broadcast_notifications();

-- inbox:<user> joins the topics; only that user, while active.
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
  part := substring(topic from '^inbox:' || uuid_re);
  if part is not null then
    return part::uuid = (select auth.uid()) and private.is_active_user();
  end if;
  return false;
end;
$$;

grant execute on function private.can_access_realtime_topic(text) to authenticated;

-- Triggers -------------------------------------------------------------------------
-- Notification work never fails the user's write: each body catches its own
-- errors (the inner block rolls back alone), like send_change does.

-- New comment: mentions first, then the card members nobody mentioned.
-- Edits send nothing (insert only). Usernames follow the profile rule.
-- Usernames may contain '.', so the capture can swallow a sentence's final
-- dot ('@kyros.'): the exact name wins, else the name without trailing dots
-- (same rule as splitMentions on the site).
create or replace function private.notify_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  mentioned uuid[];
begin
  begin
    select coalesce(array_agg(distinct p.id), '{}') into mentioned
    from regexp_matches(lower(new.body), '(^|[^a-z0-9_.@])@([a-z0-9_.]{3,24})', 'g') as t(m)
    cross join lateral (
      select pr.id from public.profiles pr
      where pr.username in (t.m[2], rtrim(t.m[2], '.'))
      order by pr.username = t.m[2] desc
      limit 1
    ) p;
    if cardinality(mentioned) > 0 then
      perform private.notify(mentioned, new.user_id, 'mention', new.card_id, new.id);
    end if;
    perform private.notify(array(
      select cm.user_id from public.card_members cm
      where cm.card_id = new.card_id and cm.user_id <> all (mentioned)),
      new.user_id, 'comment', new.card_id, new.id);
  exception when others then
    raise warning 'comment notifications failed: %', sqlerrm;
  end;
  return null;
end;
$$;

-- Someone else put this person on the card (taking a card yourself sends
-- nothing: the actor is never notified).
create or replace function private.notify_assigned()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    perform private.notify(array[new.user_id], (select auth.uid()), 'assigned', new.card_id);
  exception when others then
    raise warning 'assigned notification failed: %', sqlerrm;
  end;
  return null;
end;
$$;

-- The card is now meant for a function (set on insert or changed): holders
-- of that function hear it while nobody took the card.
create or replace function private.notify_function_task()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.function_id is null
     or (tg_op = 'UPDATE' and new.function_id is not distinct from old.function_id) then
    return null;
  end if;
  begin
    if not exists (select 1 from public.card_members m where m.card_id = new.id) then
      perform private.notify(array(
        select pf.user_id from public.profile_functions pf where pf.function_id = new.function_id),
        (select auth.uid()), 'function_task', new.id, null, new.function_id);
    end if;
  exception when others then
    raise warning 'function task notification failed: %', sqlerrm;
  end;
  return null;
end;
$$;

revoke execute on function private.notify_comment(), private.notify_assigned(),
  private.notify_function_task() from public, anon, authenticated;

drop trigger if exists comments_notify on public.comments;
create trigger comments_notify after insert on public.comments
  for each row execute function private.notify_comment();
drop trigger if exists card_members_notify on public.card_members;
create trigger card_members_notify after insert on public.card_members
  for each row execute function private.notify_assigned();
drop trigger if exists cards_notify_function on public.cards;
create trigger cards_notify_function after insert or update of function_id on public.cards
  for each row execute function private.notify_function_task();

-- Due date reminders -------------------------------------------------------------------
-- Hourly: due_soon (due in the next 24 h) and overdue (due in the last 7
-- days) for the members of cards that are not done. The unique index sends
-- each one once per due date; a new due date sends again. Also drops read
-- rows older than 30 days and any row older than 90 days. Returns how many
-- reminders it added.
create or replace function private.send_due_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  added integer;
begin
  -- One statement, so each person gets one live event.
  insert into public.notifications (user_id, type, card_id, due_at)
  select m.user_id, case when c.due_at > now() then 'due_soon' else 'overdue' end, c.id, c.due_at
  from public.cards c
  join public.card_members m on m.card_id = c.id
  where c.due_at > now() - interval '7 days'
    and c.due_at <= now() + interval '24 hours'
    and c.archived_at is null
    and not private.card_is_done(c.due_done, c.list_id)
    and private.can_notify(m.user_id, null, c.id)
  on conflict do nothing;
  get diagnostics added = row_count;

  delete from public.notifications n
  where n.created_at < now() - interval '90 days'
     or (n.read_at is not null and n.created_at < now() - interval '30 days');
  return added;
end;
$$;

revoke execute on function private.send_due_reminders() from public, anon, authenticated;

-- Schedule it with pg_cron when the extension exists (hosted Supabase). Run
-- through execute so databases without pg_cron skip it cleanly. Replaces the
-- job on a second run.
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron is not available: due date reminders are not scheduled';
    return;
  end if;
  execute 'create extension if not exists pg_cron';
  execute 'select cron.unschedule(j.jobid) from cron.job j where j.jobname = ''gamedev-due-reminders''';
  execute 'select cron.schedule(''gamedev-due-reminders'', ''0 * * * *'', ''select private.send_due_reminders()'')';
end;
$$;
