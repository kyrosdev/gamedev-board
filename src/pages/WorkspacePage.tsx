import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { ChevronDown, Kanban, RotateCcw } from 'lucide-react'
import { useReleases } from '../api/releases'
import { useBoards, useMyWorkspaces, useStars, useUpdateBoard, useWorkspace } from '../api/workspaces'
import { useT } from '../i18n'
import { FocusSelector } from '../board/BoardHeader'
import { BoardContextMenu } from '../components/boards/BoardContextMenu'
import { BoardTile, CreateBoardTile } from '../components/boards/BoardTile'
import { CreateBoardDialog } from '../components/boards/CreateBoardDialog'
import { Button } from '../components/ui/Button'
import { EmptyState, ErrorState, Skeleton } from '../components/ui/States'
import { backgroundStyle } from '../lib/backgrounds'
import { WorkspaceHeader } from './WorkspaceHeader'
import { useCanEdit } from '../hooks/useCanEdit'
import { useHotkeys } from '../hooks/useHotkeys'
import { useLiveTopic } from '../hooks/useLiveTopic'
import { resolveReleaseFocus, useReleaseFocus } from '../lib/focus'
import { qk } from '../lib/keys'

export function WorkspacePage() {
  const strings = useT()
  const t = strings.workspace
  const { wsId = '' } = useParams()
  const ws = useWorkspace(wsId)
  const mine = useMyWorkspaces()
  const boards = useBoards(wsId)
  const stars = useStars()
  const update = useUpdateBoard()
  const [params, setParams] = useSearchParams()
  // Viewers cannot create boards: no tile, no button, and ?novo=1 opens nothing.
  const canEdit = useCanEdit(wsId)
  const creating = canEdit && params.get('novo') === '1'
  const setCreating = (o: boolean) => setParams(o ? { novo: '1' } : {}, { replace: true })
  const [showArchived, setShowArchived] = useState(false)
  useLiveTopic(wsId ? `workspace:${wsId}` : null, [qk.workspaces, qk.workspace(wsId)])
  // Update focus of the workspace: what every board here shows.
  const releases = useReleases(wsId)
  const saved = useReleaseFocus(wsId)
  const focus = resolveReleaseFocus(saved.focus, releases.data)
  const [focusOpen, setFocusOpen] = useState(false)
  // Teams that do not use updates see no selector; a leftover focus still shows (to clear it).
  const showFocus = !!releases.data?.length || focus !== 'all'
  useHotkeys({ u: () => setFocusOpen(true) }, !!ws.data && !creating && showFocus)

  if (ws.isPending) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <Skeleton className="mb-8 h-10 w-64" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Skeleton className="h-35" />
          <Skeleton className="h-35" />
        </div>
      </div>
    )
  }
  if (ws.isError) return <ErrorState error={ws.error} onRetry={() => ws.refetch()} />
  if (!ws.data) {
    return (
      <EmptyState title={t.notFound} action={<Link to="/"><Button>{t.goHome}</Button></Link>}>
        {t.notFoundText}
      </EmptyState>
    )
  }

  const all = boards.data ?? []
  const starredSet = stars.data ?? new Set<string>()
  const open = all.filter((b) => !b.archived_at)
  // Starred boards first, the rest keep their order.
  const ordered = [...open.filter((b) => starredSet.has(b.id)), ...open.filter((b) => !starredSet.has(b.id))]
  const archived = all.filter((b) => b.archived_at)

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <WorkspaceHeader ws={ws.data} mine={mine.data?.find((w) => w.id === wsId)} boardCount={boards.data ? open.length : undefined} />
      {showFocus ? (
        <div className="-mt-4 mb-6 flex flex-wrap items-center gap-x-3 gap-y-1">
          <FocusSelector
            wsId={wsId}
            releases={releases.data ?? []}
            focus={focus}
            dim={saved.dim}
            onFocusChange={saved.setFocus}
            onDimChange={saved.setDim}
            open={focusOpen}
            onOpenChange={setFocusOpen}
            tone="surface"
          />
          {focus !== 'all' ? (
            <p className="text-sm text-muted">{saved.dim ? strings.releaseFocus.hintDim : strings.releaseFocus.hintActive}</p>
          ) : null}
        </div>
      ) : null}
      {boards.isPending ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Skeleton className="h-35" />
          <Skeleton className="h-35" />
        </div>
      ) : boards.isError ? (
        <ErrorState error={boards.error} onRetry={() => boards.refetch()} />
      ) : open.length === 0 ? (
        <EmptyState
          icon={<Kanban size={32} />}
          title={t.emptyTitle}
          action={
            canEdit ? (
              <Button variant="primary" onClick={() => setCreating(true)}>
                {t.createBoard}
              </Button>
            ) : undefined
          }
        >
          {t.emptyText}
        </EmptyState>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {ordered.map((b) => (
            <BoardTile key={b.id} board={b} starred={starredSet.has(b.id)} />
          ))}
          {canEdit ? <CreateBoardTile label={t.newBoard} onClick={() => setCreating(true)} /> : null}
        </div>
      )}

      {archived.length ? (
        <section className="mt-10">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            aria-expanded={showArchived}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-fg"
          >
            <ChevronDown size={16} className={`transition-transform duration-150 ${showArchived ? '' : '-rotate-90'}`} />
            {t.archivedBoards(archived.length)}
          </button>
          {showArchived ? (
            <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
              {archived.map((b) => (
                <BoardContextMenu key={b.id} board={b} starred={starredSet.has(b.id)}>
                  <li className="flex items-center gap-3 px-3 py-2.5">
                    <span className="h-6 w-8 shrink-0 rounded-md" style={backgroundStyle(b.background).style} />
                    <Link to={`/b/${b.id}`} className="min-w-0 flex-1 truncate text-sm hover:underline">
                      {b.name}
                    </Link>
                    {canEdit ? (
                      <Button size="sm" onClick={() => update.mutate({ board: b, patch: { archived_at: null } })}>
                        <RotateCcw size={14} /> {t.restore}
                      </Button>
                    ) : null}
                  </li>
                </BoardContextMenu>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {canEdit ? <CreateBoardDialog wsId={wsId} open={creating} onOpenChange={setCreating} /> : null}
    </div>
  )
}
