-- "Bloqueado por" (docs/dev-tools-spec.md, section 1): a card can wait for
-- other cards of the same workspace (any board). While one of them is open
-- (not done, and neither the card nor its list nor its board archived), the
-- card shows a lock.
--
-- Live: the lock shows on boards, update pages and My tasks. Inserts and
-- deletes reach the waiting card's board, update and My tasks topics, plus
-- board:<board of blocker_id>. When a card becomes done or not done, or it,
-- its list or its board is archived or restored, the cards it blocks hear
-- about it: their boards (only boards other than the one that changed, once
-- each), updates and My tasks. A deleted card is covered by the cascade:
-- each deleted card_blockers row broadcasts.
-- Safe to run twice.

-- Table --------------------------------------------------------------------------

create table if not exists public.card_blockers (
  -- The card that waits.
  card_id uuid not null,
  -- The card that has to finish first.
  blocker_id uuid not null,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint card_blockers_pkey primary key (card_id, blocker_id),
  -- Fixed names: the site embeds through them (src/api/board.ts, src/api/blockers.ts).
  constraint card_blockers_card_id_fkey foreign key (card_id) references public.cards (id) on delete cascade,
  constraint card_blockers_blocker_id_fkey foreign key (blocker_id) references public.cards (id) on delete cascade,
  constraint card_blockers_not_self check (card_id <> blocker_id)
);
create index if not exists card_blockers_blocker_idx on public.card_blockers (blocker_id);
create index if not exists card_blockers_created_by_idx on public.card_blockers (created_by);

-- Privileges and RLS -------------------------------------------------------------

revoke all on public.card_blockers from anon, authenticated;
grant select, insert, delete on public.card_blockers to authenticated;
grant all on public.card_blockers to service_role;

alter table public.card_blockers enable row level security;

drop policy if exists card_blockers_select on public.card_blockers;
create policy card_blockers_select on public.card_blockers
  for select to authenticated
  using (private.can_access_card(card_id));

drop policy if exists card_blockers_insert on public.card_blockers;
create policy card_blockers_insert on public.card_blockers
  for insert to authenticated
  with check (
    private.can_edit_card(card_id)
    and private.can_access_card(blocker_id)
    and created_by = (select auth.uid())
  );

drop policy if exists card_blockers_delete on public.card_blockers;
create policy card_blockers_delete on public.card_blockers
  for delete to authenticated
  using (private.can_edit_card(card_id) and private.can_access_card(blocker_id));

-- Rules ----------------------------------------------------------------------------

-- Same workspace, no cycle (a card waiting for itself counts as one), at most
-- 20 blockers per card. The message is a code the site maps to its own text.
create or replace function private.card_blockers_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.board_workspace(private.card_board(new.card_id))
     is distinct from private.board_workspace(private.card_board(new.blocker_id))
     or private.card_board(new.card_id) is null then
    raise exception using errcode = 'P0001', message = 'blocker_other_workspace';
  end if;

  -- One insert at a time per workspace until commit: two concurrent inserts
  -- (A waits for B, B waits for A) would each miss the other's uncommitted
  -- row and pass the cycle and limit checks below.
  perform pg_advisory_xact_lock(
    hashtext('card_blockers:' || private.board_workspace(private.card_board(new.card_id))::text));

  -- Walk from the new blocker through its own blockers: reaching card_id
  -- means card_id would end up waiting for itself.
  if exists (
    with recursive walk (id) as (
      select new.blocker_id
      union
      select cb.blocker_id from public.card_blockers cb join walk w on cb.card_id = w.id
    )
    select 1 from walk where walk.id = new.card_id
  ) then
    raise exception using errcode = 'P0001', message = 'blocker_cycle';
  end if;

  if (select count(*) from public.card_blockers cb where cb.card_id = new.card_id) >= 20 then
    raise exception using errcode = 'P0001', message = 'blocker_limit';
  end if;

  return new;
end;
$$;

revoke execute on function private.card_blockers_check() from public, anon, authenticated;

drop trigger if exists card_blockers_check on public.card_blockers;
create trigger card_blockers_check
  before insert on public.card_blockers
  for each row execute function private.card_blockers_check();

-- Realtime -------------------------------------------------------------------------

create or replace function private.broadcast_card_blocker()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rec public.card_blockers := case when tg_op = 'DELETE' then old else new end;
  -- The waiting card's board, update and My tasks (all draw the lock), and
  -- the blocker's board (its "Bloqueia" list). A side is missing while a
  -- card is being deleted (cascade): its own delete event reaches its topics.
  topics text[] := private.card_topics(rec.card_id, true)
    || ('board:' || private.card_board(rec.blocker_id)::text);
  topic text;
begin
  foreach topic in array array(select distinct t from unnest(topics) t where t is not null) loop
    perform private.send_change(topic, tg_table_name, tg_op);
  end loop;
  return null;
end;
$$;

-- The cards that wait for any of p_blockers: their boards (other than
-- p_skip_board, which already gets the change's own event), updates and
-- My tasks, once each.
create or replace function private.send_blocked_topics(p_blockers uuid[], p_skip_board uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  waiting uuid[] := array(
    select distinct cb.card_id from public.card_blockers cb where cb.blocker_id = any (p_blockers));
  topic text;
begin
  if cardinality(waiting) = 0 then
    return;
  end if;
  foreach topic in array array(
    select distinct t from (
      select 'board:' || c.board_id::text as t from public.cards c
      where c.id = any (waiting) and c.board_id is distinct from p_skip_board
      union all
      select unnest(private.cards_fanout_topics(waiting))
    ) s
  ) loop
    perform private.send_change(topic, 'cards', 'UPDATE');
  end loop;
end;
$$;

-- A blocker opened or closed: the card became done or not done, or the
-- card, its list or its board was archived or restored.
create or replace function private.broadcast_blocked_boards()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  case tg_table_name
    when 'cards' then
      perform private.send_blocked_topics(array[new.id], new.board_id);
    when 'lists' then
      perform private.send_blocked_topics(
        array(select c.id from public.cards c where c.list_id = new.id), new.board_id);
    when 'boards' then
      perform private.send_blocked_topics(
        array(select c.id from public.cards c where c.board_id = new.id), new.id);
  end case;
  return null;
end;
$$;

revoke execute on function private.broadcast_card_blocker(), private.broadcast_blocked_boards(),
  private.send_blocked_topics(uuid[], uuid)
  from public, anon, authenticated;

drop trigger if exists card_blockers_broadcast on public.card_blockers;
create trigger card_blockers_broadcast
  after insert or delete on public.card_blockers
  for each row execute function private.broadcast_card_blocker();

drop trigger if exists cards_broadcast_blocked on public.cards;
create trigger cards_broadcast_blocked
  after update on public.cards
  for each row
  when (old.done_at is distinct from new.done_at or old.archived_at is distinct from new.archived_at)
  execute function private.broadcast_blocked_boards();

drop trigger if exists lists_broadcast_blocked on public.lists;
create trigger lists_broadcast_blocked
  after update on public.lists
  for each row
  when (old.archived_at is distinct from new.archived_at)
  execute function private.broadcast_blocked_boards();

drop trigger if exists boards_broadcast_blocked on public.boards;
create trigger boards_broadcast_blocked
  after update on public.boards
  for each row
  when (old.archived_at is distinct from new.archived_at)
  execute function private.broadcast_blocked_boards();
