-- Core schema for Gamedev Board.
-- Positions use fractional indexing keys (text). They must sort byte-wise,
-- so every position column uses the "C" collation.

-- Helpers, trigger functions and internal state live in `private`, which the
-- Data API does not expose. Only `public` objects are reachable over HTTP.
create schema if not exists private;
revoke all on schema private from public;
-- New functions in `private` are not executable by default; each one is
-- granted explicitly where it is needed.
alter default privileges in schema private revoke execute on functions from public;

-- One-way latch for the first-run admin setup. Once `bootstrapped` is true it
-- never goes back, whatever happens to profiles later.
create table private.app_state (
  id boolean primary key default true check (id),
  bootstrapped boolean not null default false
);
insert into private.app_state (id, bootstrapped) values (true, false);

-- Profiles mirror auth.users. The site is invite-only: accounts are created
-- by site admins through the admin-users Edge Function. Users log in with
-- `username`, mapped to a synthetic auth email that is never mailed.
-- Users may only change display_name and avatar_color (column grants in the
-- RLS migration); username, is_admin, discord_id and disabled are admin-only.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_.]{3,24}$'),
  display_name text not null check (char_length(display_name) between 1 and 60),
  avatar_color text not null default 'slate',
  is_admin boolean not null default false,
  -- Discord user ID (snowflake) used by the custom Discord login.
  discord_id text unique check (discord_id ~ '^[0-9]{5,25}$'),
  -- Mirrors the auth ban so the admin panel and Discord login can read it.
  disabled boolean not null default false,
  created_at timestamptz not null default now()
);

-- A workspace is one team or one game.
create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index workspaces_created_by_idx on public.workspaces (created_by);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_members_user_idx on public.workspace_members (user_id);

create table public.boards (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  background text not null default 'slate'
    check (background in ('slate', 'moss', 'ocean', 'plum', 'ember', 'sand', 'pine', 'rose')),
  position text collate "C" not null default 'a0',
  archived_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index boards_workspace_idx on public.boards (workspace_id);
create index boards_created_by_idx on public.boards (created_by);

create table public.board_stars (
  user_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  board_id uuid not null references public.boards (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, board_id)
);
create index board_stars_board_idx on public.board_stars (board_id);

create table public.lists (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  position text collate "C" not null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  -- Lets cards reference (list_id, board_id) so a card can never point at a
  -- list from another board.
  unique (id, board_id)
);
create index lists_board_idx on public.lists (board_id);

create table public.cards (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards (id) on delete cascade,
  list_id uuid not null,
  title text not null check (char_length(title) between 1 and 500),
  description jsonb,
  position text collate "C" not null,
  start_at timestamptz,
  due_at timestamptz,
  due_done boolean not null default false,
  cover_color text
    check (cover_color in ('green', 'yellow', 'orange', 'red', 'purple', 'blue', 'sky', 'lime', 'pink', 'gray')),
  cover_attachment_id uuid,
  archived_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (list_id, board_id) references public.lists (id, board_id)
    on delete cascade on update cascade
);
create index cards_board_idx on public.cards (board_id);
create index cards_list_idx on public.cards (list_id);
create index cards_created_by_idx on public.cards (created_by);
create index cards_cover_attachment_idx on public.cards (cover_attachment_id);

create table public.labels (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 60),
  color text not null
    check (color in ('green', 'yellow', 'orange', 'red', 'purple', 'blue', 'sky', 'lime', 'pink', 'gray')),
  created_at timestamptz not null default now()
);
create index labels_board_idx on public.labels (board_id);

create table public.card_labels (
  card_id uuid not null references public.cards (id) on delete cascade,
  label_id uuid not null references public.labels (id) on delete cascade,
  primary key (card_id, label_id)
);
create index card_labels_label_idx on public.card_labels (label_id);

create table public.card_members (
  card_id uuid not null references public.cards (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (card_id, user_id)
);
create index card_members_user_idx on public.card_members (user_id);

create table public.checklists (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.cards (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  position text collate "C" not null,
  created_at timestamptz not null default now()
);
create index checklists_card_idx on public.checklists (card_id);

create table public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  checklist_id uuid not null references public.checklists (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 500),
  done boolean not null default false,
  position text collate "C" not null,
  created_at timestamptz not null default now()
);
create index checklist_items_checklist_idx on public.checklist_items (checklist_id);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.cards (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null default auth.uid(),
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index comments_card_idx on public.comments (card_id);
create index comments_user_idx on public.comments (user_id);

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.cards (id) on delete cascade,
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null default 'application/octet-stream',
  size_bytes bigint not null check (size_bytes between 0 and 10485760),
  uploaded_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index attachments_card_idx on public.attachments (card_id);
create index attachments_uploaded_by_idx on public.attachments (uploaded_by);

alter table public.cards
  add constraint cards_cover_attachment_fk
  foreign key (cover_attachment_id) references public.attachments (id) on delete set null;

create table public.activity (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards (id) on delete cascade,
  card_id uuid references public.cards (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  type text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index activity_board_idx on public.activity (board_id, created_at desc);
create index activity_card_idx on public.activity (card_id, created_at desc);
create index activity_user_idx on public.activity (user_id);
