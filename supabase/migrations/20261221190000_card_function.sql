-- "Para": a card can be meant for one team function (Scripter, Builder...)
-- before anyone takes it. People with that function see it in My tasks
-- ("Para a sua função") while the card has no members, and take it by adding
-- themselves as a card member.
-- Safe to run twice.

-- Column ---------------------------------------------------------------------------

-- One function per card (or none). Deleting the function only clears it.
alter table public.cards add column if not exists function_id uuid references public.team_functions (id) on delete set null;
create index if not exists cards_function_idx on public.cards (function_id);

-- cards.function_id needs no policy of its own: cards_update (edit rights,
-- not viewers) already covers every card column. Taking a card is a normal
-- card_members insert (card_members_insert: edit rights, workspace member).

-- Live -------------------------------------------------------------------------------
-- A card meant for a function shows in "Para a sua função" of every member of
-- its workspace who has that function, while nobody took it. Its changes go to
-- tasks:<user> of exactly those people (the topic My tasks and the AppShell
-- badge already join; it refetches no board). Only while the card has a
-- function and no members: cards without a function send nothing extra, and
-- a taken card reaches its members through broadcast_change as before.
-- Not covered (rare, the row catches up on the next event): label renames
-- and recolors.

-- tasks:<user> of the workspace members who have one of these functions.
create or replace function private.function_holder_topics(p_functions uuid[], p_workspace uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct 'tasks:' || pf.user_id::text), '{}')
  from public.profile_functions pf
  join public.workspace_members wm on wm.user_id = pf.user_id and wm.workspace_id = p_workspace
  where pf.function_id = any (p_functions);
$$;

-- Same for one open card meant for a function that nobody took yet (changes
-- of its labels and checklists, shown on the row).
create or replace function private.function_card_topics(p_card uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select private.function_holder_topics(array[c.function_id], b.workspace_id)
    from public.cards c
    join public.boards b on b.id = c.board_id
    where c.id = p_card and c.function_id is not null and c.archived_at is null
      and not exists (select 1 from public.card_members m where m.card_id = c.id)
  ), '{}');
$$;

revoke execute on function private.function_holder_topics(uuid[], uuid), private.function_card_topics(uuid)
  from public, anon, authenticated;

create or replace function private.broadcast_function_card()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  prev jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
  topics text[] := '{}';
  topic text;
  card uuid;
begin
  case tg_table_name
    when 'cards' then
      if (rec ->> 'function_id') is null and (prev ->> 'function_id') is null then
        return null;
      end if;
      if tg_op = 'UPDATE' then
        -- Reordering, description edits and the touch of updated_at do not
        -- change the row. Only done_at changing is a done list toggle: the
        -- list's own event covers it.
        if (rec - 'position' - 'description' - 'updated_at' - 'done_at')
          = (prev - 'position' - 'description' - 'updated_at' - 'done_at') then
          return null;
        end if;
        -- A taken card is not in anyone's section, before or after.
        if exists (select 1 from public.card_members m where m.card_id = (rec ->> 'id')::uuid) then
          return null;
        end if;
      end if;
      -- On delete the member rows are gone already (cascade), so a deleted
      -- card always counts as not taken. Cards never change workspace, and a
      -- function change tells the holders of both functions.
      topics := private.function_holder_topics(
        array_remove(array[(rec ->> 'function_id')::uuid, (prev ->> 'function_id')::uuid], null),
        private.board_workspace((rec ->> 'board_id')::uuid));
    when 'card_members' then
      -- Taken (first member in) or given back (last member out) only. On a
      -- card delete the card is gone already and its own event covers it.
      -- Clients add one member per statement (a multi-row insert of the
      -- first members would count as already taken).
      card := (rec ->> 'card_id')::uuid;
      if tg_op = 'INSERT'
        and (select count(*) from public.card_members m where m.card_id = card) > 1 then
        return null;
      end if;
      if tg_op = 'DELETE'
        and exists (select 1 from public.card_members m where m.card_id = card) then
        return null;
      end if;
      select private.function_holder_topics(array[c.function_id], b.workspace_id) into topics
      from public.cards c
      join public.boards b on b.id = c.board_id
      where c.id = card and c.function_id is not null and c.archived_at is null;
    when 'lists' then
      -- Rename, done flag, archive or restore of a list holding open cards
      -- meant for a function that nobody took yet.
      if (rec ->> 'name') is not distinct from (prev ->> 'name')
        and (rec ->> 'is_done') is not distinct from (prev ->> 'is_done')
        and (rec ->> 'archived_at') is not distinct from (prev ->> 'archived_at') then
        return null;
      end if;
      topics := private.function_holder_topics(
        array(
          select distinct c.function_id from public.cards c
          where c.list_id = (rec ->> 'id')::uuid and c.function_id is not null and c.archived_at is null
            and not exists (select 1 from public.card_members m where m.card_id = c.id)),
        private.board_workspace((rec ->> 'board_id')::uuid));
    when 'checklist_items' then
      topics := private.function_card_topics(private.checklist_card((rec ->> 'checklist_id')::uuid));
    else
      -- card_labels, checklists
      topics := private.function_card_topics((rec ->> 'card_id')::uuid);
  end case;

  foreach topic in array coalesce(topics, '{}') loop
    perform private.send_change(topic, tg_table_name, tg_op);
  end loop;
  return null;
end;
$$;

revoke execute on function private.broadcast_function_card() from public, anon, authenticated;

drop trigger if exists cards_function_broadcast on public.cards;
create trigger cards_function_broadcast after insert or update or delete on public.cards
  for each row execute function private.broadcast_function_card();
drop trigger if exists card_members_function_broadcast on public.card_members;
create trigger card_members_function_broadcast after insert or delete on public.card_members
  for each row execute function private.broadcast_function_card();
drop trigger if exists lists_function_broadcast on public.lists;
create trigger lists_function_broadcast after update of name, is_done, archived_at on public.lists
  for each row execute function private.broadcast_function_card();
drop trigger if exists card_labels_function_broadcast on public.card_labels;
create trigger card_labels_function_broadcast after insert or delete on public.card_labels
  for each row execute function private.broadcast_function_card();
-- A new checklist has no items yet; a deleted one takes its items along
-- (their own events find no checklist any more).
drop trigger if exists checklists_function_broadcast on public.checklists;
create trigger checklists_function_broadcast after delete on public.checklists
  for each row execute function private.broadcast_function_card();
drop trigger if exists checklist_items_function_broadcast on public.checklist_items;
create trigger checklist_items_function_broadcast after insert or delete or update of done on public.checklist_items
  for each row execute function private.broadcast_function_card();
