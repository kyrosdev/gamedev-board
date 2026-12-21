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
