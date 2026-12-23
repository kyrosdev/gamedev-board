import { useEffect, useRef, useState } from 'react'
import { isEmptyDoc } from '../lib/doc'
import { useNavigate } from 'react-router'
import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine'
import { draggable, dropTargetForElements } from '@atlaskit/pragmatic-drag-and-drop/adapter/element-adapter'
import { setCustomNativeDragPreview } from '@atlaskit/pragmatic-drag-and-drop/element/set-custom-native-drag-preview'
import { attachClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge/attach-closest-edge'
import { extractClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge/extract-closest-edge'
import type { Edge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/types'
import { AlignLeft, CheckSquare, CircleCheck, Clock, Lock, MessageSquare, Paperclip } from 'lucide-react'
import { useSignedUrl } from '../api/card'
import { useAreas, useTeamFunctions } from '../api/teams'
import { AreaChip } from '../components/teams/AreaChip'
import { FunctionChip } from '../components/teams/FunctionChip'
import { Avatar } from '../components/ui/Avatar'
import { ContextMenu } from '../components/ui/Menu'
import { useT } from '../i18n'
import { formatShortDate, type DueState } from '../lib/dates'
import { doneDueState, isCardDone } from '../lib/done'
import { colorName, labelCss, labelInkFor } from '../lib/palette'
import type { BoardCard, Label, PersonRef, Release } from '../lib/types'
import { CardMenuItems, DeleteCardConfirm } from './CardMenu'
import { asDragData } from './dnd'

interface CardTileProps {
  card: BoardCard
  labels: Map<string, Label>
  people: Map<string, PersonRef>
  labelsExpanded: boolean
  onToggleLabels: () => void
  /** The card's game update: small chip with its color and version (or name). */
  release?: Pick<Release, 'name' | 'version' | 'color'> | null
  /** Outside the update focus (dim mode): faded, still clickable and draggable. */
  dimmed?: boolean
  /** The card's list is a done list: due badge and done marker follow the done rule. */
  listDone?: boolean
  /** False outside a board (update page): no drag and no drop lines, since nothing handles the drop. */
  draggable?: boolean
  /** False for viewers: no drag and drop, right-click menu only opens and copies the link. */
  canEdit?: boolean
}

// Quiet due chips: a soft tint and a small colored icon, never a saturated fill.
const dueTone: Record<DueState, { chip: string; icon: string }> = {
  overdue: { chip: 'bg-danger-soft px-1.5 text-fg', icon: 'text-danger' },
  soon: { chip: 'bg-warning-soft px-1.5 text-fg', icon: 'text-warning' },
  done: { chip: 'bg-success-soft px-1.5 text-fg', icon: 'text-success' },
  later: { chip: '', icon: '' },
}

export function CardTile({
  card,
  labels,
  people,
  labelsExpanded,
  onToggleLabels,
  release,
  dimmed,
  listDone = false,
  draggable: dragAllowed = true,
  canEdit = true,
}: CardTileProps) {
  const canDrag = dragAllowed && canEdit
  const t = useT()
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const [dragging, setDragging] = useState(false)
  const [edge, setEdge] = useState<Edge | null>(null)
  // null until first used: a board holds many tiles, the dialog mounts only when asked for.
  const [deleteOpen, setDeleteOpen] = useState<boolean | null>(null)
  // One shared site-wide query; an unknown id (area just deleted) shows nothing.
  const areas = useAreas()
  const area = card.area_id ? areas.data?.find((a) => a.id === card.area_id) : undefined
  // Who the card is for ("Para"): same rule, an unknown id shows nothing.
  const functions = useTeamFunctions()
  const fnRow = card.function_id ? functions.data?.find((f) => f.id === card.function_id) : undefined
  const fn = fnRow ? { name: fnRow.name, area: areas.data?.find((a) => a.id === fnRow.area_id) ?? null } : undefined
  // The function chip already carries its area's color: skip the area chip when it says the same.
  const showArea = !!area && !(fnRow && fnRow.area_id === area.id)

  useEffect(() => {
    const el = ref.current
    if (!el || !canDrag) return
    return combine(
      draggable({
        element: el,
        getInitialData: () => ({ type: 'card', cardId: card.id, listId: card.list_id }),
        onGenerateDragPreview: ({ nativeSetDragImage, location }) => {
          const rect = el.getBoundingClientRect()
          const offset = { x: location.current.input.clientX - rect.left, y: location.current.input.clientY - rect.top }
          setCustomNativeDragPreview({
            nativeSetDragImage,
            getOffset: () => ({ x: offset.x + 8, y: offset.y + 8 }),
            render: ({ container }) => {
              // Lifted copy: same size, slight tilt and a deeper shadow.
              const clone = el.cloneNode(true) as HTMLElement
              clone.style.width = `${rect.width}px`
              clone.style.transform = 'rotate(2deg)'
              clone.style.boxShadow = 'var(--shadow-lift)'
              clone.style.opacity = '1'
              const wrap = document.createElement('div')
              wrap.style.padding = '8px'
              wrap.appendChild(clone)
              container.appendChild(wrap)
            },
          })
        },
        onDragStart: () => setDragging(true),
        onDrop: () => setDragging(false),
      }),
      dropTargetForElements({
        element: el,
        canDrop: ({ source }) => asDragData(source.data)?.type === 'card',
        getData: ({ input }) =>
          attachClosestEdge({ type: 'card', cardId: card.id, listId: card.list_id }, { element: el, input, allowedEdges: ['top', 'bottom'] }),
        onDrag: ({ self, source }) => {
          const isSelf = asDragData(source.data)?.type === 'card' && (source.data.cardId as string) === card.id
          setEdge(isSelf ? null : extractClosestEdge(self.data))
        },
        onDragLeave: () => setEdge(null),
        onDrop: () => setEdge(null),
      }),
    )
  }, [card.id, card.list_id, canDrag])

  const cardLabels = card.label_ids.map((id) => labels.get(id)).filter((l): l is Label => !!l)
  const members = card.member_ids.map((id) => people.get(id)).filter((p): p is PersonRef => !!p)
  const due = doneDueState(card, listDone)
  // Done without a due date (done list): a small check, since there is no due chip to turn green.
  const doneMark = !card.due_at && isCardDone(card, { is_done: listDone })
  const hasDescription = !isEmptyDoc(card.description)
  const checklistComplete = card.checklist_total > 0 && card.checklist_done === card.checklist_total
  // Waiting for open cards ("Bloqueado por"); a done card shows no lock.
  const blocked = card.blocked_count > 0 && !isCardDone(card, { is_done: listDone })
  const open = () => navigate(`/b/${card.board_id}/c/${card.id}`)
  // The image wins over the color, as in the card modal.
  const coverImage = card.cover_path
  const coverColor = coverImage ? null : card.cover_color
  // Full covers: the cover is the whole tile, labels and badges hide (like Trello).
  const full = card.cover_size === 'full' && !!(coverImage || coverColor)
  const hasBadges =
    blocked || !!release || showArea || !!fn || doneMark || !!due || hasDescription || !!card.checklist_total || !!card.comment_count || !!card.attachment_count || members.length > 0

  return (
    <div className="relative" data-card-id={card.id}>
      {edge === 'top' ? <DropLine className="-top-1.25" /> : null}
      <ContextMenu menu={<CardMenuItems card={card} onOpen={open} onDelete={() => setDeleteOpen(true)} listDone={listDone} canEdit={canEdit} />}>
        <div
          ref={ref}
          role="button"
          tabIndex={0}
          onClick={open}
          onKeyDown={(e) => {
            if (e.key === 'Enter') open()
          }}
          className={`group relative overflow-hidden rounded-lg bg-tile shadow-tile outline-none transition-[background-color,opacity] duration-150 hover:bg-tile-hover data-[state=open]:bg-tile-hover focus-visible:ring-2 focus-visible:ring-accent ${dragging ? 'opacity-40' : dimmed ? 'opacity-45 hover:opacity-100 focus-visible:opacity-100' : ''}`}
        >
          {full && coverImage ? (
            <div className="relative">
              <CoverImage path={coverImage} full />
              <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/70 via-black/35 to-transparent px-3 pt-8 pb-2">
                <p className="text-sm leading-snug font-medium break-words text-white">{card.title}</p>
              </div>
            </div>
          ) : full && coverColor ? (
            <div className="px-3 pt-8 pb-2" style={{ background: labelCss(coverColor), color: labelInkFor(coverColor) }}>
              <p className="text-sm leading-snug font-medium break-words">{card.title}</p>
            </div>
          ) : (
            <>
              {coverImage ? (
                <CoverImage path={coverImage} />
              ) : coverColor ? (
                <div className="h-8" style={{ background: labelCss(coverColor) }} />
              ) : null}
              <div className="px-3 py-2">
                {cardLabels.length ? (
                  <div className="mb-2 flex flex-wrap gap-1">
                    {cardLabels.map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onToggleLabels()
                        }}
                        title={l.name || colorName(l.color, t.labelColors)}
                        className={`rounded-sm text-xs font-medium transition-[height,padding] duration-150 ${labelsExpanded ? 'h-5 min-w-10 px-2 leading-5' : 'h-2 w-10'}`}
                        style={{ background: labelCss(l.color), color: labelInkFor(l.color) }}
                      >
                        {labelsExpanded ? l.name || '\u00a0' : <span className="sr-only">{l.name || colorName(l.color, t.labelColors)}</span>}
                      </button>
                    ))}
                  </div>
                ) : null}
                <p className="text-sm leading-snug break-words">{card.title}</p>
                {hasBadges ? (
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                    {blocked ? (
                      <span
                        className="inline-flex h-6 items-center gap-1 rounded-md bg-warning-soft px-1.5 font-mono text-fg tabular-nums"
                        title={t.blockers.tileTitle(card.blocked_count)}
                      >
                        <Lock size={14} className="text-warning" />
                        {card.blocked_count}
                      </span>
                    ) : null}
                    {release ? <ReleaseChip release={release} /> : null}
                    {showArea ? <AreaChip area={area} /> : null}
                    {fn ? (
                      <span className="inline-flex h-6 items-center">
                        <span className="sr-only">{t.teamsFor.label}: </span>
                        <FunctionChip fn={fn} />
                      </span>
                    ) : null}
                    {doneMark ? (
                      <span className="inline-flex h-6 items-center" title={t.cardTile.done}>
                        <CircleCheck size={16} className="text-success" />
                      </span>
                    ) : null}
                    {due && card.due_at ? (
                      <span
                        className={`inline-flex h-6 items-center gap-1 rounded-md font-mono tabular-nums ${dueTone[due].chip}`}
                        title={due === 'overdue' ? t.cardTile.overdue : due === 'soon' ? t.cardTile.soon : due === 'done' ? t.cardTile.done : t.cardTile.due}
                      >
                        {due === 'done' ? (
                          <CircleCheck size={16} className={dueTone[due].icon} />
                        ) : (
                          <Clock size={16} className={dueTone[due].icon} />
                        )}
                        {formatShortDate(card.due_at)}
                      </span>
                    ) : null}
                    {hasDescription ? (
                      <span className="inline-flex h-6 items-center" title={t.cardTile.hasDescription}>
                        <AlignLeft size={16} />
                      </span>
                    ) : null}
                    {card.checklist_total ? (
                      <span
                        className={`inline-flex h-6 items-center gap-1 rounded-md font-mono tabular-nums ${checklistComplete ? 'bg-success-soft px-1.5 text-fg' : ''}`}
                        title={t.cardTile.checklist}
                      >
                        <CheckSquare size={16} className={checklistComplete ? 'text-success' : ''} />
                        {card.checklist_done}/{card.checklist_total}
                      </span>
                    ) : null}
                    {card.comment_count ? (
                      <span className="inline-flex h-6 items-center gap-1 font-mono tabular-nums" title={t.cardTile.comments}>
                        <MessageSquare size={16} />
                        {card.comment_count}
                      </span>
                    ) : null}
                    {card.attachment_count ? (
                      <span className="inline-flex h-6 items-center gap-1 font-mono tabular-nums" title={t.cardTile.attachments}>
                        <Paperclip size={16} />
                        {card.attachment_count}
                      </span>
                    ) : null}
                    {members.length ? (
                      <span className="ml-auto flex -space-x-1.5">
                        {members.slice(0, 4).map((m) => (
                          <Avatar key={m.id} name={m.display_name} color={m.avatar_color} path={m.avatar_path} size={24} className="ring-2 ring-tile" />
                        ))}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </>
          )}
          {/* Full covers hide the tile surface, so hover darkens the cover instead. */}
          {full ? (
            <span aria-hidden className="pointer-events-none absolute inset-0 transition-[background-color] duration-150 group-hover:bg-black/5" />
          ) : null}
        </div>
      </ContextMenu>
      {deleteOpen !== null ? <DeleteCardConfirm card={card} open={deleteOpen} onOpenChange={setDeleteOpen} /> : null}
      {edge === 'bottom' ? <DropLine className="-bottom-1.25" /> : null}
    </div>
  )
}

/**
 * Game update chip: the update's color with readable ink. Compact shows the
 * version (or the name when there is none); `full` shows name and version.
 */
export function ReleaseChip({
  release,
  full = false,
  className = '',
  title,
}: {
  release: Pick<Release, 'name' | 'version' | 'color'>
  full?: boolean
  className?: string
  /** Tooltip override (default "Update: name version"). */
  title?: string
}) {
  const t = useT()
  const long = release.version ? `${release.name} ${release.version}` : release.name
  return (
    <span
      title={title ?? t.releaseCard.chipTitle(long)}
      className={`inline-block truncate rounded align-middle font-medium ${full ? 'h-7 max-w-full px-2.5 text-[13px] leading-7' : 'h-5 max-w-40 px-1.5 text-[11px] leading-5'} ${className}`}
      style={{ background: labelCss(release.color), color: labelInkFor(release.color) }}
    >
      {full ? long : (release.version ?? release.name)}
    </span>
  )
}

function DropLine({ className }: { className: string }) {
  return <div className={`pointer-events-none absolute right-1 left-1 z-10 h-0.5 rounded-full bg-accent ${className}`} />
}

function CoverImage({ path, full = false }: { path: string; full?: boolean }) {
  const url = useSignedUrl(path)
  const size = full ? 'min-h-32 max-h-64' : 'aspect-video max-h-40'
  if (!url.data) return <div className={`${size} ${full ? 'bg-tile-hover' : 'bg-hover'}`} />
  return <img src={url.data} alt="" className={`block w-full object-cover ${size}`} draggable={false} />
}
