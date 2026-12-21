import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine'
import { draggable, dropTargetForElements } from '@atlaskit/pragmatic-drag-and-drop/adapter/element-adapter'
import { attachClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge/attach-closest-edge'
import { extractClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge/extract-closest-edge'
import type { Edge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/types'
import { ArrowDown, ArrowUp, GripVertical, Minus, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { useReleaseCards } from '../../api/releases'
import { useT } from '../../i18n'
import { doneCount } from '../../lib/done'
import type { Release } from '../../lib/types'
import { IconButton } from '../ui/Button'
import { Skeleton } from '../ui/States'
import { ContextMenu, Menu, MenuItem, MenuSeparator } from '../ui/Menu'
import { ProgressBar, ReleaseMark, StatusPill, TargetDate } from './ReleaseBits'
import { asReleaseDrag, percent, type ReleaseDragData } from './releaseMeta'

interface ReleaseRowProps {
  release: Release
  wsId: string
  now: number
  canManage: boolean
  onEdit: () => void
  onDelete: () => void
  /** Keyboard reorder from the actions menu; undefined hides the item (first or last row). */
  onMoveUp?: () => void
  onMoveDown?: () => void
}

/** One update on the Updates list: color, name, version, status, target date and progress. */
export function ReleaseRow({ release, wsId, now, canManage, onEdit, onDelete, onMoveUp, onMoveDown }: ReleaseRowProps) {
  const t = useT().releasePages
  const ref = useRef<HTMLDivElement>(null)
  const handleRef = useRef<HTMLButtonElement>(null)
  const [dragging, setDragging] = useState(false)
  const [edge, setEdge] = useState<Edge | null>(null)
  const cards = useReleaseCards(release.id)
  const { done, total } = doneCount(cards.data?.cards ?? [])
  const pct = percent(done, total)

  useEffect(() => {
    const el = ref.current
    const handle = handleRef.current
    if (!el || !handle || !canManage) return
    const data: ReleaseDragData = { type: 'release', releaseId: release.id }
    return combine(
      draggable({
        element: el,
        dragHandle: handle,
        getInitialData: () => ({ ...data }),
        onDragStart: () => setDragging(true),
        onDrop: () => setDragging(false),
      }),
      dropTargetForElements({
        element: el,
        canDrop: ({ source }) => !!asReleaseDrag(source.data),
        getData: ({ input }) => attachClosestEdge({ ...data }, { element: el, input, allowedEdges: ['top', 'bottom'] }),
        onDrag: ({ self, source }) => {
          const isSelf = asReleaseDrag(source.data)?.releaseId === release.id
          setEdge(isSelf ? null : extractClosestEdge(self.data))
        },
        onDragLeave: () => setEdge(null),
        onDrop: () => setEdge(null),
      }),
    )
  }, [release.id, canManage])

  // One list of actions for the "..." menu and the right-click menu.
  const actions = canManage ? (
    <ReleaseActions onEdit={onEdit} onDelete={onDelete} onMoveUp={onMoveUp} onMoveDown={onMoveDown} />
  ) : null

  return (
    <div className="relative" data-release-id={release.id}>
      {edge === 'top' ? <DropLine className="-top-1.5" /> : null}
      <ContextMenu menu={actions}>
        <div
          ref={ref}
          className={`group/row relative flex items-center gap-3 rounded-xl border border-line bg-surface py-3 pr-2 shadow-tile transition-[border-color,box-shadow,opacity,transform] duration-(--dur-base) ease-(--ease-out) hover:-translate-y-px hover:border-line-strong hover:shadow-pop ${canManage ? 'pl-1' : 'pl-3'} ${dragging ? 'opacity-40' : ''}`}
        >
          {canManage ? (
            // Mouse only (out of the Tab order): the actions menu has Move up / Move down.
            <button
              ref={handleRef}
              type="button"
              tabIndex={-1}
              aria-label={t.dragHandle}
              title={t.dragHandle}
              className="flex h-10 w-5 shrink-0 cursor-grab items-center justify-center rounded-md text-faint opacity-60 transition-opacity duration-(--dur-fast) group-hover/row:opacity-100 hover:text-fg active:cursor-grabbing"
            >
              <GripVertical size={16} />
            </button>
          ) : null}
          <Link
            to={`/w/${wsId}/updates/${release.id}`}
            className="flex min-w-0 flex-1 flex-col gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent sm:flex-row sm:items-center sm:gap-5"
          >
            <span className="flex min-w-0 flex-1 items-center gap-3">
              <ReleaseMark release={release} size={44} />
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-[15px] font-semibold">{release.name}</span>
                  <StatusPill status={release.status} />
                </span>
                <span className="mt-1 flex min-w-0">
                  <TargetDate release={release} now={now} />
                </span>
              </span>
            </span>
            <span className="flex w-full shrink-0 flex-col gap-1.5 sm:w-52">
              {cards.isPending ? (
                <>
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-1.5 w-full rounded-full" />
                </>
              ) : cards.isError ? (
                <span className="flex h-4 items-center text-faint" title={t.progressError}>
                  <Minus size={14} aria-hidden />
                  <span className="sr-only">{t.progressError}</span>
                </span>
              ) : (
                <>
                  <span className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="text-muted">{total ? t.progress(done, total) : t.noCards}</span>
                    <span className="font-mono font-medium tabular-nums">{total ? t.percent(pct) : ''}</span>
                  </span>
                  <ProgressBar done={done} total={total} color={release.color} />
                </>
              )}
            </span>
          </Link>
          {canManage ? (
            <Menu
              trigger={
                <IconButton label={t.actions} className="opacity-60 group-hover/row:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100">
                  <MoreHorizontal size={16} />
                </IconButton>
              }
            >
              {actions}
            </Menu>
          ) : null}
        </div>
      </ContextMenu>
      {edge === 'bottom' ? <DropLine className="-bottom-1.5" /> : null}
    </div>
  )
}

// Open dialogs after the menu has closed and handed focus back, so the two
// Radix layers do not fight over focus (same idea as BoardHeader).
const afterMenu = (fn: () => void) => () => requestAnimationFrame(fn)

function ReleaseActions({
  onEdit,
  onDelete,
  onMoveUp,
  onMoveDown,
}: Pick<ReleaseRowProps, 'onEdit' | 'onDelete' | 'onMoveUp' | 'onMoveDown'>) {
  const t = useT().releasePages
  return (
    <>
      <MenuItem icon={<Pencil size={14} />} onSelect={afterMenu(onEdit)}>
        {t.edit}
      </MenuItem>
      {onMoveUp ? (
        <MenuItem icon={<ArrowUp size={14} />} onSelect={onMoveUp}>
          {t.moveUp}
        </MenuItem>
      ) : null}
      {onMoveDown ? (
        <MenuItem icon={<ArrowDown size={14} />} onSelect={onMoveDown}>
          {t.moveDown}
        </MenuItem>
      ) : null}
      <MenuSeparator />
      <MenuItem icon={<Trash2 size={14} />} danger onSelect={afterMenu(onDelete)}>
        {t.delete}
      </MenuItem>
    </>
  )
}

function DropLine({ className }: { className: string }) {
  return <div className={`pointer-events-none absolute right-2 left-2 z-10 h-0.5 rounded-full bg-accent ${className}`} />
}
