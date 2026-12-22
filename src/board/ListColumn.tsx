import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useFlip } from '../lib/motion'
import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine'
import { draggable, dropTargetForElements } from '@atlaskit/pragmatic-drag-and-drop/adapter/element-adapter'
import { autoScrollForElements } from '@atlaskit/pragmatic-drag-and-drop-auto-scroll/element'
import { attachClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge/attach-closest-edge'
import { extractClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge/extract-closest-edge'
import type { Edge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/types'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Archive, CircleCheck, CircleOff, LayoutTemplate, MoreHorizontal, Pencil, Plus, X } from 'lucide-react'
import { nextCardPosition, useBoardRow, useCreateCard, useUpdateList } from '../api/board'
import { useReleases, useToggleListDone } from '../api/releases'
import { templateErrorMessage, useCreateCardFromTemplate, type CardTemplate } from '../api/templates'
import { TemplatePicker } from '../components/templates/TemplatePicker'
import { Button, IconButton } from '../components/ui/Button'
import { ContextMenu, Menu, MenuItem } from '../components/ui/Menu'
import { useCanEdit } from '../hooks/useCanEdit'
import { useT } from '../i18n'
import { releaseForNewCard, resolveReleaseFocus, useReleaseFocus } from '../lib/focus'
import type { BoardCard, Label, List, PersonRef, Release } from '../lib/types'
import { CardTile, ReleaseChip } from './CardTile'
import { asDragData } from './dnd'

interface ListColumnProps {
  list: List
  cards: BoardCard[]
  hiddenCount: number
  labels: Map<string, Label>
  people: Map<string, PersonRef>
  labelsExpanded: boolean
  onToggleLabels: () => void
  composerOpen: boolean
  onComposerChange: (open: boolean) => void
  onHover: (listId: string) => void
  /** Board's workspace, for the update focus and quick add. */
  wsId?: string
  /** id -> update, for the card chips. */
  releases?: Map<string, Release>
  /** Cards rendered dimmed (update focus in dim mode). */
  dimmedIds?: Set<string>
  /** Why cards are hidden, for the "N hidden" line. Default 'filter'. */
  hiddenReason?: 'filter' | 'focus' | 'both'
}

export function ListColumn(props: ListColumnProps) {
  const t = useT()
  const { list, cards, hiddenCount, composerOpen, onComposerChange } = props
  const columnRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  useFlip(scrollRef, 'data-card-id', cards.map((c) => c.id).join(','))
  const [dragging, setDragging] = useState(false)
  const [edge, setEdge] = useState<Edge | null>(null)
  const [cardOver, setCardOver] = useState(false)
  // BoardPage passes wsId and releases; both queries below are the ones the
  // board already holds (shared cache, no extra request), so chips and quick
  // add also work without the props.
  const boardRow = useBoardRow(list.board_id)
  const wsId = props.wsId ?? boardRow.data?.workspace_id
  const ownReleases = useReleases(wsId)
  const releases = useMemo(
    () => props.releases ?? new Map((ownReleases.data ?? []).map((r) => [r.id, r])),
    [props.releases, ownReleases.data],
  )
  // Viewers: no drag and drop, no composer, no list actions.
  const canEdit = useCanEdit(wsId)
  const showComposer = composerOpen && canEdit

  useEffect(() => {
    const column = columnRef.current
    const header = headerRef.current
    const scroller = scrollRef.current
    if (!column || !header || !scroller || !canEdit) return
    return combine(
      draggable({
        element: column,
        dragHandle: header,
        getInitialData: () => ({ type: 'list', listId: list.id }),
        onDragStart: () => setDragging(true),
        onDrop: () => setDragging(false),
      }),
      // The whole column: lists reorder around it, cards dropped on the
      // header land at the bottom.
      dropTargetForElements({
        element: column,
        canDrop: ({ source }) => !!asDragData(source.data),
        getData: ({ input, source }) => {
          const data = { type: 'list', listId: list.id }
          return asDragData(source.data)?.type === 'list'
            ? attachClosestEdge(data, { element: column, input, allowedEdges: ['left', 'right'] })
            : data
        },
        onDrag: ({ self, source }) => {
          const d = asDragData(source.data)
          if (d?.type === 'list') setEdge(d.listId === list.id ? null : extractClosestEdge(self.data))
          else setCardOver(true)
        },
        onDragLeave: () => {
          setEdge(null)
          setCardOver(false)
        },
        onDrop: () => {
          setEdge(null)
          setCardOver(false)
        },
      }),
      dropTargetForElements({
        element: scroller,
        canDrop: ({ source }) => asDragData(source.data)?.type === 'card',
        getData: () => ({ type: 'list-cards', listId: list.id }),
      }),
      autoScrollForElements({ element: scroller }),
    )
  }, [list.id, canEdit])

  return (
    <div className="relative flex max-h-full shrink-0" data-list-id={list.id} onMouseEnter={() => props.onHover(list.id)}>
      {edge === 'left' ? <VLine className="-left-1.75" /> : null}
      <div
        ref={columnRef}
        className={`flex max-h-full w-68 flex-col rounded-xl bg-column p-2 shadow-tile backdrop-blur transition-[opacity,box-shadow] duration-150 ${dragging ? 'opacity-40' : ''} ${cardOver ? 'ring-2 ring-accent/50' : ''}`}
      >
        <ListHeader list={list} headerRef={headerRef} count={cards.length + hiddenCount} boardId={list.board_id} canEdit={canEdit} />
        {/* -mx-1 px-1: room for card focus rings inside the scroller. */}
        <div ref={scrollRef} className="-mx-1 flex min-h-2 flex-col gap-2 overflow-y-auto px-1 py-0.5">
          {cards.map((card) => (
            <CardTile
              key={card.id}
              card={card}
              labels={props.labels}
              people={props.people}
              labelsExpanded={props.labelsExpanded}
              onToggleLabels={props.onToggleLabels}
              release={card.release_id ? releases.get(card.release_id) : null}
              dimmed={props.dimmedIds?.has(card.id)}
              listDone={list.is_done}
              canEdit={canEdit}
            />
          ))}
          {hiddenCount > 0 ? (
            <p className="px-1 py-1 text-xs text-faint">
              {props.hiddenReason === 'focus'
                ? t.releaseCard.hiddenByFocus(hiddenCount)
                : props.hiddenReason === 'both'
                  ? t.releaseCard.hiddenByBoth(hiddenCount)
                  : t.list.hidden(hiddenCount)}
            </p>
          ) : null}
          {showComposer ? (
            <CardComposer
              boardId={list.board_id}
              listId={list.id}
              wsId={wsId}
              releases={ownReleases.data}
              onClose={() => onComposerChange(false)}
              scrollRef={scrollRef}
            />
          ) : null}
        </div>
        {canEdit && !composerOpen ? (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => onComposerChange(true)}
              className="flex h-8 w-full items-center gap-2 rounded-lg px-2 text-sm text-muted transition-[background-color,color] duration-150 hover:bg-hover hover:text-fg"
            >
              <Plus size={16} /> {t.list.addCard}
            </button>
          </div>
        ) : null}
      </div>
      {edge === 'right' ? <VLine className="-right-1.75" /> : null}
    </div>
  )
}

function VLine({ className }: { className: string }) {
  return <div className={`pointer-events-none absolute top-1 bottom-1 z-10 w-0.5 rounded-full bg-accent ${className}`} />
}

function ListHeader({
  list,
  headerRef,
  count,
  boardId,
  canEdit,
}: {
  list: List
  headerRef: RefObject<HTMLDivElement | null>
  count: number
  boardId: string
  /** False for viewers: plain name, no menus, no drag handle. */
  canEdit: boolean
}) {
  const t = useT()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(list.name)
  const update = useUpdateList(boardId)
  const toggleDone = useToggleListDone(boardId)
  // Pop the check only when marked from here, not on every load.
  const [justMarked, setJustMarked] = useState(false)

  const save = () => {
    const next = name.trim()
    setEditing(false)
    if (next && next !== list.name) update.mutate({ listId: list.id, patch: { name: next } })
    else setName(list.name)
  }

  // One list of actions for the "..." menu and the right-click menu.
  const menuItems = (
    <>
      <MenuItem
        icon={<Pencil size={16} />}
        // After the menu hands focus back, so the inline input keeps it.
        onSelect={() =>
          requestAnimationFrame(() => {
            setName(list.name)
            setEditing(true)
          })
        }
      >
        {t.list.rename}
      </MenuItem>
      <MenuItem
        icon={list.is_done ? <CircleOff size={16} /> : <CircleCheck size={16} />}
        onSelect={() => {
          setJustMarked(!list.is_done)
          toggleDone.mutate({ listId: list.id, isDone: !list.is_done })
        }}
      >
        {list.is_done ? t.releaseCard.unmarkDone : t.releaseCard.markDone}
      </MenuItem>
      <MenuItem
        icon={<Archive size={16} />}
        onSelect={() => update.mutate({ listId: list.id, patch: { archived_at: new Date().toISOString() } })}
      >
        {t.list.archive}
      </MenuItem>
    </>
  )

  return (
    <ContextMenu menu={menuItems} disabled={!canEdit}>
      <div ref={headerRef} className={`flex items-center gap-1 pb-1 ${canEdit ? 'cursor-grab active:cursor-grabbing' : ''}`}>
        {!canEdit ? (
          <h2 className="flex h-8 min-w-0 flex-1 items-center px-2 text-sm font-medium">
            <span className="truncate">{list.name}</span>
          </h2>
        ) : editing ? (
          <input
            autoFocus
            value={name}
            maxLength={120}
            onChange={(e) => setName(e.target.value)}
            onBlur={save}
            // Keep the browser's own menu (paste, spelling) inside the field.
            onContextMenu={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') save()
              if (e.key === 'Escape') {
                setName(list.name)
                setEditing(false)
              }
            }}
            className="h-8 min-w-0 flex-1 rounded-md border border-accent bg-surface px-2 text-sm font-medium outline-none"
            aria-label={t.board.listName}
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setName(list.name)
              setEditing(true)
            }}
            className="h-8 min-w-0 flex-1 cursor-text truncate rounded-md px-2 text-left text-sm font-medium"
            title={t.list.rename}
          >
            {list.name}
          </button>
        )}
        {list.is_done ? (
          <span title={t.releases.doneList} className={`flex shrink-0 text-success ${justMarked ? 'anim-check' : ''}`}>
            <CircleCheck size={15} aria-label={t.releases.doneList} />
          </span>
        ) : null}
        <span className="px-1 font-mono text-xs text-faint tabular-nums">{count}</span>
        {/* Right-clicks inside the open "..." menu bubble here through the portal: keep them out. */}
        {canEdit ? (
          <span className="contents" onContextMenu={(e) => e.stopPropagation()}>
            <Menu trigger={<IconButton label={t.list.actions}><MoreHorizontal size={16} /></IconButton>}>{menuItems}</Menu>
          </span>
        ) : null}
      </div>
    </ContextMenu>
  )
}

function CardComposer({
  boardId,
  listId,
  wsId,
  releases,
  onClose,
  scrollRef,
}: {
  boardId: string
  listId: string
  wsId: string | undefined
  releases: Release[] | undefined
  onClose: () => void
  scrollRef: RefObject<HTMLDivElement | null>
}) {
  const t = useT()
  const [title, setTitle] = useState('')
  const qc = useQueryClient()
  const create = useCreateCard(boardId)
  // While an update is focused, new cards go into it. Only once the updates
  // are loaded, so a saved focus on a deleted update is never assigned.
  const { focus } = useReleaseFocus(wsId)
  const releaseId = releases ? releaseForNewCard(resolveReleaseFocus(focus, releases)) : null
  const target = releaseId ? releases?.find((r) => r.id === releaseId) : undefined
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const navigate = useNavigate()
  const fromTemplate = useCreateCardFromTemplate(boardId)
  // The template picker takes focus from the field: while it is open (or a
  // card is being made from it) leaving the empty field does not close the
  // composer. Refs, because the blur fires before the next render.
  const [pickerOpen, setPickerOpen] = useState(false)
  const pickerOpenRef = useRef(false)
  const busyRef = useRef(false)
  const composerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    inputRef.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  const submit = () => {
    const t = title.trim()
    if (!t) return
    create.mutate({ id: crypto.randomUUID(), listId, title: t, position: nextCardPosition(qc, boardId, listId), releaseId })
    setTitle('')
    // Keep the composer open and in view for the next card.
    requestAnimationFrame(() => {
      const s = scrollRef.current
      if (s) s.scrollTop = s.scrollHeight
    })
  }

  const onPickerChange = (open: boolean) => {
    pickerOpenRef.current = open
    setPickerOpen(open)
    // Closed without a pick: same as leaving the empty field, unless the
    // focus stayed in the composer (a click on the field, or Escape, which
    // returns it to the trigger). Next frame, once the focus has moved.
    if (open || busyRef.current || title.trim()) return
    requestAnimationFrame(() => {
      const root = composerRef.current
      if (!root || pickerOpenRef.current || busyRef.current) return
      if (root.contains(document.activeElement)) inputRef.current?.focus()
      else onClose()
    })
  }

  const pickTemplate = async (template: CardTemplate) => {
    if (busyRef.current) return
    busyRef.current = true
    pickerOpenRef.current = false
    setPickerOpen(false)
    try {
      const cardId = await fromTemplate.mutateAsync({
        templateId: template.id,
        listId,
        title,
        position: nextCardPosition(qc, boardId, listId),
        releaseId,
      })
      navigate(`/b/${boardId}/c/${cardId}`)
      onClose()
    } catch (e) {
      toast.error(templateErrorMessage(e))
      inputRef.current?.focus()
    } finally {
      busyRef.current = false
    }
  }

  return (
    <div ref={composerRef} className="pb-1">
      <textarea
        ref={inputRef}
        autoFocus
        rows={2}
        value={title}
        maxLength={500}
        placeholder={t.list.cardTitle}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            submit()
          }
          if (e.key === 'Escape') onClose()
        }}
        onBlur={() => {
          if (!title.trim() && !pickerOpenRef.current && !busyRef.current) onClose()
        }}
        className="block w-full resize-none rounded-lg bg-tile px-3 py-2 text-sm shadow-tile outline-none placeholder:text-faint focus:ring-2 focus:ring-accent"
      />
      {target ? (
        <p className="mt-1.5 flex items-center gap-1.5 px-0.5 text-xs text-muted">
          <span className="min-w-0 truncate">{t.releaseCard.composerTo}</span>
          <ReleaseChip release={target} className="shrink-0" />
        </p>
      ) : null}
      {fromTemplate.isPending ? <p className="mt-1.5 px-0.5 text-xs text-muted">{t.templates.creating}</p> : null}
      <div className="mt-2 flex items-center gap-1">
        <Button variant="primary" size="sm" onMouseDown={(e) => e.preventDefault()} onClick={submit}>
          {t.list.add}
        </Button>
        {wsId ? (
          <TemplatePicker
            workspaceId={wsId}
            open={pickerOpen}
            onOpenChange={onPickerChange}
            onPick={(template) => void pickTemplate(template)}
            note={title.trim() ? t.templates.pickWithTitle(title.trim()) : undefined}
            trigger={
              <Button
                variant="ghost"
                size="sm"
                className="px-2"
                title={t.templates.composerHint}
                disabled={fromTemplate.isPending}
                onMouseDown={(e) => e.preventDefault()}
              >
                <LayoutTemplate size={15} /> {t.templates.composerButton}
              </Button>
            }
          />
        ) : null}
        <IconButton label={t.common.cancel} onMouseDown={(e) => e.preventDefault()} onClick={onClose}>
          <X size={16} />
        </IconButton>
      </div>
    </div>
  )
}
