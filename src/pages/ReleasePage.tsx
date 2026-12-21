import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ChevronRight, Package } from 'lucide-react'
import { useDeleteRelease, useRelease, useReleaseCards, useReleasePageLive } from '../api/releases'
import { useMembers, useMyWorkspaces, useWorkspace } from '../api/workspaces'
import { NoDoneListWarning } from '../components/releases/NoDoneListWarning'
import { ReleaseDialog } from '../components/releases/ReleaseDialog'
import { ReleaseGroups, type GroupMode } from '../components/releases/ReleaseGroups'
import { ReleaseHero } from '../components/releases/ReleaseHero'
import { ReleaseSidebar, type PersonStat } from '../components/releases/ReleaseSidebar'
import { Button } from '../components/ui/Button'
import { Confirm } from '../components/ui/Confirm'
import { EmptyState, ErrorState, Skeleton } from '../components/ui/States'
import { WorkspaceIcon } from '../components/workspaces/WorkspaceIcon'
import { useAuth } from '../hooks/auth-context'
import { useNow } from '../hooks/useNow'
import { useT } from '../i18n'
import { doneCount, doneDueState, isCardDone } from '../lib/done'
import { qk } from '../lib/keys'
import { canManageWorkspace } from '../lib/roles'
import type { Label, PersonRef } from '../lib/types'

const LABELS_EXPANDED_KEY = 'labels-expanded'
const MODES: GroupMode[] = ['board', 'person', 'status']

/** #/w/:wsId/updates/:releaseId: everything in one game update, from every board of the workspace. */
export function ReleasePage() {
  const t = useT()
  const s = t.releasePages
  const { wsId = '', releaseId = '' } = useParams()
  const navigate = useNavigate()
  const { profile } = useAuth()
  const ws = useWorkspace(wsId)
  const mine = useMyWorkspaces()
  const release = useRelease(wsId, releaseId)
  const cards = useReleaseCards(releaseId)
  const members = useMembers(wsId)
  const remove = useDeleteRelease(wsId)
  const now = useNow()
  useReleasePageLive(wsId, releaseId)
  const qc = useQueryClient()
  // Card edits on a board (due done, moves, archive, members) do not invalidate update pages,
  // and a first join of release:<id> does not refetch: refresh on every visit.
  useEffect(() => {
    if (releaseId) qc.invalidateQueries({ queryKey: qk.release(releaseId) }, { cancelRefetch: false })
  }, [qc, releaseId])

  const [params, setParams] = useSearchParams()
  const mode: GroupMode = MODES.includes(params.get('g') as GroupMode) ? (params.get('g') as GroupMode) : 'board'
  const setMode = (m: GroupMode) => setParams(m === 'board' ? {} : { g: m }, { replace: true })
  const [labelsExpanded, setLabelsExpanded] = useState(() => localStorage.getItem(LABELS_EXPANDED_KEY) === '1')
  const toggleLabels = () =>
    setLabelsExpanded((v) => {
      localStorage.setItem(LABELS_EXPANDED_KEY, v ? '0' : '1')
      return !v
    })
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const myWs = mine.data?.find((w) => w.id === wsId)
  const canManage = canManageWorkspace(myWs, !!profile?.is_admin)

  if (ws.isPending || release === undefined) return <PageSkeleton />
  if (ws.isError) return <ErrorState error={ws.error} onRetry={() => ws.refetch()} />
  if (!ws.data || release === null) {
    return (
      <EmptyState
        icon={<Package size={32} />}
        title={s.notFound}
        action={
          <Link to={ws.data ? `/w/${wsId}/updates` : '/'}>
            <Button>{ws.data ? s.backToList : t.workspace.goHome}</Button>
          </Link>
        }
      >
        {s.notFoundText}
      </EmptyState>
    )
  }

  const list = cards.data?.cards ?? []
  const { done, total } = doneCount(list)
  const labels = new Map<string, Label>((cards.data?.labels ?? []).map((l) => [l.id, l]))
  const people = new Map<string, PersonRef>()
  for (const m of members.data ?? []) if (m.profiles) people.set(m.user_id, m.profiles)
  const memberOrder = (members.data ?? []).map((m) => m.user_id)

  // Side blocks. Overdue uses the done rule, so a card in a done list never counts.
  const overdue = list
    .filter((c) => doneDueState(c, c.list.is_done, now) === 'overdue')
    .sort((a, b) => (a.due_at! < b.due_at! ? -1 : 1))
  const unassigned = list.filter((c) => !c.member_ids.length && !isCardDone(c, c.list))
  const stats = new Map<string, PersonStat>()
  for (const c of list) {
    const isDone = isCardDone(c, c.list)
    for (const id of c.member_ids) {
      const st = stats.get(id) ?? { id, person: people.get(id), done: 0, total: 0 }
      st.total++
      if (isDone) st.done++
      stats.set(id, st)
    }
  }
  const perPerson = [...stats.values()].sort(
    (a, b) => b.total - a.total || (a.person?.display_name ?? '').localeCompare(b.person?.display_name ?? ''),
  )

  // Boards in the update; one with a card in a done list surely has a done list.
  const boards = new Map<string, { id: string; name: string; hasDoneCard: boolean }>()
  for (const c of list) {
    const b = boards.get(c.board.id) ?? { id: c.board.id, name: c.board.name, hasDoneCard: false }
    if (c.list.is_done) b.hasDoneCard = true
    boards.set(c.board.id, b)
  }

  const modeLabel: Record<GroupMode, string> = { board: s.byBoard, person: s.byPerson, status: s.byStatus }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <nav aria-label={s.breadcrumb} className="mb-4 flex min-w-0 items-center gap-1.5 text-sm text-muted">
        <Link to={`/w/${wsId}`} className="flex min-w-0 items-center gap-2 rounded-md hover:text-fg">
          <WorkspaceIcon ws={ws.data} size={20} />
          <span className="truncate">{ws.data.name}</span>
        </Link>
        <ChevronRight size={14} className="shrink-0 text-faint" />
        <Link to={`/w/${wsId}/updates`} className="shrink-0 rounded-md hover:text-fg">
          {t.releases.updates}
        </Link>
        <ChevronRight size={14} className="shrink-0 text-faint" />
        <span aria-current="page" className="truncate text-fg">
          {release.name}
        </span>
      </nav>

      <ReleaseHero
        release={release}
        done={done}
        total={total}
        now={now}
        canManage={canManage}
        onEdit={() => setEditOpen(true)}
        onDelete={() => setDeleteOpen(true)}
      />

      <div className="mt-6">
        {cards.isPending ? (
          <BodySkeleton />
        ) : cards.isError ? (
          <ErrorState error={cards.error} onRetry={() => cards.refetch()} />
        ) : list.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line-strong">
            <EmptyState icon={<Package size={32} />} title={s.emptyReleaseTitle}>
              {s.emptyReleaseText}
            </EmptyState>
          </div>
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <div className="min-w-0">
              <NoDoneListWarning boards={[...boards.values()]} />
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div role="group" aria-label={s.groupBy} className="inline-flex max-w-full overflow-x-auto rounded-lg border border-line bg-surface p-0.5 [scrollbar-width:none]">
                  {MODES.map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={mode === m}
                      onClick={() => setMode(m)}
                      className={`h-7 shrink-0 rounded-md px-2 text-[13px] whitespace-nowrap transition-[background-color,color] duration-(--dur-fast) sm:px-3 sm:text-sm ${mode === m ? 'bg-hover font-medium text-fg' : 'text-muted hover:text-fg'}`}
                    >
                      {modeLabel[m]}
                    </button>
                  ))}
                </div>
                <span className="font-mono text-xs text-faint tabular-nums">{s.cardCount(list.length)}</span>
              </div>
              {/* Keyed by mode: switching grouping replays the soft page entrance. */}
              <div key={mode} className="anim-page">
                <ReleaseGroups
                  mode={mode}
                  wsId={wsId}
                  cards={list}
                  labels={labels}
                  people={people}
                  memberOrder={memberOrder}
                  color={release.color}
                  labelsExpanded={labelsExpanded}
                  onToggleLabels={toggleLabels}
                />
              </div>
            </div>
            <aside className="lg:sticky lg:top-4">
              <ReleaseSidebar overdue={overdue} unassigned={unassigned} perPerson={perPerson} color={release.color} />
            </aside>
          </div>
        )}
      </div>

      {canManage ? <ReleaseDialog wsId={wsId} release={release} open={editOpen} onOpenChange={setEditOpen} /> : null}
      <Confirm
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={s.deleteTitle([release.name, release.version].filter(Boolean).join(' '))}
        description={s.deleteText}
        confirmLabel={s.deleteConfirm}
        onConfirm={() => remove.mutate(release.id, { onSuccess: () => navigate(`/w/${wsId}/updates`, { replace: true }) })}
      />
    </div>
  )
}

function PageSkeleton() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <Skeleton className="mb-4 h-5 w-64" />
      <Skeleton className="h-52 rounded-2xl" />
      <div className="mt-6">
        <BodySkeleton />
      </div>
    </div>
  )
}

function BodySkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-56 rounded-xl" />
      </div>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-28 rounded-xl" />
        <Skeleton className="h-28 rounded-xl" />
      </div>
    </div>
  )
}
