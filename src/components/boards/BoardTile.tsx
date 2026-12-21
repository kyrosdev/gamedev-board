import { Link } from 'react-router'
import { Plus, Star } from 'lucide-react'
import { useT } from '../../i18n'
import { useToggleStar } from '../../api/workspaces'
import { backgroundStyle } from '../../lib/backgrounds'
import { useSignedUrl } from '../../lib/images'
import type { Board } from '../../lib/types'
import { BoardContextMenu } from './BoardContextMenu'

const tileClass =
  'group/tile relative flex flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-tile transition-[border-color,box-shadow,transform] duration-(--dur-base) ease-(--ease-out) hover:-translate-y-0.5 hover:border-line-strong hover:shadow-pop'

/** Mostly the background, with the name on a strip below it. Right-click for board actions. */
export function BoardTile({ board, starred }: { board: Board; starred: boolean }) {
  const t = useT().boardTile
  const toggle = useToggleStar()
  const thumb = useSignedUrl(board.background_thumb_path ?? board.background_path, 'backgrounds')
  const surface = backgroundStyle(board.background).style

  return (
    <BoardContextMenu board={board} starred={starred}>
      <div className={tileClass}>
        <Link to={`/b/${board.id}`} className="flex flex-1 flex-col outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset">
          <span className="relative block h-24 overflow-hidden" style={surface}>
            {thumb.data ? <img src={thumb.data} alt="" className="anim-fade-img absolute inset-0 h-full w-full object-cover" /> : null}
          </span>
          <span className="flex h-11 items-center px-3 pr-10">
            <span className="truncate text-sm font-medium">{board.name}</span>
          </span>
        </Link>
        <button
          type="button"
          aria-label={starred ? t.unstar : t.star}
          aria-pressed={starred}
          onClick={() => toggle.mutate({ boardId: board.id, starred: !starred })}
          className={`absolute right-1.5 bottom-1.5 rounded-md p-1.5 transition-[opacity,background-color,color] duration-(--dur-fast) hover:bg-hover focus-visible:opacity-100 ${starred ? 'text-[oklch(0.78_0.14_80)] opacity-100' : 'text-faint opacity-0 group-hover/tile:opacity-100'}`}
        >
          <Star size={16} className={starred ? 'anim-pop-star fill-current' : ''} />
        </button>
      </div>
    </BoardContextMenu>
  )
}

/** Same footprint as a board tile. */
export function CreateBoardTile({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-35 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong text-sm text-muted transition-[background-color,color,border-color] duration-(--dur-fast) hover:border-accent hover:bg-accent-soft hover:text-accent-text"
    >
      <Plus size={16} />
      {label}
    </button>
  )
}
