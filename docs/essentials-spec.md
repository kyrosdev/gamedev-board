# Essentials: contract for the UI work

Foundation for the 5 essential features (Game updates, Done lists, Update page,
Update focus, My tasks). The database, types, data hooks, live topics, focus
store, routes and i18n namespaces are done. Read this file plus your own files.
Background and reasoning: `docs/ideias-qol.md`, section "Essencial".

Rules for every agent (same as the rest of the project):

- Do not edit files you do not own (list below). If you need something from a
  foundation file, write it in your final report instead.
- Never touch the live Supabase project. Never commit or push. Never use port 5180.
- No em dash character anywhere (code, comments, strings, docs).
- All UI text through i18n (pt-BR source in `src/i18n/pt/<ns>.ts`, English mirror
  in `src/i18n/en/<ns>.ts`, typed `typeof Pt`, so both must have the same keys).
- Keep the visual language: tokens in `src/index.css`, components in
  `src/components/ui` (Button, Menu, Pop, Modal, Confirm, ColorPicker, Avatar,
  States, fields). Reuse `CardTile`, `labelCss`, `labelInkFor`, `formatShortDate`,
  `dueState` etc. instead of new copies.
- Checks before you finish: `npx tsc -b --noEmit`, `npx eslint .`, `npm run build`.

## 1. File ownership

| Agent | Files (only these) | i18n namespace |
| --- | --- | --- |
| B1 card integration | `src/card/CardModal.tsx`, `src/card/pickers.tsx` or new `src/card/ReleasePicker.tsx`, `src/board/CardTile.tsx`, `src/board/activityText.ts`, `src/board/ListColumn.tsx` | `releaseCard` |
| B2 update pages | `src/pages/UpdatesPage.tsx`, `src/pages/ReleasePage.tsx`, `src/pages/WorkspaceHeader.tsx`, new files under `src/components/releases/` | `releasePages` |
| B3 focus and filters | `src/board/BoardHeader.tsx`, `src/board/FilterPopover.tsx`, `src/board/filters.ts`, `src/board/BoardPage.tsx`, `src/pages/WorkspacePage.tsx`, `src/hooks/useHotkeys.ts`, `src/shell/ShortcutsDialog.tsx` | `releaseFocus` |
| B4 my tasks | `src/pages/MyTasksPage.tsx`, `src/shell/AppShell.tsx` | `myTasks` |

B1 also owns the "Done list" toggle in ListColumn's list menu (`useToggleListDone`,
label `t.releases.doneList`) and the done look of cards (done badge, see section 3).

Read only for everyone (a separate task owns them): `src/components/ui/Pop.tsx`,
`src/card/DatesPicker.tsx`, `src/components/ui/DateRangeCalendar.tsx`.

Foundation files (read only for B agents): `supabase/migrations/20261221160000_releases_and_done_lists.sql`,
`src/lib/types.ts`, `src/lib/keys.ts`, `src/lib/done.ts`, `src/lib/focus.ts`,
`src/api/releases.ts`, `src/api/board.ts`, `src/api/card.ts`,
`src/hooks/useLiveTopic.ts`, `src/App.tsx`, `src/i18n/{pt,en}/index.ts`,
`src/i18n/{pt,en}/core.ts`, `src/i18n/{pt,en}/releases.ts`.

Each i18n namespace file pair exists already and is registered in both index
files. Edit only your pair: `src/i18n/pt/<ns>.ts` and `src/i18n/en/<ns>.ts`.

Shared props between B1 and B3 (both sides must follow this exactly, see section 8):
`ListColumn` gets optional props `wsId`, `releases`, `dimmedIds`; `CardTile` gets
optional props `release`, `dimmed`, `listDone`. B1 adds them to the components, B3 passes them
from `BoardPage`. All optional, so either side compiles alone.

## 2. Data model

### `public.releases` (one row per game update, per workspace)

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid | pk |
| `workspace_id` | uuid | fk workspaces, on delete cascade. Never changes (trigger error `releaseWorkspaceFixed`). |
| `name` | text | 1 to 80 chars. The database trims it. Example "Natal". |
| `version` | text or null | 1 to 20 chars. The database trims it and stores blank as null. Unique per workspace ignoring case ("V1.4" clashes with "v1.4"). Duplicate gives Postgres 23505, shown as `errors.duplicate`. |
| `color` | text | palette key (`LABEL_COLORS` keys) or `#rrggbb`. Default `'blue'`. Render with `labelCss(color)` / `labelInkFor(color)`; pick with `ColorPicker` + `LABEL_SWATCHES`. |
| `status` | text | `'planning' \| 'in_progress' \| 'testing' \| 'released' \| 'archived'`, default `'planning'`. |
| `target_date` | date or null | Comes back as `"YYYY-MM-DD"`. Parse as a LOCAL date: `const [y, m, d] = s.split('-').map(Number); new Date(y, m - 1, d)`. Never `new Date(s)` (that is UTC midnight and shifts a day in Brazil). |
| `position` | text collate "C" | fractional key. Sort with `byPosition`, new keys with `keyAtIndex` / `keyAfterLast` (`src/lib/position.ts`). |
| `released_at` | timestamptz or null | Owned by the database (a client value is ignored): set to now() when the status becomes `released`, kept while `released` or `archived`, cleared for planning, in_progress and testing. |
| `created_by` | uuid or null | default auth.uid(), must be the caller on insert, never changes. |
| `created_at` | timestamptz | |

Permissions (RLS): workspace members (and site admins) read. Workspace owners,
workspace admins and site admins insert, update, reorder and delete. Use
`canManageWorkspace(mine, profile.is_admin)` from `src/lib/roles.ts` to show or
hide the manage controls (`mine` = the workspace from `useMyWorkspaces()`).
A member who tries anyway gets zero rows (update) or an RLS error (insert); the
hooks turn both into a toast.

### `public.cards.release_id` (uuid or null)

- At most one update per card. null = backlog ("Sem update").
- Any board member sets it (normal card update).
- Must be an update of the card's own workspace (trigger, error key
  `releaseOtherWorkspace`). Checked on insert, on release change and on board move.
- Kept when the card moves to another board of the same workspace (labels are
  dropped by the old rule, the update is not).
- Deleting an update sets `release_id = null` on its cards (no activity entry
  for that).
- Index `cards_release_idx`.

### `public.lists.is_done` (boolean, default false)

- Any board member toggles it (same rule as renaming a list).
- A board may have several done lists. New lists start not done.

### `public.cards.done_at` (timestamptz or null)

- When the card became done (section 3), null while it is not done.
- Owned by the database: a client value is ignored. Set when `due_done` turns
  true or the card moves into a done list, or when its list becomes a done list;
  cleared when the card stops being done. Other edits (title, drag, release
  unlink by deleting the update) keep it.
- Existing cards with `due_done = true` got `done_at = updated_at` once.
- A done list toggle rewrites `done_at` of its cards without a per-card live
  event (the list event already reaches the board, update and My tasks topics).

### Activity `release_changed`

Logged by the database when `cards.release_id` changes (not on card insert, not
when the update is deleted). `activity.data`:

```json
{ "title": "card title",
  "from": "Natal", "from_version": "v1.4", "from_id": "uuid",
  "to": "Ano novo", "to_version": "v1.5", "to_id": "uuid" }
```

`from`/`to` (and versions, ids) are null for "no update". Text rendered by B1 in
`activityText.ts` (strings in `releaseCard`).

## 3. Done rule (`src/lib/done.ts`)

A card is done when its list `is_done` OR `due_done = true` (SQL mirror:
`private.card_is_done`). Always use these helpers, never re-implement the rule:

```ts
isCardDone(card: { due_done: boolean }, list: { is_done: boolean } | null | undefined): boolean
makeIsDone(lists: { id: string; is_done: boolean }[] | undefined): (card: { due_done: boolean; list_id: string }) => boolean
doneCount(cards: { due_done: boolean; list: { is_done: boolean } | null }[]): { done: number; total: number }
doneDueState(card: { due_at: string | null; due_done: boolean }, listDone: boolean, now?: number): DueState | null
```

- Board (lists from `useLists(boardId)`): `const isDone = makeIsDone(lists.data)`.
- Update page and My tasks (cards carry `list`): `isCardDone(card, card.list)`, `doneCount(cards)`.
- `doneDueState` returns `'done'` for any done card with a due date, otherwise
  `dueState`. `dueState` alone reads only `due_done`, so a card in a done list
  with a past date would show as overdue. Required everywhere a due state is
  shown, counted or filtered:
  - B1: `CardTile` due badge and `CardModal` due badge. `CardTile` gets the list's
    done flag from `ListColumn` (`list.is_done`); `CardModal` from the card's
    list in `useLists(boardId)`.
  - B3: `filters.ts` `matchesFilter` due part (`overdue`, `soon`, `done`) takes
    an `isDone` from `makeIsDone(lists.data)` built in BoardPage.
  - B2: overdue counts and badges on the update page use
    `doneDueState(card, card.list.is_done)`.
  - B4: My tasks groups use `isCardDone` first, so done cards never land in Overdue.

## 4. Types (`src/lib/types.ts`)

```ts
List       { ...; is_done: boolean }
CardRow    { ...; release_id: string | null; done_at: string | null }  // so BoardCard and CardDetail have them too
type ReleaseStatus = 'planning' | 'in_progress' | 'testing' | 'released' | 'archived'
interface Release { id; workspace_id; name; version: string | null; color: string; status: ReleaseStatus;
                    target_date: string | null; position; released_at: string | null; created_by: string | null; created_at }
interface ReleaseCard extends BoardCard {
  board: { id; name; position }
  list:  { id; name; position; is_done }
}
interface MyTask extends BoardCard {
  board:   { id; name; workspace_id; workspace: { id; name } | null }
  list:    { id; name; is_done }
  release: { id; name; version; color; status } | null
}
```

## 5. Query keys (`src/lib/keys.ts`)

| Key | Value | Holds |
| --- | --- | --- |
| `qk.releases(wsId)` | `['ws', wsId, 'releases']` | `Release[]` of a workspace. Under `qk.workspace(wsId)` on purpose: the existing `workspace:<ws>` listeners in BoardPage and WorkspacePage invalidate `['ws', wsId]`, so update renames and recolors reach chips and focus selectors with no extra hook. |
| `qk.release(id)` | `['r', id]` | prefix of everything of one update page |
| `qk.releaseCards(id)` | `['r', id, 'cards']` | `ReleaseCardsData` |
| `qk.allReleasePages` | `['r']` | prefix of every update page |
| `qk.me` | `['me']` | prefix of My tasks |
| `qk.myTasks` | `['me', 'cards']` | `MyTasksData` |

Existing keys you will use: `qk.lists(boardId)`, `qk.cards(boardId)`,
`qk.board(boardId)`, `qk.members(wsId)`, `qk.workspaces`.

## 6. Hooks (`src/api/releases.ts` unless noted)

Data hooks share the TanStack cache: calling the same hook in many components
costs one request. Live hooks (`use...Live`) open realtime listeners: call each
one ONCE per page, at the page level.

### Releases of a workspace

```ts
useReleases(wsId: string | undefined): UseQueryResult<Release[]>
```
All updates of the workspace, every status, sorted by `position`. Pickers and
focus selectors usually hide `released` and `archived` (except the current
value).

```ts
useRelease(wsId: string | undefined, releaseId: string | undefined): Release | null | undefined
```
From `useReleases`. `undefined` while loading, `null` when not found (deleted or
no access): show the "not found" state.

```ts
useReleasesLive(wsId: string | undefined): void
```
Joins `workspace:<wsId>` and refetches `qk.releases(wsId)`. Needed only on pages
that show updates without their own `workspace:<ws>` listener (UpdatesPage).
BoardPage and WorkspacePage already refetch `['ws', wsId]` on that topic, which
covers `qk.releases` (B3: keep those listeners; calling `useReleasesLive` there
as well is harmless, the channel is shared). The card modal lives inside
BoardPage, so it is covered.

```ts
useCreateRelease(wsId: string): UseMutationResult<Release, Error, ReleaseInput>
interface ReleaseInput { name: string; version?: string | null; color?: string; status?: ReleaseStatus; target_date?: string | null }
```
Appends at the end (position after the last one in the cache). Trim `name` and
`version` before sending; send `version: null` for empty.

```ts
useUpdateRelease(wsId: string): UseMutationResult<void, Error, { id: string; patch: ReleasePatch }>
type ReleasePatch = Partial<Pick<Release, 'name' | 'version' | 'color' | 'status' | 'target_date' | 'position'>>
```
Optimistic on `qk.releases(wsId)`; on error only this update's changed fields
roll back. Invalidates the list, that update's page and My tasks.

```ts
useReorderRelease(wsId: string): { mutate(v: { id: string; position: string }): void; isPending: boolean }
```
Drag and drop. `position = keyAtIndex(sortedWithoutMoved, targetIndex)`.

```ts
useDeleteRelease(wsId: string): UseMutationResult<void, Error, string /* releaseId */>
```
Throws `errors.forbidden` when RLS deleted nothing. On success drops the update
from the cache, removes its page cache and refetches open boards and My tasks.
Always ask with `Confirm` first (cards stay, they only lose the update).

### Card and list

```ts
useSetCardRelease(boardId: string): UseMutationResult<void, Error, { cardId: string; releaseId: string | null }>
```
Optimistic on the board cards and the open card detail (same per-field rollback
as `useUpdateCard`). Invalidates the board, every update page and My tasks.

```ts
useToggleListDone(boardId: string): UseMutationResult<void, Error, { listId: string; isDone: boolean }>
```
Optimistic on `qk.lists(boardId)`. Invalidates lists, update pages, My tasks.

`src/api/board.ts` changes:
```ts
useCreateCard(boardId).mutate({ id, listId, title, position, releaseId?: string | null })
```
`releaseId` defaults to null. Quick add passes `releaseForNewCard(getReleaseFocus(wsId).focus)`.
Also exported now: `CARD_SELECT`, `CardQueryRow`, `toBoardCard`, `patchCardCaches` (foundation use).
`useCards`, `useCardDetail` and `useLists` return the new columns (`select *`).

### Update page

```ts
useReleaseCards(releaseId: string | undefined): UseQueryResult<ReleaseCardsData>
interface ReleaseCardsData {
  cards: ReleaseCard[]   // open cards of the update, from open lists of open boards (any board of the workspace)
                         // sorted by board position, then list position, then card position
  labels: Label[]        // labels of every board in `cards` (label ids are per board)
}
```
Build `new Map(labels.map(l => [l.id, l]))` for `CardTile`. Members: `useMembers(wsId)`
(`src/api/workspaces.ts`), map `user_id -> profiles` like BoardPage does.
Open a card with `navigate(`/b/${card.board_id}/c/${card.id}`)`.

```ts
useReleasePageLive(wsId: string | undefined, releaseId: string | undefined): void
```
Joins `release:<releaseId>` (refetches only the update page, `qk.release(id)`)
and `workspace:<wsId>` (refetches the page, the workspace updates and members).
Covers: card field edits, moves (list, board), archive, delete, card entering or
leaving the update, labels, members, checklists and items, comments, attachments,
done list toggles and list renames, label renames, the update itself, board
renames, reorders and archives, member profile changes.
Not live: list reorders (position only) on a board. The board > list grouping
order catches up on the next refetch (any card event or window focus).

### My tasks

```ts
useMyTasks(): UseQueryResult<MyTasksData>
interface MyTasksData {
  cards: MyTask[]  // open cards where I am a member, open lists, open boards, all my workspaces
                   // sorted by due_at ascending (no date last), then title
  labels: Label[]  // labels of every board in `cards`
}
```
Grouping is the page's job. Suggested rule (local time, `now = Date.now()`):
- Done: `isCardDone(card, card.list)`; show in "Done in last 7 days" when
  `done_at` is within `MY_TASKS_DONE_DAYS` (7) days, sorted by `done_at`
  descending. The query already drops cards done before that (server filter on
  `done_at`), so a done card with an older `done_at` only appears briefly from a
  stale cache: hide it.
- Not done, by `due_at` (local time): before now = Overdue; later today = Today;
  from tomorrow to the end of the 7th day from today = This week; no `due_at` =
  No date. Cards due after that are not in the requested groups: show them in an
  extra "Later" group after This week (strings in `myTasks`).

```ts
useMyTasksLive(): void
```
Joins `tasks:<me>` and `workspace:<ws>` for each of my workspaces. Refetches
`qk.myTasks`. Covers card fields, membership, labels, checklists and items,
comments and attachments (so `CardTile` badges stay live), list and label
changes, board and update changes.

```ts
useSetMyTaskDueDone(): UseMutationResult<void, Error, { card: MyTask; done: boolean }>
```
Optimistic on `qk.myTasks` (`due_done` and `done_at`, same rule as the database),
rolls back on error, then refetches My tasks, the card's board and its update page.

### Live helper (`src/hooks/useLiveTopic.ts`)

```ts
useLiveTopic(topic: string | null, keys: QueryKey[], withPresence?: boolean): PresenceUser[]   // existing
useLiveTopics(topics: string[], keys: QueryKey[]): void                                       // new, several topics
```

### Key sequences (`src/hooks/useHotkeys.ts`)

```ts
useHotkeys(map: Record<string, () => void>, enabled?: boolean): void       // existing, single keys
useKeySequence(map: Record<string, () => void>, enabled?: boolean): void  // new, e.g. { 'g m': fn }
```
`useKeySequence` already exists (foundation added it before handing the file to
B3). B3 may extend the file but must keep both exports and signatures.

## 7. Live topics (database side)

| Topic | Who can join | What arrives |
| --- | --- | --- |
| `board:<id>` | board members | unchanged (every write on the board) |
| `workspace:<id>` | workspace members | unchanged, plus every `releases` insert, update, delete |
| `user:<id>` | that user | unchanged (memberships). AppShell refetches all `['ws']` and `['b']` on it. |
| `release:<id>` | members of the update's workspace | the update itself; its cards (also the old update when a card leaves); card children (labels, members, checklists, items, comments, attachments); list name, done and archive changes and label renames that touch its cards |
| `tasks:<id>` | that user | cards where the user is a member; their own `card_members` rows added or removed; labels, checklists, items, comments and attachments on those cards; list name, done and archive changes and label renames that touch those cards |

`tasks:` is separate from `user:` on purpose: card edits are frequent and the
`user:` listener in AppShell refetches every board and workspace query.
List reorders (position only) do not fan out. A card update that only changes
`done_at` (done list toggle) sends no event; the list event covers it. Events
are `{ table, op }` only; clients refetch.

## 8. Update focus (`src/lib/focus.ts`)

Per workspace, saved in localStorage key `releaseFocus:<wsId>` as
`{ "focus": "all" | "none" | "<releaseId>", "dim": boolean }`.

```ts
type ReleaseFocus = 'all' | 'none' | string   // string = release id
interface ReleaseFocusState { focus: ReleaseFocus; dim: boolean }

useReleaseFocus(wsId: string | undefined): {
  focus: ReleaseFocus; dim: boolean
  setFocus(f: ReleaseFocus): void   // no-op without wsId
  setDim(d: boolean): void
}
getReleaseFocus(wsId: string): ReleaseFocusState            // outside React (event handlers)
setReleaseFocus(wsId: string, patch: Partial<ReleaseFocusState>): void
resolveReleaseFocus(focus: ReleaseFocus, releases: { id: string }[] | undefined): ReleaseFocus
  // 'all' when the saved id is not among the loaded releases (deleted update)
matchesReleaseFocus(releaseId: string | null, focus: ReleaseFocus): boolean
releaseForNewCard(focus: ReleaseFocus): string | null        // quick add
encodeFocusToken(focus: ReleaseFocus): string                // '' for 'all'
decodeFocusToken(token: string | null | undefined): ReleaseFocus | null  // null when missing or invalid
```

All components of a workspace see the same focus at once (one store, also synced
across tabs). Always run the saved focus through `resolveReleaseFocus(focus,
releases.data)` before filtering, so a deleted update never hides every card.

Behaviour (B3 implements on BoardPage and WorkspacePage):
- Focus `'all'`: no change. `'none'`: only cards with `release_id === null`.
  `<id>`: only that update's cards.
- `dim = false`: cards outside the focus are hidden (count them in `hiddenCount`
  like the filter does). `dim = true`: they stay in place, rendered dimmed
  (`dimmedIds`).
- Board header shows "12 de 40" (visible of total open cards on the board) while
  a focus or filter is active, and a focus chip with an x to clear (back to 'all').
- Quick add (B1, ListColumn): `releaseId: releaseForNewCard(resolved focus)`.
  ListColumn reads the focus itself with `useReleaseFocus(props.wsId)`.

### Board URL filter `?f=`

The board route is `#/b/:boardId` (and `#/b/:boardId/c/:cardId`); the filter goes
in the hash query: `#/b/<id>?f=<value>` (react-router `useSearchParams`).

`<value>` is a list of `key:value` parts joined by `;`, in this order, each part
present only when not empty:

| Part | Meaning | Value |
| --- | --- | --- |
| `r` | update focus | `encodeFocusToken(focus)`: `none` or a release id |
| `l` | label filter | label ids joined by `,` |
| `a` | area filter | area ids and/or `none`, joined by `,` |
| `m` | member filter | user ids joined by `,` |
| `d` | due filter | `overdue`, `soon`, `done`, `none` joined by `,` |
| `me` | only my cards (hotkey q) | `1` |
| `q` | text | the raw text; always the LAST part, everything after `q:` is the text (it may contain `;` or `,`) |

Example: `?f=r:00000000-0000-4000-8000-000000000070;m:00000000-0000-4000-8000-000000000001;d:overdue,soon;q:boss fight`.
Let `URLSearchParams` do the percent-encoding. Remove `f` entirely when the
filter is empty and the focus is `'all'`.

Rules:
- On board load, a present `f` wins: apply its parts to the board filter, and if
  it has `r`, call `setReleaseFocus(wsId, { focus: decodeFocusToken(r) })` (so the
  shared link shows the same cut, and the receiver's focus follows it).
  Unknown or invalid parts are ignored.
- After that, every change of filter or focus rewrites `f` with
  `setSearchParams(..., { replace: true })` (no history spam). The focus part is
  written even when it came from localStorage.
- The update focus lives in focus.ts, not in `BoardFilter`. `BoardFilter`
  (filters.ts, B3) gains `mine: boolean` for "only my cards"
  (`card.member_ids` includes my user id); count it in `filterCount`.
- FilterPopover gets an "Update" group: All, each open update, "Sem update
  (backlog)". It edits the workspace focus (setFocus), not a separate filter.

### B1 and B3 shared props

```ts
// src/board/ListColumn.tsx (B1 adds, B3 passes from BoardPage)
interface ListColumnProps {
  ...existing
  wsId?: string                     // board's workspace, for focus and quick add
  releases?: Map<string, Release>   // id -> update, for the CardTile chip
  dimmedIds?: Set<string>           // cards to render dimmed (focus dim mode)
}
// src/board/CardTile.tsx (B1)
interface CardTileProps {
  ...existing
  release?: Release | null   // chip: small dot/fill with labelCss(release.color) + version (or name when no version)
  dimmed?: boolean           // opacity-40 or similar, still clickable and draggable
  listDone?: boolean         // card's list is a done list: due badge via doneDueState (section 3)
}
```
B3 builds `releases` from `useReleases(wsId)` and `dimmedIds` from the resolved focus
when `dim` is on. B2 reuses `CardTile` on the update page and passes `release`
only if it wants the chip there (the whole page is one update, so it may omit it).
B2 and B4 pass `listDone={card.list.is_done}` when they reuse `CardTile`.

## 9. Routes (`src/App.tsx`)

| Route | Page | Owner |
| --- | --- | --- |
| `#/w/:wsId/updates` | `UpdatesPage` (list, create, edit, reorder, delete) | B2 |
| `#/w/:wsId/updates/:releaseId` | `ReleasePage` | B2 |
| `#/me` | `MyTasksPage` | B4 |

The three page files exist as compilable stubs; replace their bodies, keep the
export names. Links: workspace tab "Updates" in `WorkspaceHeader` (B2), nav item
in `AppShell` (B4), card links `#/b/<boardId>/c/<cardId>`.

## 10. i18n

| Namespace | Files | Owner | Starts with |
| --- | --- | --- | --- |
| `releases` | `src/i18n/{pt,en}/releases.ts` | foundation (read only) | shared strings, below |
| `releaseCard` | `src/i18n/{pt,en}/releaseCard.ts` | B1 | `{}` |
| `releasePages` | `src/i18n/{pt,en}/releasePages.ts` | B2 | `updatesTitle`, `releaseTitle` (used by the stubs) |
| `releaseFocus` | `src/i18n/{pt,en}/releaseFocus.ts` | B3 | `{}` |
| `myTasks` | `src/i18n/{pt,en}/myTasks.ts` | B4 | `title` |

Use with `const t = useT()` then `t.releaseCard.x`, or `tr()` outside React.

Shared `t.releases` (use these instead of new copies):
```ts
update: 'Update'            updates: 'Updates'
status: { planning: 'Planejando', in_progress: 'Em desenvolvimento', testing: 'Testando', released: 'Lançado', archived: 'Arquivado' }
none: 'Sem update'          // a card without update
backlog: 'Sem update (backlog)'  // focus option
all: 'Todos'                // focus option
doneList: 'Lista de concluídos'
```
Server errors added to `errors.server` (mapped automatically by `errorMessage`):
`releaseOtherWorkspace`, `releaseWorkspaceFixed`.

Plurals and numbers: write functions in your namespace, e.g.
`daysLeft: (n: number) => (n === 1 ? 'falta 1 dia' : `faltam ${n} dias`)`.

## 11. Hotkeys

Existing: `n` new card (board), `f` filter (board), `/` search, `?` shortcuts.

| Key | Where | Action | Owner |
| --- | --- | --- | --- |
| `u` | BoardPage and WorkspacePage | open the update focus selector | B3 |
| `q` | BoardPage | toggle only my cards | B3 |
| `g m` | everywhere (AppShell) | `navigate('/me')` | B4 registers with `useKeySequence({ 'g m': ... })` in AppShell; B3 lists all three in ShortcutsDialog |

## 12. Mock server (screenshots only)

`node C:\Users\kyros\AppData\Local\Temp\claude\s\367926955368\scratchpad\mock\server.mjs`
serves a fake Data API on `127.0.0.1:54321` (it never talks to the real project).
Run the app against it with `VITE_SUPABASE_URL=http://127.0.0.1:54321` and any
publishable key, on a port other than 5180.

Data: workspace "Solo Leveling RPG" (`...0010`) with updates Natal v1.4
(`...0070`, in_progress, target in 4 days), Ano novo v1.5 (`...0071`, planning),
Halloween v1.3 (`...0072`, released). Board "Sprint 4: Combate" (`...0020`) list
"Feito" is a done list; board "Inimigos e chefes" (`...0021`) has lists "Ideias"
and "Pronto" (done) and cards in both updates. The signed-in user is Kyros
(`...0001`), member of 6 cards (My tasks). The mock keeps PATCH changes to
releases, lists, cards and boards in memory, creates releases and cards on POST,
and deletes releases (unlinking cards). Card PATCH and POST set `updated_at` and
keep `done_at` like the database (also on a list `is_done` PATCH); POST on cards
returns the row. It ignores `select`, filters and `!inner` embeds (so the My
tasks `done_at` cut and the embed syntax are only checked against a real
PostgREST). It does not do RLS or realtime. Restart it to reset the data.

## 13. Pitfalls

- `target_date` is a plain date: parse as local date (section 2).
- Release color is a palette key or hex: always through `labelCss`.
- Do not call `use...Live` hooks inside list items; once per page.
- Do not re-implement the done rule; use `src/lib/done.ts`.
- `useRelease` returns `undefined` while loading and `null` when missing: handle both.
- Saved focus may point at a deleted update: always `resolveReleaseFocus`.
- PostgREST hides rows RLS will not change: zero rows is not an error. The
  delete hook already checks it; for update forms, hide controls from members.
