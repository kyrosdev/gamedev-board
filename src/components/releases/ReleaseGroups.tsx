import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { CircleCheck, CircleDashed, Kanban, UserX } from 'lucide-react'
import { CardTile } from '../../board/CardTile'
import { useCanEdit } from '../../hooks/useCanEdit'
import { useT } from '../../i18n'
import { doneCount, isCardDone } from '../../lib/done'
import type { Label, PersonRef, ReleaseCard } from '../../lib/types'
import { requestCompleteCard } from '../../card/completeCard'
import { Avatar } from '../ui/Avatar'
import { ProgressBar } from './ReleaseBits'

export type GroupMode = 'board' | 'person' | 'status'

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] items-start gap-2'

interface ReleaseGroupsProps {
  mode: GroupMode
  /** Workspace of the update: viewers get no "Concluir" button. */
  wsId: string
  /** Sorted board > list > card (useReleaseCards). */
  cards: ReleaseCard[]
  labels: Map<string, Label>
  people: Map<string, PersonRef>
  /** Member ids in workspace order, for the person grouping. */
  memberOrder: string[]
  color: string
  labelsExpanded: boolean
  onToggleLabels: () => void
}

/** The update's cards, grouped by board > list, by person, or done vs pending. */
export function ReleaseGroups(props: ReleaseGroupsProps) {
  const { mode, cards } = props
  const t = useT()
  const s = t.releasePages
  const canEdit = useCanEdit(props.wsId)

  const complete = async (c: ReleaseCard) => {
    if (!(await requestCompleteCard(c))) return
    // The button is gone with the pending card: keep focus on the card tile (unless it went elsewhere).
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return
      document.querySelector<HTMLElement>(`[data-card-id="${c.id}"] [role="button"]`)?.focus({ preventScroll: true })
    })
  }

  const tile = (c: ReleaseCard, keyPrefix = '') => {
    const cardTile = (
      <CardTile
        key={keyPrefix + c.id}
        card={c}
        labels={props.labels}
        people={props.people}
        labelsExpanded={props.labelsExpanded}
        onToggleLabels={props.onToggleLabels}
        listDone={c.list.is_done}
        draggable={false}
        canEdit={canEdit}
      />
    )
    if (!canEdit || isCardDone(c, c.list)) return cardTile
    // Pending: a "Concluir" check over the tile's corner (hover on desktop, always on touch, focusable).
    return (
      <div key={keyPrefix + c.id} className="group/complete relative">
        {cardTile}
        <button
          type="button"
          aria-label={t.complete.actionLabel(c.title)}
          title={t.complete.action}
          onClick={() => void complete(c)}
          className="absolute top-1.5 right-1.5 z-10 flex size-7 items-center justify-center rounded-md border border-line bg-surface text-muted opacity-0 shadow-tile transition-[opacity,background-color,color] duration-(--dur-fast) group-hover/complete:opacity-100 hover:bg-success-soft hover:text-success focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none pointer-coarse:opacity-100"
        >
          <CircleCheck size={15} />
        </button>
      </div>
    )
  }
  const tiles = (list: ReleaseCard[], keyPrefix = '') => (
    <div className={GRID}>{list.map((c) => tile(c, keyPrefix))}</div>
  )

  if (mode === 'board') {
    const boards = groupBy(cards, (c) => c.board.id)
    return (
      <div className="flex flex-col gap-4">
        {boards.map((bc) => {
          const board = bc[0].board
          const lists = groupBy(bc, (c) => c.list.id)
          return (
            <Panel
              key={board.id}
              head={
                <Link to={`/b/${board.id}`} title={s.openBoard(board.name)} className="flex min-w-0 items-center gap-2 hover:underline">
                  <Kanban size={16} className="shrink-0 text-faint" />
                  <span className="truncate">{board.name}</span>
                </Link>
              }
              cards={bc}
              color={props.color}
            >
              {/* Lists side by side, like a small board. */}
              <div className={`${GRID} gap-x-3 gap-y-4`}>
                {lists.map((lc) => {
                  const list = lc[0].list
                  return (
                    <div key={list.id} className="flex min-w-0 flex-col gap-2">
                      <h4 className="flex items-center gap-1.5 px-0.5 text-[13px] font-medium text-muted">
                        <span className="truncate">{list.name}</span>
                        {list.is_done ? (
                          <span title={t.releases.doneList} className="inline-flex text-success">
                            <CircleCheck size={14} aria-label={t.releases.doneList} />
                          </span>
                        ) : null}
                        <span className="font-mono text-xs text-faint tabular-nums">{lc.length}</span>
                      </h4>
                      {lc.map((c) => tile(c))}
                    </div>
                  )
                })}
              </div>
            </Panel>
          )
        })}
      </div>
    )
  }

  if (mode === 'person') {
    const byPerson = new Map<string, ReleaseCard[]>()
    const nobody: ReleaseCard[] = []
    for (const c of cards) {
      if (!c.member_ids.length) nobody.push(c)
      for (const id of c.member_ids) {
        const list = byPerson.get(id)
        if (list) list.push(c)
        else byPerson.set(id, [c])
      }
    }
    // Workspace order first, then anyone who left the workspace.
    const ids = [...props.memberOrder.filter((id) => byPerson.has(id)), ...[...byPerson.keys()].filter((id) => !props.memberOrder.includes(id))]
    return (
      <div className="flex flex-col gap-4">
        {ids.map((id) => {
          const p = props.people.get(id)
          return (
            <Panel
              key={id}
              head={
                <span className="flex min-w-0 items-center gap-2">
                  <Avatar name={p?.display_name} color={p?.avatar_color} path={p?.avatar_path} size={24} />
                  <span className="truncate">{p?.display_name ?? t.common.formerMember}</span>
                </span>
              }
              cards={byPerson.get(id)!}
              color={props.color}
            >
              {tiles(byPerson.get(id)!, id)}
            </Panel>
          )
        })}
        {nobody.length ? (
          <Panel
            head={
              <span className="flex items-center gap-2">
                <span className="flex size-6 items-center justify-center rounded-full border border-dashed border-line-strong text-faint">
                  <UserX size={13} />
                </span>
                {s.unassigned}
              </span>
            }
            cards={nobody}
            color={props.color}
          >
            {tiles(nobody, 'none')}
          </Panel>
        ) : null}
      </div>
    )
  }

  const pending = cards.filter((c) => !isCardDone(c, c.list))
  const done = cards.filter((c) => isCardDone(c, c.list))
  return (
    <div className="flex flex-col gap-4">
      <Panel
        head={
          <span className="flex items-center gap-2">
            <CircleDashed size={16} className="text-faint" />
            {s.pending}
          </span>
        }
        cards={pending}
        color={props.color}
        hideProgress
      >
        {pending.length ? tiles(pending) : <Empty text={s.emptyGroup} />}
      </Panel>
      <Panel
        head={
          <span className="flex items-center gap-2">
            <CircleCheck size={16} className="text-success" />
            {s.done}
          </span>
        }
        cards={done}
        color={props.color}
        hideProgress
      >
        {done.length ? tiles(done) : <Empty text={s.emptyGroup} />}
      </Panel>
    </div>
  )
}

function Panel({
  head,
  cards,
  color,
  hideProgress = false,
  children,
}: {
  head: ReactNode
  cards: ReleaseCard[]
  color: string
  hideProgress?: boolean
  children: ReactNode
}) {
  const { done, total } = doneCount(cards)
  return (
    <section className="rounded-xl border border-line bg-well p-3 sm:p-4">
      <header className="mb-3 flex items-center gap-3">
        <div className="min-w-0 flex-1 text-[15px] font-semibold">{head}</div>
        {hideProgress ? (
          <span className="font-mono text-xs text-faint tabular-nums">{total}</span>
        ) : (
          <>
            <span className="shrink-0 font-mono text-xs text-muted tabular-nums">
              {done}/{total}
            </span>
            <span className="hidden w-20 shrink-0 sm:block">
              <ProgressBar done={done} total={total} color={color} />
            </span>
          </>
        )}
      </header>
      {children}
    </section>
  )
}

function Empty({ text }: { text: string }) {
  return <p className="px-1 py-3 text-sm text-faint">{text}</p>
}

function groupBy<T>(items: T[], key: (item: T) => string): T[][] {
  const map = new Map<string, T[]>()
  for (const item of items) {
    const k = key(item)
    const list = map.get(k)
    if (list) list.push(item)
    else map.set(k, [item])
  }
  return [...map.values()]
}
