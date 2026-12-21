import { useUpdateBoard } from '../../api/workspaces'
import { useT } from '../../i18n'
import type { Board } from '../../lib/types'
import { RenameDialog } from '../ui/RenameDialog'

/** Rename a board from outside the board page (the tile has no inline editor). */
export function RenameBoardDialog({ board, open, onOpenChange }: { board: Board; open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useT()
  const update = useUpdateBoard()
  return (
    <RenameDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t.ctxBoards.renameTitle}
      label={t.ctxBoards.name}
      value={board.name}
      onSave={(name) => update.mutate({ board, patch: { name } })}
    />
  )
}
