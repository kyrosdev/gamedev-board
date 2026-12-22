import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { AlertTriangle, Check, CheckSquare, ChevronDown, ChevronRight, Circle, CircleCheck, Clock, Kanban, ListTodo, Maximize2, UserPlus, X } from 'lucide-react'
import { MY_TASKS_DONE_DAYS, useFunctionTasks, useMyTasks, useMyTasksLive, useSetMyTaskDueDone } from '../api/releases'
import { useAreas, useTeamIndex, type TeamFunctionWithArea } from '../api/teams'
import { useMyWorkspaces } from '../api/workspaces'
import { requestCompleteCard } from '../card/completeCard'
import { AreaChip } from '../components/teams/AreaChip'
import { FunctionChip } from '../components/teams/FunctionChip'
import { TakeCardButton } from '../components/teams/tasks/TakeCardButton'
import { useTakeTask } from '../components/teams/tasks/useTakeTask'
import { ContextMenu, Menu, MenuItem, MenuLabel, MenuSeparator } from '../components/ui/Menu'
import { ReleaseChip } from '../board/CardTile'
import { Button } from '../components/ui/Button'
import { EmptyState, ErrorState, Skeleton } from '../components/ui/States'
import { WorkspaceIcon } from '../components/workspaces/WorkspaceIcon'
import { useCanEdit } from '../hooks/useCanEdit'
import { useNow } from '../hooks/useNow'
import { useT } from '../i18n'
import { addDays, formatRelative, formatShortDate, formatTime, isSameDay, startOfDay, type DueState } from '../lib/dates'
import { doneDueState, isCardDone } from '../lib/done'
import { decodeFocusToken, encodeFocusToken, matchesReleaseFocus, resolveReleaseFocus, type ReleaseFocus } from '../lib/focus'
import { reducedMotion, useFlip } from '../lib/motion'
import { colorName, labelCss, labelInkFor } from '../lib/palette'
import type { Area, Label, MyTask } from '../lib/types'

// My tasks (#/me): every open card I am a member of, in all my workspaces,
// grouped by due date. Grouping happens here (docs/essentials-spec.md, section 6).

type GroupId = 'overdue' | 'today' | 'week' | 'later' | 'none' | 'done'
const GROUP_ORDER: GroupId[] = ['overdue', 'today', 'week', 'later', 'none', 'done']
const DAY = 86400_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Local-time buckets. Done cards first (so they never land in Overdue), stale done cards hidden. */
function groupTasks(cards: MyTask[], now: number): Record<GroupId, MyTask[]> {
  const groups: Record<GroupId, MyTask[]> = { overdue: [], today: [], week: [], later: [], none: [], done: [] }
  const today = startOfDay(new Date(now))
  const endToday = addDays(today, 1).getTime()
  // From tomorrow to the end of the 7th day from today.
  const endWeek = addDays(today, 8).getTime()
  for (const card of cards) {
    if (isCardDone(card, card.list)) {
      // A done card older than the window only shows up from a stale cache.
      if (!card.done_at || now - new Date(card.done_at).getTime() <= MY_TASKS_DONE_DAYS * DAY) groups.done.push(card)
      continue
    }
    if (!card.due_at) {
      groups.none.push(card)
      continue
    }
    const due = new Date(card.due_at).getTime()
    groups[due < now ? 'overdue' : due < endToday ? 'today' : due < endWeek ? 'week' : 'later'].push(card)
  }
  groups.done.sort((a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? ''))
  return groups
}

interface ReleaseOption {
  id: string
  name: string
  version: string | null
  color: string
  workspace: string
}

export function MyTasksPage() {
  const t = useT()
  const tasks = useMyTasks()
  // "Para a sua função": open cards for my functions that nobody took yet (no data without functions).
  const fnTasks = useFunctionTasks()
  useMyTasksLive()
  const workspaces = useMyWorkspaces()
  const areasQuery = useAreas()
  const { functionById } = useTeamIndex()
  const areaList = areasQuery.data ?? []
  const now = useNow()
  const [params, setParams] = useSearchParams()

  const all = tasks.data?.cards ?? []
  const fnAll = fnTasks.data?.cards ?? []
  const labels = new Map([...(tasks.data?.labels ?? []), ...(fnTasks.data?.labels ?? [])].map((l) => [l.id, l]))
  const areas = new Map(areaList.map((a) => [a.id, a]))

  // Filters live in the URL (?ws=<id>&r=<update token>&area=<id|none>), so a reload keeps them.
  const wsParam = params.get('ws')
  const wsFilter = wsParam && (workspaces.data ?? []).some((w) => w.id === wsParam) ? wsParam : null
  const inWs = wsFilter ? all.filter((c) => c.board.workspace_id === wsFilter) : all
  const fnInWs = wsFilter ? fnAll.filter((c) => c.board.workspace_id === wsFilter) : fnAll

  // The section's cards also offer their updates in the filter.
  const releaseOptions = collectReleases([...inWs, ...fnInWs])
  const releaseFilter: ReleaseFocus = tasks.data
    ? resolveReleaseFocus(decodeFocusToken(params.get('r')) ?? 'all', releaseOptions)
    : 'all'
  // Areas are site-wide, so the area filter survives a workspace switch. An unknown id means all.
  // While areas load, trust any id-shaped value: no unfiltered flash, and other filters keep it in the URL.
  const areaParam = params.get('area')
  const areaFilter =
    areaParam === 'none' || (areaParam && (areasQuery.isPending ? UUID.test(areaParam) : areas.has(areaParam))) ? areaParam : null
  const matches = (c: MyTask) =>
    matchesReleaseFocus(c.release_id, releaseFilter) && (!areaFilter || (c.area_id ?? 'none') === areaFilter)
  const visible = inWs.filter(matches)
  const fnVisible = fnInWs.filter(matches)
  const filtered = !!wsFilter || releaseFilter !== 'all' || !!areaFilter

  const setFilter = (ws: string | null, r: ReleaseFocus, area: string | null = areaFilter) => {
    const next = new URLSearchParams(params)
    if (ws) next.set('ws', ws)
    else next.delete('ws')
    const token = encodeFocusToken(r)
    if (token) next.set('r', token)
    else next.delete('r')
    if (area) next.set('area', area)
    else next.delete('area')
    setParams(next, { replace: true })
  }

  const groups = groupTasks(visible, now)
  const openTotal = all.filter((c) => !isCardDone(c, c.list)).length
  const openVisible = visible.filter((c) => !isCardDone(c, c.list)).length
  // Workspace names only help when the cards come from more than one.
  const showWorkspace = new Set([...all, ...fnAll].map((c) => c.board.workspace_id)).size > 1
  const multiWs = (workspaces.data?.length ?? 0) > 1
  // Filters also make sense with only cards for my functions.
  const hasCards = all.length > 0 || fnAll.length > 0

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-medium">{t.myTasks.title}</h1>
          {tasks.data && all.length ? <p className="mt-0.5 text-sm text-muted">{t.myTasks.openCount(filtered ? openVisible : openTotal)}</p> : null}
        </div>
        {tasks.data && hasCards ? (
          <div className="flex flex-wrap items-center gap-2">
            {multiWs ? (
              <Menu
                align="end"
                trigger={
                  <FilterButton active={!!wsFilter}>
                    {wsFilter ? (workspaces.data?.find((w) => w.id === wsFilter)?.name ?? t.myTasks.workspace) : t.myTasks.allWorkspaces}
                  </FilterButton>
                }
              >
                <MenuItem icon={<Tick on={!wsFilter} />} onSelect={() => setFilter(null, releaseFilter === 'none' ? 'none' : 'all')}>
                  {t.myTasks.allWorkspaces}
                </MenuItem>
                <MenuSeparator />
                {(workspaces.data ?? []).map((w) => (
                  <MenuItem
                    key={w.id}
                    icon={<Tick on={wsFilter === w.id} />}
                    onSelect={() => setFilter(w.id, releaseFilter === 'none' ? 'none' : 'all')}
                  >
                    <WorkspaceIcon ws={w} size={18} />
                    <span className="max-w-56 truncate">{w.name}</span>
                  </MenuItem>
                ))}
              </Menu>
            ) : null}
            {releaseOptions.length ? (
              <Menu
                align="end"
                trigger={
                  <FilterButton active={releaseFilter !== 'all'}>
                    {releaseFilter === 'all' ? (
                      t.releaseFocus.trigger(t.releases.all)
                    ) : releaseFilter === 'none' ? (
                      t.releases.backlog
                    ) : (
                      <ReleaseOptionLabel r={releaseOptions.find((r) => r.id === releaseFilter)!} />
                    )}
                  </FilterButton>
                }
              >
                <MenuItem icon={<Tick on={releaseFilter === 'all'} />} onSelect={() => setFilter(wsFilter, 'all')}>
                  {t.releases.all}
                </MenuItem>
                <MenuSeparator />
                {releaseOptions.map((r, i) => (
                  <div key={r.id}>
                    {showWorkspace && r.workspace !== releaseOptions[i - 1]?.workspace ? <MenuLabel>{r.workspace}</MenuLabel> : null}
                    <MenuItem icon={<Tick on={releaseFilter === r.id} />} onSelect={() => setFilter(wsFilter, r.id)}>
                      <ReleaseOptionLabel r={r} />
                    </MenuItem>
                  </div>
                ))}
                <MenuSeparator />
                <MenuItem icon={<Tick on={releaseFilter === 'none'} />} onSelect={() => setFilter(wsFilter, 'none')}>
                  {t.releases.backlog}
                </MenuItem>
              </Menu>
            ) : null}
            {areaList.length ? (
              <Menu
                align="end"
                trigger={
                  <FilterButton active={!!areaFilter}>
                    {areaFilter === 'none' ? (
                      t.teams.noArea
                    ) : areaFilter ? (
                      <AreaOptionLabel area={areas.get(areaFilter)!} />
                    ) : (
                      t.teamsTasks.allAreas
                    )}
                  </FilterButton>
                }
              >
                <MenuItem icon={<Tick on={!areaFilter} />} onSelect={() => setFilter(wsFilter, releaseFilter, null)}>
                  {t.teamsTasks.allAreas}
                </MenuItem>
                <MenuSeparator />
                {areaList.map((a) => (
                  <MenuItem key={a.id} icon={<Tick on={areaFilter === a.id} />} onSelect={() => setFilter(wsFilter, releaseFilter, a.id)}>
                    <AreaOptionLabel area={a} />
                  </MenuItem>
                ))}
                <MenuSeparator />
                <MenuItem icon={<Tick on={areaFilter === 'none'} />} onSelect={() => setFilter(wsFilter, releaseFilter, 'none')}>
                  {t.teams.noArea}
                </MenuItem>
              </Menu>
            ) : null}
            {filtered ? (
              <Button variant="ghost" size="sm" onClick={() => setFilter(null, 'all', null)}>
                <X size={16} /> {t.myTasks.clearFilters}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {tasks.isPending ? (
        <div className="space-y-6" aria-busy>
          {[3, 2].map((n, g) => (
            <div key={g} className="space-y-1.5">
              <Skeleton className="mb-3 h-4 w-28" />
              {Array.from({ length: n }, (_, i) => (
                <Skeleton key={i} className="h-16" />
              ))}
            </div>
          ))}
        </div>
      ) : tasks.isError ? (
        <ErrorState error={tasks.error} onRetry={() => tasks.refetch()} />
      ) : (
        <div className="space-y-8">
          {fnTasks.isError && !fnTasks.data ? (
            // Small on purpose: my own tasks below still loaded.
            <div className="flex items-center gap-3 rounded-xl border border-dashed border-line-strong px-4 py-3">
              <AlertTriangle size={20} className="shrink-0 text-danger" />
              <p className="min-w-0 flex-1 text-sm">
                <span className="font-medium">{t.teamsFor.sectionTitle}</span>
                <span className="text-muted">: {t.states.loadFailed}</span>
              </p>
              <Button size="sm" onClick={() => fnTasks.refetch()}>
                {t.common.retry}
              </Button>
            </div>
          ) : null}
          {fnVisible.length ? (
            <FunctionTaskGroup
              cards={fnVisible}
              labels={labels}
              areas={areas}
              functions={functionById}
              now={now}
              showWorkspace={showWorkspace}
            />
          ) : null}
          {!hasCards ? (
            <EmptyState icon={<ListTodo size={32} />} title={t.myTasks.emptyTitle}>
              {t.myTasks.emptyBody}
            </EmptyState>
          ) : visible.length === 0 ? (
            // The section above already shows what the filters keep (also when
            // only cards for my functions exist). Nothing left: offer to clear.
            fnVisible.length ? null : (
              <EmptyState
                icon={<ListTodo size={32} />}
                title={t.myTasks.filteredTitle}
                action={<Button onClick={() => setFilter(null, 'all', null)}>{t.myTasks.clearFilters}</Button>}
              >
                {areaList.length ? t.teamsTasks.filteredBody : t.myTasks.filteredBody}
              </EmptyState>
            )
          ) : (
            <>
              {openVisible === 0 ? (
                <div className="flex items-center gap-3 rounded-xl border border-dashed border-line-strong px-4 py-3">
                  <CircleCheck size={20} className="shrink-0 text-success" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{t.myTasks.allClearTitle}</p>
                    <p className="text-sm text-muted">{t.myTasks.allClearBody}</p>
                  </div>
                </div>
              ) : null}
              {GROUP_ORDER.map((id) =>
                groups[id].length ? (
                  <TaskGroup key={id} id={id} cards={groups[id]} labels={labels} areas={areas} now={now} showWorkspace={showWorkspace} />
                ) : null,
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** Updates of the cards in scope, one entry each, grouped by workspace. */
function collectReleases(cards: MyTask[]): ReleaseOption[] {
  const byId = new Map<string, ReleaseOption>()
  for (const c of cards) {
    if (c.release && !byId.has(c.release.id)) {
      byId.set(c.release.id, { ...c.release, workspace: c.board.workspace?.name ?? '' })
    }
  }
  return [...byId.values()].sort(
    (a, b) =>
      a.workspace.localeCompare(b.workspace) ||
      (a.version ?? a.name).localeCompare(b.version ?? b.name, undefined, { numeric: true }),
  )
}

function FilterButton({ active, children, ...rest }: { active: boolean; children: ReactNode }) {
  // Radix passes its trigger props (ref, handlers, data-state) through ...rest.
  return (
    <button
      type="button"
      {...rest}
      className={`inline-flex h-8 max-w-64 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-[background-color,color,transform] duration-(--dur-fast) ease-(--ease-out) select-none active:scale-[0.97] ${
        active ? 'bg-accent-soft text-accent-text' : 'bg-hover text-fg hover:bg-press'
      }`}
    >
      <span className="flex min-w-0 items-center gap-1.5 truncate">{children}</span>
      <ChevronDown size={16} className="shrink-0 opacity-70" />
    </button>
  )
}

function Tick({ on }: { on: boolean }) {
  return on ? <Check size={16} /> : <span className="block w-4" />
}

function ReleaseOptionLabel({ r }: { r: Pick<ReleaseOption, 'name' | 'version' | 'color'> }) {
  return (
    <>
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: labelCss(r.color) }} />
      <span className="truncate">
        {r.version ? <span className="font-mono">{r.version}</span> : null} {r.name}
      </span>
    </>
  )
}

function AreaOptionLabel({ area }: { area: Pick<Area, 'name' | 'color'> }) {
  return (
    <>
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: labelCss(area.color) }} />
      <span className="truncate">{area.name}</span>
    </>
  )
}

const groupTone: Record<GroupId, string> = {
  overdue: 'text-danger',
  today: 'text-fg',
  week: 'text-fg',
  later: 'text-fg',
  none: 'text-fg',
  done: 'text-muted',
}

function TaskGroup({
  id,
  cards,
  labels,
  areas,
  now,
  showWorkspace,
}: {
  id: GroupId
  cards: MyTask[]
  labels: Map<string, Label>
  areas: Map<string, Area>
  now: number
  showWorkspace: boolean
}) {
  const t = useT().myTasks
  const ref = useRef<HTMLUListElement>(null)
  // Rows slide between groups (marked done, date changed) with the shared FLIP.
  useFlip(ref, 'data-task-id', cards.map((c) => c.id).join(','))
  return (
    <section aria-labelledby={`tasks-${id}`}>
      <h2 id={`tasks-${id}`} className="mb-2 flex items-center gap-2 px-1 text-sm font-medium">
        <span className={groupTone[id]}>{t.groups[id]}</span>
        <span className="font-mono text-xs text-faint tabular-nums">{cards.length}</span>
      </h2>
      <ul ref={ref} className="space-y-1.5">
        {cards.map((card) => (
          <TaskRow key={card.id} card={card} labels={labels} areas={areas} now={now} showWorkspace={showWorkspace} />
        ))}
      </ul>
    </section>
  )
}

/**
 * "Para a sua função": open cards meant for one of my functions that nobody
 * took yet. Same header and rows as the groups, plus "Pegar tarefa"; a taken
 * card leaves here and lands in its due group after the refetch.
 */
function FunctionTaskGroup({
  cards,
  labels,
  areas,
  functions,
  now,
  showWorkspace,
}: {
  cards: MyTask[]
  labels: Map<string, Label>
  areas: Map<string, Area>
  functions: Map<string, TeamFunctionWithArea>
  now: number
  showWorkspace: boolean
}) {
  const t = useT().teamsFor
  const ref = useRef<HTMLUListElement>(null)
  useFlip(ref, 'data-task-id', cards.map((c) => c.id).join(','))
  return (
    <section aria-labelledby="tasks-function" aria-describedby="tasks-function-hint">
      <h2 id="tasks-function" className="mb-2 flex items-center gap-2 px-1 text-sm font-medium">
        <span className="shrink-0 text-fg">{t.sectionTitle}</span>
        <span className="font-mono text-xs text-faint tabular-nums">{cards.length}</span>
        <span id="tasks-function-hint" className="ml-1 hidden min-w-0 truncate text-xs font-normal text-faint sm:block">
          {t.sectionHint}
        </span>
      </h2>
      <ul ref={ref} className="space-y-1.5">
        {cards.map((card) => (
          <TaskRow
            key={card.id}
            card={card}
            labels={labels}
            areas={areas}
            now={now}
            showWorkspace={showWorkspace}
            forFunction
            fn={card.function_id ? functions.get(card.function_id) : undefined}
          />
        ))}
      </ul>
    </section>
  )
}

// Same quiet due chips as CardTile.
const dueTone: Record<DueState, { chip: string; icon: string }> = {
  overdue: { chip: 'bg-danger-soft px-1.5 text-fg', icon: 'text-danger' },
  soon: { chip: 'bg-warning-soft px-1.5 text-fg', icon: 'text-warning' },
  done: { chip: 'bg-success-soft px-1.5 text-fg', icon: 'text-success' },
  later: { chip: '', icon: '' },
}

function TaskRow({
  card,
  labels,
  areas,
  now,
  showWorkspace,
  forFunction = false,
  fn,
}: {
  card: MyTask
  labels: Map<string, Label>
  areas: Map<string, Area>
  now: number
  showWorkspace: boolean
  /** Row of "Para a sua função": no done toggle, "Pegar tarefa" instead. */
  forFunction?: boolean
  /** The function the card is for (shown as its chip). */
  fn?: TeamFunctionWithArea
}) {
  const t = useT()
  // Same rule as the card tile: the function chip already says the area.
  const area = card.area_id && card.area_id !== fn?.area_id ? areas.get(card.area_id) : undefined
  // Viewers of the card's workspace see the row read-only (no toggle, no Concluir).
  const canEdit = useCanEdit(card.board.workspace_id)
  const done = isCardDone(card, card.list)
  const due = doneDueState(card, card.list.is_done, now)
  const cardLabels = card.label_ids.map((id) => labels.get(id)).filter((l): l is Label => !!l)
  const checklistComplete = card.checklist_total > 0 && card.checklist_done === card.checklist_total
  const release = card.release
  const when = done ? (
    card.done_at ? (
      <span className="text-faint">{t.myTasks.doneAgo(formatRelative(card.done_at))}</span>
    ) : null
  ) : due && card.due_at ? (
    <span
      className={`inline-flex h-6 items-center gap-1 rounded-md font-mono tabular-nums ${dueTone[due].chip}`}
      title={due === 'overdue' ? t.cardTile.overdue : due === 'soon' ? t.cardTile.soon : t.cardTile.due}
    >
      <Clock size={14} className={dueTone[due].icon} />
      {/* Due today (or overdue since this morning): the hour is what matters. */}
      {isSameDay(new Date(card.due_at), new Date(now)) ? formatTime(card.due_at) : formatShortDate(card.due_at)}
    </span>
  ) : null

  return (
    <ContextMenu menu={<TaskRowItems card={card} canEdit={canEdit} forFunction={forFunction} />}>
      <li
        data-task-id={card.id}
        className="group relative flex items-start gap-3 rounded-lg bg-tile px-3 py-2.5 shadow-tile transition-[background-color] duration-(--dur-fast) hover:bg-tile-hover"
      >
        {/* Nobody's card yet: nothing to mark done, keep the column aligned. */}
        {forFunction ? <span className="h-5 w-5 shrink-0" aria-hidden /> : <DoneToggle card={card} canEdit={canEdit} />}
        <div className="min-w-0 flex-1">
          {/* The link covers the whole row; the toggle sits above it. */}
          <Link
            to={`/b/${card.board_id}/c/${card.id}`}
            className={`block text-sm leading-snug break-words outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-accent ${done ? 'text-muted' : ''}`}
          >
            {card.title}
          </Link>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-muted">
            <span className="flex min-w-0 basis-full items-center gap-1 sm:basis-auto">
              {showWorkspace && card.board.workspace ? (
                <>
                  <span className="truncate">{card.board.workspace.name}</span>
                  <ChevronRight size={12} className="shrink-0 text-faint" />
                </>
              ) : null}
              <span className="truncate">{card.board.name}</span>
              <ChevronRight size={12} className="shrink-0 text-faint" />
              <span className="truncate">{card.list.name}</span>
            </span>
            {when ? <span className="sm:hidden">{when}</span> : null}
            {fn ? <FunctionChip fn={fn} /> : null}
            {area ? <AreaChip area={area} /> : null}
            {release ? (
              // Same chip as on the board and in the card modal; the tooltip adds the status.
              <ReleaseChip
                release={release}
                title={`${t.releaseCard.chipTitle(release.version ? `${release.name} ${release.version}` : release.name)} (${t.releases.status[release.status]})`}
              />
            ) : null}
            {cardLabels.length ? (
              <span className="flex flex-wrap items-center gap-1">
                {cardLabels.map((l) =>
                  l.name ? (
                    <span
                      key={l.id}
                      className="inline-flex h-5 items-center rounded-sm px-1.5 font-medium"
                      style={{ background: labelCss(l.color), color: labelInkFor(l.color) }}
                    >
                      {l.name}
                    </span>
                  ) : (
                    <span
                      key={l.id}
                      className="h-2 w-6 rounded-sm"
                      style={{ background: labelCss(l.color) }}
                      title={colorName(l.color, t.labelColors)}
                    />
                  ),
                )}
              </span>
            ) : null}
            {card.checklist_total ? (
              <span
                className={`inline-flex h-5 items-center gap-1 rounded-md font-mono tabular-nums ${checklistComplete ? 'bg-success-soft px-1.5 text-fg' : ''}`}
                title={t.cardTile.checklist}
              >
                <CheckSquare size={14} className={checklistComplete ? 'text-success' : ''} />
                {card.checklist_done}/{card.checklist_total}
              </span>
            ) : null}
          </div>
        </div>
        {/* Phones show it in the meta line instead, so the title keeps the width. */}
        {forFunction ? (
          <div className="flex shrink-0 items-center gap-3 self-center text-xs text-muted">
            {when ? <span className="hidden sm:flex">{when}</span> : null}
            {canEdit ? <TakeCardButton card={card} /> : null}
          </div>
        ) : (
          <div className="hidden shrink-0 items-center pt-px text-xs text-muted sm:flex">{when}</div>
        )}
      </li>
    </ContextMenu>
  )
}

/**
 * Right-click menu of a task row. Editors also get "Concluir" (pending cards,
 * moves it to the done list) and mark done (follows the row checkbox rule).
 */
function TaskRowItems({ card, canEdit, forFunction }: { card: MyTask; canEdit: boolean; forFunction: boolean }) {
  const t = useT()
  const navigate = useNavigate()
  const setDone = useSetMyTaskDueDone()
  const { take } = useTakeTask()
  // "Para a sua função" rows: take it first; done and Concluir belong to whoever takes it.
  const canComplete = canEdit && !forFunction && !isCardDone(card, card.list)
  // Same rule as DoneToggle: only cards with a due date that are not done by their list.
  const canToggle = canEdit && !forFunction && !card.list.is_done && !!card.due_at
  return (
    <>
      <MenuItem icon={<Maximize2 size={16} />} onSelect={() => navigate(`/b/${card.board_id}/c/${card.id}`)}>
        {t.ctxCards.open}
      </MenuItem>
      <MenuItem icon={<Kanban size={16} />} onSelect={() => navigate(`/b/${card.board_id}`)}>
        {t.ctxNav.openBoard}
      </MenuItem>
      {forFunction && canEdit ? (
        <>
          <MenuSeparator />
          <MenuItem icon={<UserPlus size={16} />} onSelect={() => take(card)}>
            {t.teamsFor.take}
          </MenuItem>
        </>
      ) : null}
      {canComplete || canToggle ? <MenuSeparator /> : null}
      {canComplete ? (
        <MenuItem
          icon={<CircleCheck size={16} />}
          onSelect={() => void requestCompleteCard({ id: card.id, board_id: card.board_id, list_id: card.list_id, title: card.title })}
        >
          {t.complete.action}
        </MenuItem>
      ) : null}
      {canToggle ? (
        <>
          <MenuItem
            icon={card.due_done ? <Circle size={16} /> : <CircleCheck size={16} />}
            onSelect={() => setDone.mutate({ card, done: !card.due_done })}
          >
            {card.due_done ? t.myTasks.markUndone : t.myTasks.markDone}
          </MenuItem>
        </>
      ) : null}
    </>
  )
}

/**
 * Marks the due date done right in the row. The box pops first, then the
 * change lands and the row slides to its new group (FLIP), so the eye can
 * follow it. Cards done by their list show a fixed check instead.
 */
function DoneToggle({ card, canEdit }: { card: MyTask; canEdit: boolean }) {
  const t = useT().myTasks
  const setDone = useSetMyTaskDueDone()
  const [pending, setPending] = useState<boolean | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // A change still waiting for its pop when the row unmounts (filter switch,
  // live refetch) is sent right away instead of being lost.
  const queued = useRef<(() => void) | null>(null)
  useEffect(
    () => () => {
      clearTimeout(timer.current)
      queued.current?.()
    },
    [],
  )

  if (card.list.is_done) {
    return (
      <span className="relative z-10 flex h-5 w-5 shrink-0 items-center justify-center text-success" title={t.doneInList(card.list.name)}>
        <CircleCheck size={18} />
        <span className="sr-only">{t.doneInList(card.list.name)}</span>
      </span>
    )
  }
  // No due date: nothing to mark, keep the column aligned.
  if (!card.due_at) return <span className="h-5 w-5 shrink-0" aria-hidden />
  // Viewers: the state only (the group already says done or not), nothing to press.
  if (!canEdit) {
    return (
      <span className="flex h-5 w-5 shrink-0 items-center justify-center" aria-hidden>
        {card.due_done ? (
          <span className="flex h-4.5 w-4.5 items-center justify-center rounded-full border border-success bg-success text-white">
            <Check size={12} strokeWidth={3} />
          </span>
        ) : null}
      </span>
    )
  }

  const checked = pending ?? card.due_done
  const toggle = () => {
    if (pending !== null) return
    const next = !checked
    setPending(next)
    const run = () => {
      queued.current = null
      setDone.mutate({ card, done: next }, { onSettled: () => setPending(null) })
    }
    // Let the pop play before the row moves away; no wait without motion.
    if (next && !reducedMotion()) {
      queued.current = run
      timer.current = setTimeout(run, 260)
    } else run()
  }

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={t.dueDoneLabel(card.title)}
      title={checked ? t.markUndone : t.markDone}
      onClick={toggle}
      className="relative z-10 -m-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <span
        key={checked ? 'on' : 'off'}
        aria-hidden
        className={`flex h-4.5 w-4.5 items-center justify-center rounded-full border transition-[background-color,border-color] duration-(--dur-fast) ${
          checked
            ? `${pending ? 'anim-check ' : ''}border-success bg-success text-white`
            : 'border-line-strong bg-surface hover:border-success'
        }`}
      >
        {checked ? <Check size={12} strokeWidth={3} /> : null}
      </span>
    </button>
  )
}
