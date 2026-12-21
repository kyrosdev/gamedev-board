import { useEffect } from 'react'
import { Link } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Kanban, TriangleAlert } from 'lucide-react'
import { useLists } from '../../api/board'
import { useLiveTopics } from '../../hooks/useLiveTopic'
import { useT } from '../../i18n'
import { qk } from '../../lib/keys'

/**
 * Warns when a board with cards in the update has no done list (its cards can
 * only count as done through the due date). Each board is checked by its own
 * small probe so the lists come from the shared useLists cache; the box shows
 * only when at least one probe renders (CSS :has, no state to sync).
 * Rendered once per page, so it also keeps the probed boards' lists live: a list
 * marked done with none of this update's cards in it sends nothing to release:<id>.
 */
export function NoDoneListWarning({ boards }: { boards: { id: string; name: string; hasDoneCard: boolean }[] }) {
  const t = useT().releasePages
  const suspects = boards.filter((b) => !b.hasDoneCard)
  useLiveTopics(
    suspects.map((b) => `board:${b.id}`),
    suspects.map((b) => qk.lists(b.id)),
  )
  if (!suspects.length) return null
  return (
    <div role="status" className="mb-5 hidden items-start gap-3 rounded-xl border border-warning/35 bg-warning-soft px-4 py-3 has-[li]:flex">
      <TriangleAlert size={18} className="mt-0.5 shrink-0 text-warning" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{t.noDoneTitle}</p>
        <p className="mt-0.5 text-sm text-muted">{t.noDoneText}</p>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {suspects.map((b) => (
            <BoardProbe key={b.id} id={b.id} name={b.name} />
          ))}
        </ul>
      </div>
    </div>
  )
}

function BoardProbe({ id, name }: { id: string; name: string }) {
  const t = useT().releasePages
  const lists = useLists(id)
  const qc = useQueryClient()
  // The lists may come from an older board visit: refresh once (no second fetch if one is in flight).
  useEffect(() => {
    qc.invalidateQueries({ queryKey: qk.lists(id) }, { cancelRefetch: false })
  }, [qc, id])
  if (!lists.data || lists.data.some((l) => l.is_done)) return null
  return (
    <li>
      <Link
        to={`/b/${id}`}
        title={t.openBoard(name)}
        className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-surface px-2 text-xs font-medium transition-colors duration-(--dur-fast) hover:border-line-strong hover:bg-tile-hover"
      >
        <Kanban size={14} className="text-faint" />
        {name}
      </Link>
    </li>
  )
}
