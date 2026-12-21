import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { LayoutGrid, Plus, Star, Users } from 'lucide-react'
import { useBoards, useCreateWorkspace, useMyWorkspaces, useStars, type MyWorkspace } from '../api/workspaces'
import { useT } from '../i18n'
import { BoardTile } from '../components/boards/BoardTile'
import { WorkspaceIcon } from '../components/workspaces/WorkspaceIcon'
import { Button } from '../components/ui/Button'
import { Modal } from '../components/ui/Modal'
import { EmptyState, ErrorState, Skeleton } from '../components/ui/States'
import { inputClass, labelClass } from '../components/ui/fields'
import { byPosition } from '../lib/position'
import { sb, unwrap } from '../lib/supabase'
import type { Board } from '../lib/types'
import { useLiveTopic } from '../hooks/useLiveTopic'
import { useAuth } from '../hooks/auth-context'
import { useCanEdit } from '../hooks/useCanEdit'
import { qk } from '../lib/keys'

export function HomePage() {
  const t = useT().home
  const workspaces = useMyWorkspaces()
  const stars = useStars()
  // Only site admins create workspaces (enforced by create_workspace()).
  const canCreate = !!useAuth().profile?.is_admin
  const [creating, setCreating] = useState(false)
  const starIds = [...(stars.data ?? [])].sort()

  const starred = useQuery({
    queryKey: ['starred-boards', starIds],
    enabled: starIds.length > 0,
    queryFn: async () =>
      (unwrap(await sb().from('boards').select('*').in('id', starIds).is('archived_at', null)) as Board[]).sort(byPosition),
  })

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      {starred.data?.length ? (
        <section className="mb-10">
          <h2 className="mb-3 flex items-center gap-2 text-base font-medium">
            <Star size={17} className="text-muted" /> {t.favorites}
          </h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {starred.data.map((b) => (
              <BoardTile key={b.id} board={b} starred />
            ))}
          </div>
        </section>
      ) : null}

      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-lg font-medium">{t.yourWorkspaces}</h1>
        {canCreate ? (
          <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
            <Plus size={16} /> {t.newWorkspace}
          </Button>
        ) : null}
      </div>

      {workspaces.isPending ? (
        <div className="space-y-6">
          <Skeleton className="h-6 w-40" />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-35" />
            ))}
          </div>
        </div>
      ) : workspaces.isError ? (
        <ErrorState error={workspaces.error} onRetry={() => workspaces.refetch()} />
      ) : workspaces.data.length === 0 ? (
        <EmptyState
          icon={<LayoutGrid size={32} />}
          title={t.emptyTitle}
          action={
            canCreate ? (
              <Button variant="primary" onClick={() => setCreating(true)}>
                {t.createWorkspace}
              </Button>
            ) : undefined
          }
        >
          {canCreate
            ? t.emptyAdmin
            : t.emptyMember}
        </EmptyState>
      ) : (
        <div className="space-y-10">
          {workspaces.data.map((ws) => (
            <WorkspaceSection key={ws.id} ws={ws} stars={stars.data} />
          ))}
        </div>
      )}
      {canCreate ? <CreateWorkspaceDialog open={creating} onOpenChange={setCreating} /> : null}
    </div>
  )
}

function WorkspaceSection({ ws, stars }: { ws: MyWorkspace; stars: Set<string> | undefined }) {
  const t = useT().home
  const boards = useBoards(ws.id)
  // Viewers get no "Novo quadro" tile.
  const canEdit = useCanEdit(ws.id)
  useLiveTopic(`workspace:${ws.id}`, [qk.workspaces, qk.workspace(ws.id), ['starred-boards']])
  const open = (boards.data ?? []).filter((b) => !b.archived_at)
  return (
    <section>
      <div className="mb-3 flex items-center gap-2">
        <WorkspaceIcon ws={ws} size={28} />
        <Link to={`/w/${ws.id}`} className="min-w-0 truncate text-base font-medium hover:underline">
          {ws.name}
        </Link>
        <Link to={`/w/${ws.id}/members`} className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-sm text-muted hover:bg-hover hover:text-fg">
          <Users size={16} /> {t.members}
        </Link>
      </div>
      {boards.isPending ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          <Skeleton className="h-35" />
          <Skeleton className="h-35" />
        </div>
      ) : boards.isError ? (
        <ErrorState error={boards.error} onRetry={() => boards.refetch()} />
      ) : !canEdit && open.length === 0 ? (
        <p className="text-sm text-faint">{t.noBoards}</p>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {open.map((b) => (
            <BoardTile key={b.id} board={b} starred={stars?.has(b.id) ?? false} />
          ))}
          {canEdit ? (
            <Link
              to={`/w/${ws.id}?novo=1`}
              className="flex min-h-35 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong text-sm text-muted transition-[background-color,color,border-color] duration-(--dur-fast) hover:border-accent hover:bg-accent-soft hover:text-accent-text"
            >
              <Plus size={16} /> {t.newBoard}
            </Link>
          ) : null}
        </div>
      )}
    </section>
  )
}

function CreateWorkspaceDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useT()
  const [name, setName] = useState('')
  const create = useCreateWorkspace()
  const navigate = useNavigate()
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t.home.newWorkspace} description={t.home.dialogDescription}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) return
          create.mutate(name.trim(), {
            onSuccess: (ws) => {
              onOpenChange(false)
              setName('')
              navigate(`/w/${ws.id}`)
            },
          })
        }}
      >
        <label className={labelClass} htmlFor="ws-name">
          {t.home.name}
        </label>
        <input id="ws-name" autoFocus className={inputClass} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t.common.cancel}
          </Button>
          <Button type="submit" variant="primary" disabled={!name.trim() || create.isPending}>
            {t.home.create}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
