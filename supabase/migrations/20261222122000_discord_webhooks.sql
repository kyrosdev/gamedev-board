-- Discord alerts through a channel webhook (see docs/dev-tools-spec.md, section 3).
--
-- One webhook per workspace, set by its owner/admin or a site admin. The URL
-- is a secret: it lives only in `private` and no RPC returns it (only its last
-- 4 characters). Card events go to an outbox; a pg_cron job sends at most one
-- message per workspace every 10 seconds (up to 10 embeds), through pg_net.
-- Nothing here ever fails the user's write: the triggers catch their own errors.
-- Safe to run twice.

-- pg_net (hosted Supabase). Databases without it skip it; net.* is only used
-- inside plpgsql bodies, which are not resolved at create time.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    execute 'create extension if not exists pg_net';
  else
    raise notice 'pg_net is not available: Discord alerts are not sent';
  end if;
end;
$$;

-- Tables -------------------------------------------------------------------------

-- url is always stored as https://discord.com/api/webhooks/... (set_discord_settings
-- rewrites ptb/canary/discordapp hosts and versioned paths).
create table if not exists private.discord_webhooks (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  url text not null
    check (url ~ '^https://(discord|discordapp)\.com/api/webhooks/[0-9]{5,25}/[A-Za-z0-9_-]{20,100}$'),
  events text[] not null default '{card_created,card_done,card_assigned,due_soon,overdue}'
    check (events <@ '{card_created,card_done,card_assigned,due_soon,overdue}'::text[]),
  -- pg_net id of the last test message: discord_test_result only reads this one.
  last_test_request bigint,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists discord_webhooks_updated_by_idx on private.discord_webhooks (updated_by);

create table if not exists private.discord_outbox (
  id bigserial primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null,
  embed jsonb not null,
  mention_ids text[] not null default '{}',
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists discord_outbox_pending_idx on private.discord_outbox (workspace_id, id)
  where sent_at is null;
create index if not exists discord_outbox_sent_idx on private.discord_outbox (sent_at)
  where sent_at is not null;

-- Due alerts already sent: one per card, kind and due date.
create table if not exists private.discord_due_sent (
  card_id uuid not null references public.cards (id) on delete cascade,
  kind text not null check (kind in ('due_soon', 'overdue')),
  due_at timestamptz not null,
  primary key (card_id, kind, due_at)
);

-- Only the SECURITY DEFINER code below touches these tables.
revoke all on private.discord_webhooks, private.discord_outbox, private.discord_due_sent
  from public, anon, authenticated;
revoke all on sequence private.discord_outbox_id_seq from public, anon, authenticated;
alter table private.discord_webhooks enable row level security;
alter table private.discord_outbox enable row level security;
alter table private.discord_due_sent enable row level security;

-- Helpers --------------------------------------------------------------------------

-- Owner/admin of the workspace (active) or a site admin.
create or replace function private.can_manage_discord(p_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.is_workspace_admin(p_workspace), false) or private.is_site_admin();
$$;

create or replace function private.card_url(p_board uuid, p_card uuid)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'https://kyrosdev.github.io/gamedev-board/#/b/' || p_board::text || '/c/' || p_card::text;
$$;

-- Cuts a text to n characters, with "..." when it was longer.
create or replace function private.discord_clip(p_text text, p_max integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when char_length(p_text) <= p_max then p_text
    else left(p_text, p_max - 3) || '...' end;
$$;

create or replace function private.discord_name(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.display_name from public.profiles p where p.id = p_user;
$$;

-- The one cheap check every trigger runs first: does the board's workspace
-- have a webhook that wants this kind? (Two primary key lookups.)
create or replace function private.discord_wants(p_board uuid, p_kind text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.boards b
    join private.discord_webhooks w on w.workspace_id = b.workspace_id
    where b.id = p_board and p_kind = any (w.events)
  );
$$;

-- "Vence em 3 h", "Vence em 40 min" or "Atrasado".
create or replace function private.discord_due_line(p_due timestamptz)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  mins integer;
begin
  if p_due <= now() then
    return 'Atrasado';
  end if;
  mins := ceil(extract(epoch from p_due - now()) / 60)::integer;
  if mins < 60 then
    return 'Vence em ' || greatest(mins, 1)::text || ' min';
  end if;
  return 'Vence em ' || round(mins / 60.0)::integer::text || ' h';
end;
$$;

-- Builds the embed for a card and puts it in the outbox, if the card, its
-- list and its board are not archived and the workspace wants this kind.
-- Text sizes keep 10 embeds under Discord's 6000 characters per message:
-- title 256, description 150, footer 180.
create or replace function private.queue_discord(p_card uuid, p_kind text, p_line text, p_mentions text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  color integer;
begin
  select c.id, c.title, c.board_id, b.workspace_id, b.name as board_name, l.name as list_name, w.events
  into r
  from public.cards c
  join public.lists l on l.id = c.list_id
  join public.boards b on b.id = c.board_id
  join private.discord_webhooks w on w.workspace_id = b.workspace_id
  where c.id = p_card
    and c.archived_at is null and l.archived_at is null and b.archived_at is null;
  if not found or not (p_kind = any (r.events)) then
    return;
  end if;

  color := case p_kind
    when 'card_created' then 3900150   -- blue #3B82F6
    when 'card_done' then 2278750      -- green #22C55E
    when 'card_assigned' then 9133302  -- purple #8B5CF6
    when 'due_soon' then 15381256      -- yellow #EAB308
    else 15680580                      -- red #EF4444
  end;

  insert into private.discord_outbox (workspace_id, kind, embed, mention_ids)
  values (
    r.workspace_id,
    p_kind,
    jsonb_build_object(
      'title', private.discord_clip(r.title, 256),
      'url', private.card_url(r.board_id, r.id),
      'description', private.discord_clip(p_line, 150),
      'footer', jsonb_build_object('text', private.discord_clip(r.board_name || ' › ' || r.list_name, 180)),
      'color', color,
      'timestamp', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    ),
    coalesce(p_mentions, '{}')
  );
end;
$$;

revoke execute on function private.can_manage_discord(uuid), private.card_url(uuid, uuid),
  private.discord_clip(text, integer), private.discord_name(uuid), private.discord_wants(uuid, text),
  private.discord_due_line(timestamptz), private.queue_discord(uuid, text, text, text[])
  from public, anon, authenticated;

-- Event triggers -----------------------------------------------------------------------

-- New card (not archived) or a card that just became done.
create or replace function private.discord_card_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  kind text := case when tg_op = 'INSERT' then 'card_created' else 'card_done' end;
  who text;
begin
  begin
    if not private.discord_wants(new.board_id, kind) then
      return null;
    end if;
    if kind = 'card_created' then
      who := private.discord_name(coalesce(new.created_by, (select auth.uid())));
      perform private.queue_discord(new.id, kind,
        case when who is null then 'Novo cartão' else 'Novo cartão criado por ' || who end, '{}');
    else
      who := private.discord_name((select auth.uid()));
      perform private.queue_discord(new.id, kind,
        case when who is null then 'Concluído' else 'Concluído por ' || who end, '{}');
    end if;
  exception when others then
    raise warning 'discord card alert failed: %', sqlerrm;
  end;
  return null;
end;
$$;

-- Someone was put on a card (or took it).
create or replace function private.discord_assigned_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  person text;
  mention text;
begin
  begin
    if not private.discord_wants(private.card_board(new.card_id), 'card_assigned') then
      return null;
    end if;
    select p.display_name, case when p.disabled then null else p.discord_id end
    into person, mention
    from public.profiles p where p.id = new.user_id;
    perform private.queue_discord(new.card_id, 'card_assigned',
      case
        when actor = new.user_id then person || ' pegou a tarefa'
        when private.discord_name(actor) is not null then
          private.discord_name(actor) || ' colocou ' || person || ' no cartão'
        else 'Cartão atribuído a ' || person
      end,
      case when mention is null then '{}'::text[] else array[mention] end);
  exception when others then
    raise warning 'discord assigned alert failed: %', sqlerrm;
  end;
  return null;
end;
$$;

revoke execute on function private.discord_card_event(), private.discord_assigned_event()
  from public, anon, authenticated;

drop trigger if exists cards_discord_created on public.cards;
create trigger cards_discord_created after insert on public.cards
  for each row when (new.archived_at is null)
  execute function private.discord_card_event();
-- Plain "after update" (not "update of done_at"): done_at is set by the
-- before trigger when the card moves to a done list, without being in SET.
-- Only when the card itself changed (list or due_done): a list switched to a
-- done list bulk-sets done_at on its cards, and that is not someone finishing them.
drop trigger if exists cards_discord_done on public.cards;
create trigger cards_discord_done after update on public.cards
  for each row when (old.done_at is null and new.done_at is not null
    and (old.list_id is distinct from new.list_id or old.due_done is distinct from new.due_done))
  execute function private.discord_card_event();
drop trigger if exists card_members_discord on public.card_members;
create trigger card_members_discord after insert on public.card_members
  for each row execute function private.discord_assigned_event();

-- Due dates (hourly) -------------------------------------------------------------------
-- due_soon: due in the next 24 h; overdue: due in the last 7 days. Cards that
-- are not done, only in workspaces with a webhook that wants the kind. Each
-- one is sent once per due date. Mentions the card members with a Discord ID.
-- Also clears old due marks and this database's old pg_cron run logs (the
-- 10 second flush job would grow cron.job_run_details forever). Returns how
-- many alerts it queued.
create or replace function private.queue_discord_due()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  added integer := 0;
begin
  for r in
    select c.id, c.due_at, k.kind
    from private.discord_webhooks w
    join public.boards b on b.workspace_id = w.workspace_id and b.archived_at is null
    join public.cards c on c.board_id = b.id
    cross join lateral (select case when c.due_at > now() then 'due_soon' else 'overdue' end as kind) k
    where c.due_at > now() - interval '7 days'
      and c.due_at <= now() + interval '24 hours'
      and c.archived_at is null
      and not private.card_is_done(c.due_done, c.list_id)
      and k.kind = any (w.events)
    order by c.due_at
  loop
    insert into private.discord_due_sent (card_id, kind, due_at)
    values (r.id, r.kind, r.due_at)
    on conflict do nothing;
    if found then
      perform private.queue_discord(r.id, r.kind, private.discord_due_line(r.due_at), array(
        select p.discord_id
        from public.card_members m
        join public.profiles p on p.id = m.user_id
        where m.card_id = r.id and p.discord_id is not null and not p.disabled));
      added := added + 1;
    end if;
  end loop;

  delete from private.discord_due_sent s where s.due_at < now() - interval '8 days';

  if to_regclass('cron.job_run_details') is not null then
    begin
      execute $q$
        delete from cron.job_run_details d
        where d.end_time < now() - interval '1 day'
          and d.jobid in (select j.jobid from cron.job j where j.jobname like 'gamedev-%')
      $q$;
    exception when others then
      raise warning 'cron log cleanup failed: %', sqlerrm;
    end;
  end if;
  return added;
end;
$$;

-- Sending --------------------------------------------------------------------------
-- Every 10 seconds: per workspace with pending alerts, the 10 oldest go out
-- as one message (at most 6 messages a minute per webhook, under Discord's
-- limit). Unsent alerts older than 1 hour are dropped; sent ones older than
-- 1 day are deleted. Returns how many messages it sent.
create or replace function private.flush_discord_outbox()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws record;
  ids bigint[];
  embeds jsonb;
  mentions text[];
  body jsonb;
  sent integer := 0;
begin
  delete from private.discord_outbox o where o.sent_at is null and o.created_at < now() - interval '1 hour';
  delete from private.discord_outbox o where o.sent_at is not null and o.sent_at < now() - interval '1 day';

  for ws in
    select w.workspace_id, w.url
    from private.discord_webhooks w
    where exists (
      select 1 from private.discord_outbox o where o.workspace_id = w.workspace_id and o.sent_at is null)
  loop
    with picked as (
      select o.id, o.embed, o.mention_ids
      from private.discord_outbox o
      where o.workspace_id = ws.workspace_id and o.sent_at is null
      order by o.id
      limit 10
      for update skip locked
    )
    select array_agg(p.id order by p.id), jsonb_agg(p.embed order by p.id),
      coalesce((select array_agg(distinct m.id) from picked p2 cross join unnest(p2.mention_ids) as m(id)), '{}')
    into ids, embeds, mentions
    from picked p;
    if ids is null then
      continue;
    end if;
    -- 50 mentions stay far under the 2000 characters of content.
    mentions := mentions[1:50];

    body := jsonb_build_object(
      'embeds', embeds,
      'allowed_mentions', jsonb_build_object('parse', '[]'::jsonb, 'users', to_jsonb(mentions)));
    if cardinality(mentions) > 0 then
      body := body || jsonb_build_object('content',
        array_to_string(array(select '<@' || m.id || '>' from unnest(mentions) as m(id)), ' '));
    end if;

    perform net.http_post(
      url := ws.url,
      body := body,
      headers := '{"Content-Type": "application/json"}'::jsonb);
    update private.discord_outbox o set sent_at = now() where o.id = any (ids);
    sent := sent + 1;
  end loop;
  return sent;
end;
$$;

revoke execute on function private.queue_discord_due(), private.flush_discord_outbox()
  from public, anon, authenticated;

-- RPCs -------------------------------------------------------------------------------
-- Errors use the code as the message (errcode P0001); the site maps it to text.

create or replace function public.get_discord_settings(p_workspace uuid)
returns table (connected boolean, url_hint text, events text[])
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can_manage_discord(p_workspace) then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
  return query
    select true, right(w.url, 4), w.events
    from private.discord_webhooks w where w.workspace_id = p_workspace;
  if not found then
    return query select false, null::text, '{card_created,card_done,card_assigned,due_soon,overdue}'::text[];
  end if;
end;
$$;

-- p_url null (or blank) keeps the current URL.
create or replace function public.set_discord_settings(p_workspace uuid, p_url text, p_events text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_url text := nullif(btrim(p_url), '');
  evs text[];
begin
  if not private.can_manage_discord(p_workspace) then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
  if p_events is null or not (p_events <@ '{card_created,card_done,card_assigned,due_soon,overdue}'::text[]) then
    raise exception using errcode = 'P0001', message = 'discord_bad_events';
  end if;
  evs := array(select distinct e from unnest(p_events) as e order by e);

  if new_url is null then
    update private.discord_webhooks w
    set events = evs, updated_by = (select auth.uid()), updated_at = now()
    where w.workspace_id = p_workspace;
    if not found then
      raise exception using errcode = 'P0001', message = 'discord_no_url';
    end if;
    return;
  end if;

  -- Also the URLs the PTB/Canary clients copy and versioned paths (/api/v10/).
  if new_url !~ '^https://((ptb|canary)\.)?(discord|discordapp)\.com/api/(v[0-9]+/)?webhooks/[0-9]{5,25}/[A-Za-z0-9_-]{20,100}$' then
    raise exception using errcode = 'P0001', message = 'discord_bad_url';
  end if;
  new_url := regexp_replace(new_url, '^https://[^/]+/api/(v[0-9]+/)?', 'https://discord.com/api/');
  insert into private.discord_webhooks (workspace_id, url, events, updated_by, updated_at)
  values (p_workspace, new_url, evs, (select auth.uid()), now())
  on conflict (workspace_id) do update
    set url = excluded.url, events = excluded.events,
        updated_by = excluded.updated_by, updated_at = excluded.updated_at;
end;
$$;

create or replace function public.remove_discord_webhook(p_workspace uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.can_manage_discord(p_workspace) then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
  delete from private.discord_webhooks w where w.workspace_id = p_workspace;
  delete from private.discord_outbox o where o.workspace_id = p_workspace;
end;
$$;

-- Sends a test message now. Returns the pg_net request id.
create or replace function public.test_discord_webhook(p_workspace uuid)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  hook text;
  request bigint;
begin
  if not private.can_manage_discord(p_workspace) then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
  select w.url into hook from private.discord_webhooks w where w.workspace_id = p_workspace;
  if hook is null then
    raise exception using errcode = 'P0001', message = 'discord_no_url';
  end if;
  if to_regnamespace('net') is null then
    raise exception using errcode = 'P0001', message = 'discord_unavailable';
  end if;
  request := net.http_post(
    url := hook,
    body := jsonb_build_object(
      'content', 'Avisos do Gamedev Board ligados neste canal.',
      'allowed_mentions', jsonb_build_object('parse', '[]'::jsonb)),
    headers := '{"Content-Type": "application/json"}'::jsonb);
  update private.discord_webhooks w set last_test_request = request where w.workspace_id = p_workspace;
  return request;
end;
$$;

-- HTTP status of a test request: null while there is no answer yet, 0 when
-- pg_net gave up (timeout, network error). Only the workspace's last test
-- request: any other id gives null (pg_net ids are shared by every workspace).
create or replace function public.discord_test_result(p_workspace uuid, p_request bigint)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  status integer;
begin
  if not private.can_manage_discord(p_workspace) then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
  if to_regclass('net._http_response') is null or not exists (
    select 1 from private.discord_webhooks w
    where w.workspace_id = p_workspace and w.last_test_request = p_request
  ) then
    return null;
  end if;
  execute 'select coalesce(r.status_code, 0) from net._http_response r where r.id = $1'
    into status using p_request;
  return status;
end;
$$;

revoke execute on function public.get_discord_settings(uuid), public.set_discord_settings(uuid, text, text[]),
  public.remove_discord_webhook(uuid), public.test_discord_webhook(uuid),
  public.discord_test_result(uuid, bigint) from public, anon;
grant execute on function public.get_discord_settings(uuid), public.set_discord_settings(uuid, text, text[]),
  public.remove_discord_webhook(uuid), public.test_discord_webhook(uuid),
  public.discord_test_result(uuid, bigint) to authenticated;

-- Schedules -----------------------------------------------------------------------------
-- Only with pg_cron available and pg_net installed (hosted Supabase). Run
-- through execute so other databases skip it cleanly. Replaces the jobs on a
-- second run.
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron')
     or not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise notice 'pg_cron or pg_net is missing: Discord alerts are not scheduled';
    return;
  end if;
  execute 'create extension if not exists pg_cron';
  execute 'select cron.unschedule(j.jobid) from cron.job j where j.jobname in (''gamedev-discord-flush'', ''gamedev-discord-due'')';
  execute 'select cron.schedule(''gamedev-discord-flush'', ''10 seconds'', ''select private.flush_discord_outbox()'')';
  execute 'select cron.schedule(''gamedev-discord-due'', ''5 * * * *'', ''select private.queue_discord_due()'')';
end;
$$;
