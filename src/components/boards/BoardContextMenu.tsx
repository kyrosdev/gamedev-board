import { useState, type ReactNode } from 'react'
import { useHref, useNavigate } from 'react-router'
import { Archive, ArchiveRestore, Kanban, Palette, Pencil, SquareArrowOutUpRight, Star, StarOff, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useDeleteBoard, useMyWorkspaces, useToggleStar, useUpdateBoard } from '../../api/workspaces'
import { BackgroundPicker } from '../../board/BackgroundPicker'
import { useAuth } from '../../hooks/auth-context'
import { useCanEdit } from '../../hooks/useCanEdit'
import { useT } from '../../i18n'
import { canManageWorkspace } from '../../lib/roles'
import type { Board } from '../../lib/types'
import { Confirm } from '../ui/Confirm'
import { ContextMenu, MenuItem, MenuSeparator } from '../ui/Menu'
import { RenameBoardDialog } from './RenameBoardDialog'

type Dialog = 'rename' | 'background' | 'delete'

/**
 * Right-click menu for a board outside the board page (tiles, archived rows).
 * Same actions and rules as the board header menu: editors (not viewers) may
 * rename, restyle and archive it; delete needs a workspace owner/admin or a
 * site admin (RLS). Viewers only open and star. `children` must be one element
 * that takes a ref.
 */
export function BoardContextMenu({ board, starred, children }: { board: Board; starred: boolean; children: ReactNode }) {
  const t = useT()
  const tc = t.ctxBoards
  const navigate = useNavigate()
  const href = useHref(`/b/${board.id}`)
  const { profile } = useAuth()
  const mine = useMyWorkspaces().data?.find((w) => w.id === board.workspace_id)
  const canEdit = useCanEdit(board.workspace_id)
  // Same rule as the board header and boards_delete: workspace owners/admins or a site admin.
  const canDelete = canManageWorkspace(mine, !!profile?.is_admin)
  const toggleStar = useToggleStar()
  const update = useUpdateBoard()
  const del = useDeleteBoard()
  const [open, setOpen] = useState<Dialog | null>(null)
  // Dialogs mount on first use only (a page can hold many tiles) and then stay,
  // so a background upload keeps its picker while it runs.
  const [used, setUsed] = useState<Set<Dialog>>(() => new Set())

  // Open dialogs after the menu has closed and handed focus back (as BoardHeader does).
  const show = (d: Dialog) => () =>
    requestAnimationFrame(() => {
      setUsed((u) => (u.has(d) ? u : new Set(u).add(d)))
      setOpen(d)
    })
  const setDialog = (d: Dialog) => (o: boolean) => setOpen(o ? d : null)

  const remove = () =>
    del
      .mutateAsync(board)
      .then(() => toast.success(t.boardHeader.deleted))
      // Failures already show a toast (mutation cache).
      .catch(() => undefined)

  const menu = (
    <>
      <MenuItem icon={<Kanban size={16} />} onSelect={() => navigate(`/b/${board.id}`)}>
        {tc.open}
      </MenuItem>
      <MenuItem icon={<SquareArrowOutUpRight size={16} />} onSelect={() => window.open(href, '_blank', 'noopener')}>
        {tc.openNewTab}
      </MenuItem>
      <MenuItem
        icon={starred ? <StarOff size={16} /> : <Star size={16} />}
        onSelect={() => toggleStar.mutate({ boardId: board.id, starred: !starred })}
      >
        {starred ? tc.unstar : tc.star}
      </MenuItem>
      {canEdit ? (
        <>
          <MenuSeparator />
          <MenuItem icon={<Pencil size={16} />} onSelect={show('rename')}>
            {tc.rename}
          </MenuItem>
          <MenuItem icon={<Palette size={16} />} onSelect={show('background')}>
            {tc.changeBackground}
          </MenuItem>
          <MenuSeparator />
          {board.archived_at ? (
            <MenuItem icon={<ArchiveRestore size={16} />} onSelect={() => update.mutate({ board, patch: { archived_at: null } })}>
              {tc.restore}
            </MenuItem>
          ) : (
            <MenuItem danger icon={<Archive size={16} />} onSelect={() => update.mutate({ board, patch: { archived_at: new Date().toISOString() } })}>
              {tc.archive}
            </MenuItem>
          )}
        </>
      ) : null}
      {canDelete ? (
        <MenuItem danger icon={<Trash2 size={16} />} onSelect={show('delete')}>
          {tc.delete}
        </MenuItem>
      ) : null}
    </>
  )

  return (
    <>
      <ContextMenu menu={menu}>{children}</ContextMenu>
      {canEdit && used.has('rename') ? <RenameBoardDialog board={board} open={open === 'rename'} onOpenChange={setDialog('rename')} /> : null}
      {canEdit && used.has('background') ? <BackgroundPicker board={board} open={open === 'background'} onOpenChange={setDialog('background')} /> : null}
      {canDelete && used.has('delete') ? (
        <Confirm
          open={open === 'delete'}
          onOpenChange={setDialog('delete')}
          title={t.boardHeader.deleteTitle(board.name)}
          description={t.boardHeader.deleteText}
          confirmLabel={t.boardHeader.delete}
          onConfirm={remove}
        />
      ) : null}
    </>
  )
}
