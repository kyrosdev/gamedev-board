# Funções e ramos: contract for the UI work

Foundation for "função de cada pessoa" (Scripter, Builder...) and "ramo" of a
card (Programação, Interface...): database, types, hooks, chips, i18n and
the screens that use them.

Words: pt "Ramo/Ramos" and "Função/Funções"; en "Area/Areas" and
"Function/Functions" (never "Role": that word is the workspace role).

Rules (same as the rest of the project): no em dash anywhere; all UI text in
i18n; reuse `Menu`, `MenuItem`, `ContextMenu`, `Modal`, `Confirm`, `Button`,
`ColorPicker`, `States`, `labelCss`, `labelInkFor`.
Checks: `npx tsc -b --noEmit`, `npx eslint src`.

## 1. Data

Migration `supabase/migrations/20261221180000_team_functions_and_areas.sql`.

| Table | Columns | Who writes |
| --- | --- | --- |
| `areas` | `id, name (1..40), color (palette key or #rrggbb), position ("C"), created_at` | site admin |
| `team_functions` | `id, area_id (cascade), name (1..40), position, created_at` | site admin |
| `profile_functions` | `user_id, function_id` (pk both, cascades) | site admin |
| `cards.area_id` | `uuid null`, on area delete set null | card editors (cards_update policy; viewers cannot) |

Every active user reads the three tables. A function has no color: it uses its
area's color. Seed (9 areas, one function each): Programação/Scripter,
Build/Builder, Interface/UI Designer, Modelagem/Modeler, Animação/Animator,
VFX/VFX Artist, Áudio/Sound Designer, Game Design/Game Designer, Testes/Tester.

Deleting an area deletes its functions, removes them from people and clears
the area from every card (database cascades). Deleting a function removes it
from people.

## 2. Types (`src/lib/types.ts`)

```ts
interface Area { id; name; color; position; created_at }
interface TeamFunction { id; area_id; name; position; created_at }
interface ProfileFunction { user_id; function_id }
CardRow.area_id: string | null   // so BoardCard, MyTask, CardDetail have it too
```

Board, update page and My tasks queries select `*`, so `area_id` is already in
`BoardCard` / `MyTask` / `CardDetail`.

## 3. Query keys (`src/lib/keys.ts`)

`qk.teams` (`['teams']`, prefix of the three below), `qk.areas`,
`qk.teamFunctions`, `qk.profileFunctions`.

## 4. Hooks (`src/api/teams.ts`)

Queries:

- `useAreas()`: `UseQueryResult<Area[]>`, sorted by position.
- `useTeamFunctions()`: `UseQueryResult<TeamFunction[]>`, sorted by position.
- `useProfileFunctions()`: `UseQueryResult<ProfileFunction[]>` (all people).
- `useTeamIndex(): TeamIndex`, the one most screens want:
  - `areas: Area[]` (sorted)
  - `functions: TeamFunctionWithArea[]` (sorted by area order, then position)
  - `areaById: Map<string, Area>`
  - `functionById: Map<string, TeamFunctionWithArea>`
  - `functionsOf(userId): TeamFunctionWithArea[]` (stable empty array when none)
  - `isLoading`, `isError`, `error` (first error of the three queries)
- `type TeamFunctionWithArea = TeamFunction & { area: Area | null }`
- `buildTeamIndex(areas, functions, links)`: the pure helper behind it.

Mutations (site admins; RLS refuses everyone else and the hooks throw
`tr().errors.forbidden`, toasted by the MutationCache unless `inlineErrors`):

| Hook | `mutate(...)` | Notes |
| --- | --- | --- |
| `useCreateArea(inlineErrors?)` | `{ name, color }` | appends at the end; returns the `Area` |
| `useUpdateArea(inlineErrors?)` | `{ id, patch: { name?, color?, position? } }` | optimistic |
| `useDeleteArea()` | `id` | also refreshes boards, update pages, My tasks |
| `useCreateTeamFunction(inlineErrors?)` | `{ area_id, name }` | appends at the end; returns the `TeamFunction` |
| `useUpdateTeamFunction(inlineErrors?)` | `{ id, patch: { name?, area_id?, position? } }` | optimistic |
| `useDeleteTeamFunction()` | `id` | |
| `useSetUserFunctions()` | `{ userId, functionIds: string[] }` | replaces the person's whole set; optimistic |

Names are trimmed by the hooks. Reorder: `position` from `keyAtIndex`
(`src/lib/position.ts`) on the sorted list without the moved item.

Card area: no new hook. Use `useUpdateCard(card.board_id)` from
`src/api/board.ts`: `mutate({ cardId, patch: { area_id: id | null } })`. It is
optimistic on the board and card caches and refreshes update pages and My tasks.

## 5. Live updates

- Card area changes: the normal card broadcast (board, update and tasks topics).
  Nothing to add.
- A person's functions: the database sends the existing `profiles` change event
  on `workspace:<id>` of every workspace the person is in. MembersPage must add
  `qk.profileFunctions` to the keys of its `useLiveTopic('workspace:...')` call.
- Areas and functions themselves: no realtime (rare, site-wide). The hooks
  invalidate `qk.teams` after their own writes; others see it on the next
  refetch (staleTime 30 s, window focus).

## 6. Components (`src/components/teams/`)

- `AreaChip({ area, size = 'sm', className?, title? })`
  - `area: Pick<Area, 'name' | 'color'> | null`; null renders a muted "Sem ramo".
  - `size: 'sm'` (h-5, 11px, for the card tile and My tasks rows) or `'md'`
    (h-7, 13px, for the card modal and admin lists).
  - Look: neutral pill (`bg-hover`) with a dot in the area color, then the name.
- `FunctionChip({ fn, size = 'sm', className? })`
  - `fn: Pick<TeamFunction, 'name'> & { area: Pick<Area, 'name' | 'color'> | null }`
    (a `TeamFunctionWithArea` fits).
  - Look: the name on a soft tint of the area color, thin ring of the same color.

## 7. i18n

| Namespace | Content | Owner |
| --- | --- | --- |
| `teams` | shared words: `area`, `areas`, `noArea`, `areaTitle(name)`, `functionTitle(fn, area)` | foundation (read only) |
| `teamsAdmin` | Admin page (areas, functions, assigning functions) and Members page chips. Starts with `title: 'Ramos e funções'` | admin screen |
| `teamsCard` | card tile chip, card modal picker, board filter popover. Starts with `label: 'Ramo'` | card/board screen |
| `teamsTasks` | My tasks area filter and row chip. Starts with `filter: 'Ramo'` | My tasks screen |

Files: `src/i18n/{pt,en}/<namespace>.ts`, already registered in both `index.ts`
(do not edit those). Add keys to pt and en together (en is typed `typeof Pt`).
Keep or rename the starter key, as long as pt and en match.

## 8. Screens (what each one does)

- Admin page (`src/pages/AdminPage.tsx`): site admin creates, renames,
  recolors (ColorPicker with label palette), optionally reorders and deletes
  areas and functions. Area delete uses `Confirm` and says it also removes its
  functions from people and clears the area from cards. Assign functions to a
  person (multi-select, `useSetUserFunctions`).
- Members page (`src/pages/MembersPage.tsx`): read-only `FunctionChip`s next
  to each person (`useTeamIndex().functionsOf(userId)`), plus the live key from
  section 5.
- Card tile (`src/board/CardTile.tsx`): compact `AreaChip size="sm"` in the
  badges row (card has `area_id`; look it up in `areaById`; hide when null or
  unknown). Note `hasBadges` must count the area.
- Card modal: "Ramo" section near release/labels. Editors (`useCanEdit`) get a
  `Menu` picker with every area plus "Sem ramo"; viewers see the chip only.
- Board filter (`src/board/FilterPopover.tsx`, `filters.ts`, BoardPage /
  BoardHeader): an Area section, multi-select like labels, plus "Sem ramo".
  Suggested shape: `BoardFilter.areas: string[]` holding area ids and the
  token `'none'`; match when `areas` is empty or contains `card.area_id ?? 'none'`;
  counts in `filterCount`; URL part `a:<ids and/or none>` next to `l:`.
- My tasks (`src/pages/MyTasksPage.tsx`): `AreaChip size="sm"` on each row;
  an Area filter menu like the workspace/update menus, single select: all, each
  area, "Sem ramo". URL param `?area=<area id>` or `?area=none` (absent = all).
  Show the menu only when `useAreas().data` has at least one area. An unknown id
  in the URL behaves like "all".

## 9. "Para": a card meant for a function

A card can be meant for one team function ("Para: Scripter") before anyone
takes it. People with that function see it in My tasks, section "Para a sua
função", while the card has no members. "Pegar tarefa" adds the person as a
card member; then the card leaves the section and shows in their normal
task groups. A specific person is still the card's Membros, as before.

Words: pt "Para", "Ninguém", "Para a sua função", "Pegar tarefa"; en "For",
"Nobody", "For your function", "Take task" (never "role").

### Data

Migration `supabase/migrations/20261221190000_card_function.sql` (safe to run twice).

| Column | Type | Who writes |
| --- | --- | --- |
| `cards.function_id` | `uuid null` references `team_functions`, on function delete set null (index `cards_function_idx`) | card editors (cards_update policy; viewers cannot) |

Taking a card is a plain `card_members` insert of yourself (card_members_insert:
edit rights and workspace member, so viewers are refused). Not exclusive: two
people who press "Pegar tarefa" at the same moment both become members.

### Live

Trigger function `private.broadcast_function_card()` sends a `change` event to
`tasks:<user>` of each member of the card's workspace who has the card's
function (`private.function_holder_topics`), viewers included. That topic is
already joined by My tasks and the AppShell badge and refetches no board, so
open boards of the workspace are not touched. Only cards that matter to the
section send:

- `cards` insert, update or delete when the old or new row has a `function_id`
  and nobody is on the card (updates that only touch `position`,
  `description`, `updated_at` or `done_at` send nothing). Covers set, change
  (holders of the old and the new function) and clear of the function, moves,
  archive, due done and function delete (set null). A deleted card always
  sends (its members are gone by then).
- `card_members`: the first member in (taken) or the last member out (given
  back) of an open card with a `function_id`. Clients add one member per
  statement.
- `lists` rename, done flag, archive or restore when the list holds open
  untaken function cards (a done list toggle sends one list event, not one per
  card).
- `card_labels` insert/delete, `checklists` delete and `checklist_items`
  insert/delete/done of an open untaken function card (row content).

Cards without a function send nothing extra. Board archives and function
assignments already reach My tasks on `workspace:<ws>`. Not covered (rare):
label renames and recolors.

### Types and keys

- `CardRow.function_id: string | null` (so `BoardCard`, `MyTask`, `CardDetail` have it).
- `qk.functionTasks` = `['me', 'cards', 'function']`. The hook adds the
  user's function ids as a 4th part. It sits under `qk.myTasks` on purpose:
  every `qk.myTasks` invalidation (card edits, `useMyTasksLive`, the AppShell
  badge listener, the done flow, `patchListedCards`) also covers it.

### Hooks (`src/api/releases.ts`)

- `useMyFunctionIds(): string[]`: ids of my functions (stable empty array).
- `useFunctionTasks(): UseQueryResult<MyTasksData>`: open cards (card, list
  and board not archived, `done_at` null) of my workspaces (RLS) whose
  `function_id` is one of mine and that have no members. Same `MyTask` shape,
  order (due date, none last, then title) and `labels` as `useMyTasks`.
  Disabled (no `data`) when I have no functions.
- `useTakeCard()`: `mutate(card: MyTask)` inserts `card_members { card_id, user_id: me }`.
  Optimistic: the card leaves every `qk.functionTasks` cache; rollback on
  error (RLS refusal is an error, toasted by the MutationCache). A
  unique-violation (already a member) counts as success. Settles by
  invalidating `qk.myTasks` (both lists), the card's board and update. The
  hook does not toast success: the screen calls
  `toast.success(t.teamsFor.taken(card.title))` in `onSuccess` of `mutate`.
- `useMyTasksLive()`: unchanged topics; now also refreshes
  `qk.profileFunctions` (a function given to me arrives as a `profiles` event
  on `workspace:<ws>` and changes the section). The live hook cannot filter by
  table, so it refetches that small list on every event.

Card function: no new hook. `useUpdateCard(card.board_id).mutate({ cardId, patch: { function_id } })`.
When a function is picked and the card has no `area_id`, send
`{ function_id: id, area_id: fn.area_id }` in the same patch. "Ninguém" sends
`{ function_id: null }` (area stays).

### i18n

Namespace `teamsFor` (`src/i18n/{pt,en}/teamsFor.ts`, registered in both
`index.ts`): `label`, `nobody`, `change`, `title(fn)`, `hint`,
`sectionTitle`, `sectionHint`, `take`, `taking`, `taken(title)`. Screens add keys to pt and en together.

### Screens

- Card modal: "Para" control next to Update/Ramo. Editors (`useCanEdit`) get a
  `Menu`: functions grouped by area (`useTeamIndex().functions`, area name as
  group heading), then "Ninguém". Shows `FunctionChip size="md"`, or
  "Ninguém" muted. Viewers see the chip only.
- Card tile: `FunctionChip size="sm"` in the badges row when `function_id`
  resolves in `functionById`; if the tile also shows the `AreaChip` and the
  card's area equals the function's area, show only the function chip.
  `hasBadges` must count it.
- My tasks: section "Para a sua função" at the top, rows like the task rows
  plus "Pegar tarefa" (hidden where `useCanEdit(card.board.workspace_id)` is
  false). Hidden when I have no functions or the filtered list is empty. The
  workspace, update and area filters apply to it. If it fails to load, a
  small inline line with "Tentar de novo" shows instead. With no own tasks,
  the big empty state only shows when the section is empty too; filters that
  hide everything show the filtered empty state with "Limpar filtros".

Mock (`scratchpad/mock/server.mjs`): user 1 (Scripter, Game Designer) has 3
untaken function cards; `POST/DELETE card_members` change the card's
members; `PATCH cards` takes `function_id`; deleting a function clears it.
