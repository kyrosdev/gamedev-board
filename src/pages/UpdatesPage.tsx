import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { monitorForElements } from '@atlaskit/pragmatic-drag-and-drop/adapter/element-adapter'
import { extractClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge/extract-closest-edge'
import { ChevronDown, Milestone, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { generateNKeysBetween } from 'fractional-indexing'
import { useDeleteRelease, useReleases, useReorderRelease } from '../api/releases'
import { useMyWorkspaces, useWorkspace } from '../api/workspaces'
import { ReleaseDialog } from '../components/releases/ReleaseDialog'
import { ReleaseRow } from '../components/releases/ReleaseRow'
import { asReleaseDrag, isShipped } from '../components/releases/releaseMeta'
import { Button } from '../components/ui/Button'
import { Confirm } from '../components/ui/Confirm'
import { EmptyState, ErrorState, Skeleton } from '../components/ui/States'
import { useAuth } from '../hooks/auth-context'
import { useLiveTopic, useLiveTopics } from '../hooks/useLiveTopic'
import { useNow } from '../hooks/useNow'
import { useT } from '../i18n'
import { qk } from '../lib/keys'
import { flashElement, useFlip } from '../lib/motion'
import { byPosition, keyAtIndex } from '../lib/position'
import { canManageWorkspace } from '../lib/roles'
import type { Release } from '../lib/types'
import { WorkspaceHeader } from './WorkspaceHeader'

/** #/w/:wsId/updates: the workspace's game updates, with create, edit, reorder and delete for admins. */
export function UpdatesPage() {
  const t = useT()
  const s = t.releasePages
  const { wsId = '' } = useParams()
  const { profile } = useAuth()
  const qc = useQueryClient()
  const ws = useWorkspace(wsId)
  const mine = useMyWorkspaces()
  const releases = useReleases(wsId)
  const reorder = useReorderRelease(wsId)
  const remove = useDeleteRelease(wsId)
  const now = useNow()
  const myWs = mine.data?.find((w) => w.id === wsId)
  const canManage = canManageWorkspace(myWs, !!profile?.is_admin)

  const [dialogOpen, setDialogOpen] = useState(false)
  // The update captured when Edit was clicked: if it disappears from the live list the dialog
  // closes instead of falling back to create mode.
  const [editing, setEditing] = useState<Release | null>(null)
  // Kept after closing so the dialog text does not blank out during its exit.
  const [deleting, setDeleting] = useState<Release | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [showShipped, setShowShipped] = useState(false)

  const all = releases.data ?? []
  const open = all.filter((r) => !isShipped(r.status))
  const shipped = all.filter((r) => isShipped(r.status))
  // Another admin deleted the update being edited: close the dialog (never fall back to create).
  const editGone = !!editing && !!releases.data && !all.some((r) => r.id === editing.id)
  useEffect(() => {
    if (dialogOpen && editGone) toast.error(s.notFound)
  }, [dialogOpen, editGone, s.notFound])

  // Live: workspace:<ws> covers the updates (qk.releases sits under ['ws', wsId]),
  // the workspace name and members; release:<id> keeps each row's progress fresh.
  // Board archives and renames also arrive here, so the rows' card counts refresh too.
  useLiveTopic(wsId ? `workspace:${wsId}` : null, [qk.workspaces, qk.workspace(wsId), qk.allReleasePages])
  useLiveTopics(
    all.map((r) => `release:${r.id}`),
    all.map((r) => qk.release(r.id)),
  )

  const listRef = useRef<HTMLDivElement>(null)
  const shippedRef = useRef<HTMLDivElement>(null)
  // Card edits on a board do not invalidate the update pages: refresh the rows' progress on
  // every visit (cancelRefetch false, so a first load in flight is not fetched twice).
  useEffect(() => {
    qc.invalidateQueries({ queryKey: qk.allReleasePages }, { cancelRefetch: false })
  }, [qc, wsId])

  useFlip(listRef, 'data-release-id', open.map((r) => r.id).join(','))
  useFlip(shippedRef, 'data-release-id', showShipped ? shipped.map((r) => r.id).join(',') : '')

  // Puts `id` at `index` of `rest` (sorted, without it). Two updates created at the same moment
  // can share a position key, and no key fits between equal keys: then the whole list gets
  // fresh keys so the saved order matches the drop.
  const placeAt = (rest: Release[], index: number, id: string) => {
    const tie = rest.some((r, i) => i > 0 && r.position === rest[i - 1].position)
    if (!tie) {
      reorderRef.current.mutate({ id, position: keyAtIndex(rest, index) })
      return
    }
    const ids = rest.map((r) => r.id)
    ids.splice(index, 0, id)
    const keys = generateNKeysBetween(null, null, ids.length)
    const current = new Map(all.map((r) => [r.id, r.position]))
    ids.forEach((rid, i) => {
      if (current.get(rid) !== keys[i]) reorderRef.current.mutate({ id: rid, position: keys[i] })
    })
  }
  const placeAtRef = useRef(placeAt)

  // Drop handling for row reorder (same pattern as the board's monitor).
  const reorderRef = useRef(reorder)
  useEffect(() => {
    reorderRef.current = reorder
    placeAtRef.current = placeAt
  })
  useEffect(() => {
    if (!wsId) return
    return monitorForElements({
      canMonitor: ({ source }) => !!asReleaseDrag(source.data),
      onDrop: ({ source, location }) => {
        const src = asReleaseDrag(source.data)
        const target = location.current.dropTargets[0]
        const tgt = target ? asReleaseDrag(target.data) : null
        if (!src || !tgt || src.releaseId === tgt.releaseId) return
        const sorted = (qc.getQueryData<Release[]>(qk.releases(wsId)) ?? []).slice().sort(byPosition)
        const rest = sorted.filter((r) => r.id !== src.releaseId)
        const idx = rest.findIndex((r) => r.id === tgt.releaseId)
        if (idx < 0) return
        placeAtRef.current(rest, extractClosestEdge(target.data) === 'bottom' ? idx + 1 : idx, src.releaseId)
        requestAnimationFrame(() =>
          requestAnimationFrame(() => flashElement(document.querySelector(`[data-release-id="${src.releaseId}"]`))),
        )
      },
    })
  }, [wsId, qc])

  // Keyboard reorder (actions menu): swap with the neighbor in the same group.
  const move = (r: Release, neighbor: Release, dir: -1 | 1) => {
    const rest = all.slice().sort(byPosition).filter((x) => x.id !== r.id)
    const idx = rest.findIndex((x) => x.id === neighbor.id)
    if (idx < 0) return
    placeAt(rest, dir < 0 ? idx : idx + 1, r.id)
    requestAnimationFrame(() => requestAnimationFrame(() => flashElement(document.querySelector(`[data-release-id="${r.id}"]`))))
  }

  const openCreate = () => {
    setEditing(null)
    setDialogOpen(true)
  }

  if (ws.isPending) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <Skeleton className="mb-8 h-10 w-64" />
        <RowsSkeleton />
      </div>
    )
  }
  if (ws.isError) return <ErrorState error={ws.error} onRetry={() => ws.refetch()} />
  if (!ws.data) {
    return (
      <EmptyState title={t.workspace.notFound} action={<Link to="/"><Button>{t.workspace.goHome}</Button></Link>}>
        {t.workspace.notFoundText}
      </EmptyState>
    )
  }

  const row = (r: Release, i: number, group: Release[]) => (
    <ReleaseRow
      key={r.id}
      release={r}
      wsId={wsId}
      now={now}
      canManage={canManage}
      onEdit={() => {
        setEditing(r)
        setDialogOpen(true)
      }}
      onDelete={() => {
        setDeleting(r)
        setDeleteOpen(true)
      }}
      onMoveUp={i > 0 ? () => move(r, group[i - 1], -1) : undefined}
      onMoveDown={i < group.length - 1 ? () => move(r, group[i + 1], 1) : undefined}
    />
  )

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <WorkspaceHeader ws={ws.data} mine={myWs} />

      <div className="mb-4 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold">
            {s.updatesTitle} {releases.data ? <span className="font-normal text-muted">({all.length})</span> : null}
          </h2>
          <p className="mt-0.5 text-sm text-muted">{s.listSubtitle}</p>
        </div>
        {canManage && all.length ? (
          <Button variant="primary" size="sm" onClick={openCreate}>
            <Plus size={16} /> {s.newUpdate}
          </Button>
        ) : null}
      </div>

      {releases.isPending ? (
        <RowsSkeleton />
      ) : releases.isError ? (
        <ErrorState error={releases.error} onRetry={() => releases.refetch()} />
      ) : all.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong">
          <EmptyState
            icon={<Milestone size={32} />}
            title={s.emptyTitle}
            action={
              canManage ? (
                <Button variant="primary" onClick={openCreate}>
                  <Plus size={16} /> {s.newUpdate}
                </Button>
              ) : undefined
            }
          >
            {canManage ? s.emptyText : s.emptyMember}
          </EmptyState>
        </div>
      ) : (
        <>
          {open.length ? (
            <div ref={listRef} className="flex flex-col gap-2.5">
              {open.map(row)}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-line-strong px-4 py-6 text-center text-sm text-muted">{s.noOpen}</p>
          )}

          {shipped.length ? (
            <section className="mt-10">
              <button
                type="button"
                onClick={() => setShowShipped((v) => !v)}
                aria-expanded={showShipped}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-fg"
              >
                <ChevronDown size={16} className={`transition-transform duration-(--dur-base) ease-(--ease-out) ${showShipped ? '' : '-rotate-90'}`} />
                {s.shipped(shipped.length)}
              </button>
              {showShipped ? (
                <div ref={shippedRef} className="mt-3 flex flex-col gap-2.5">
                  {shipped.map(row)}
                </div>
              ) : null}
            </section>
          ) : null}
        </>
      )}

      {canManage ? <ReleaseDialog wsId={wsId} release={editing} open={dialogOpen && !editGone} onOpenChange={setDialogOpen} /> : null}
      <Confirm
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={s.deleteTitle(deleting ? [deleting.name, deleting.version].filter(Boolean).join(' ') : '')}
        description={s.deleteText}
        confirmLabel={s.deleteConfirm}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.id)
        }}
      />
    </div>
  )
}

function RowsSkeleton() {
  return (
    <div className="flex flex-col gap-2.5">
      <Skeleton className="h-18.5 rounded-xl" />
      <Skeleton className="h-18.5 rounded-xl" />
      <Skeleton className="h-18.5 rounded-xl" />
    </div>
  )
}
