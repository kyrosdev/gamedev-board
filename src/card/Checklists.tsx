import { useEffect, useRef, useState } from 'react'
import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine'
import { draggable, dropTargetForElements, monitorForElements } from '@atlaskit/pragmatic-drag-and-drop/adapter/element-adapter'
import { attachClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge/attach-closest-edge'
import { extractClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge/extract-closest-edge'
import type { Edge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/types'
import { CheckSquare, GripVertical, Trash2, X, Check } from 'lucide-react'
import { useChecklistMutations } from '../api/card'
import { Button, IconButton } from '../components/ui/Button'
import { Confirm } from '../components/ui/Confirm'
import { inputClass, textareaClass } from '../components/ui/fields'
import { useT } from '../i18n'
import { keyAtIndex } from '../lib/position'
import type { CardDetail, Checklist, ChecklistItem } from '../lib/types'

type Mutations = ReturnType<typeof useChecklistMutations>

/** True once `value` has changed after mount, so a pop plays on a toggle and not when the card opens. */
function useChangedSinceMount<T>(value: T): boolean {
  const [prev, setPrev] = useState(value)
  const [changed, setChanged] = useState(false)
  if (prev !== value) {
    setPrev(value)
    setChanged(true)
  }
  return changed
}

/** `canEdit` false (viewers): progress and items only, nothing to tick, rename, drag, add or delete. */
export function Checklists({ card, mutations, canEdit }: { card: CardDetail; mutations: Mutations; canEdit: boolean }) {
  if (!card.checklists.length) return null
  return (
    <div className="space-y-6">
      {card.checklists.map((cl) => (
        <ChecklistBlock key={cl.id} checklist={cl} m={mutations} canEdit={canEdit} />
      ))}
    </div>
  )
}

export function NewChecklistForm({ card, mutations, onDone }: { card: CardDetail; mutations: Mutations; onDone: () => void }) {
  const t = useT()
  const [title, setTitle] = useState(t.checklist.defaultTitle)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!title.trim()) return
        mutations.createChecklist.mutate({ title: title.trim(), after: card.checklists })
        onDone()
      }}
    >
      <input autoFocus className={inputClass} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} onFocus={(e) => e.target.select()} aria-label={t.checklist.titleLabel} />
      <Button type="submit" variant="primary" className="mt-3 w-full">
        {t.checklist.add}
      </Button>
    </form>
  )
}

function ChecklistBlock({ checklist, m, canEdit }: { checklist: Checklist; m: Mutations; canEdit: boolean }) {
  const t = useT()
  const total = checklist.items.length
  const done = checklist.items.filter((i) => i.done).length
  const pct = total ? Math.round((done / total) * 100) : 0
  const completedNow = useChangedSinceMount(pct === 100)
  const [renaming, setRenaming] = useState(false)
  const [title, setTitle] = useState(checklist.title)
  const [adding, setAdding] = useState(false)
  const items = checklist.items
  const updateItem = m.updateItem.mutate
  const itemsRef = useRef(items)
  useEffect(() => {
    itemsRef.current = items
  })

  // Reorder items inside this checklist.
  useEffect(
    () =>
      monitorForElements({
        canMonitor: ({ source }) => source.data.type === 'checklist-item' && source.data.checklistId === checklist.id,
        onDrop: ({ source, location }) => {
          const target = location.current.dropTargets[0]
          if (!target || target.data.type !== 'checklist-item') return
          const list = itemsRef.current
          const moving = list.find((i) => i.id === source.data.itemId)
          if (!moving || target.data.itemId === moving.id) return
          const rest = list.filter((i) => i.id !== moving.id)
          const idx = rest.findIndex((i) => i.id === target.data.itemId)
          if (idx < 0) return
          const edge = extractClosestEdge(target.data)
          const position = keyAtIndex(rest, edge === 'bottom' ? idx + 1 : idx)
          updateItem({ item: moving, patch: { position } })
        },
      }),
    [checklist.id, updateItem],
  )

  return (
    <section>
      <div className="mb-2 flex items-center gap-2">
        <CheckSquare size={18} className="shrink-0 text-muted" />
        {renaming ? (
          <input
            autoFocus
            className={inputClass}
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => {
              setRenaming(false)
              if (title.trim() && title.trim() !== checklist.title) m.renameChecklist.mutate({ id: checklist.id, title: title.trim() })
              else setTitle(checklist.title)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            }}
          />
        ) : !canEdit ? (
          <h3 className="min-w-0 flex-1 truncate text-[15px] font-semibold">{checklist.title}</h3>
        ) : (
          <h3 className="min-w-0 flex-1">
            <button type="button" className="max-w-full truncate text-left text-[15px] font-semibold" onClick={() => {
              setTitle(checklist.title)
              setRenaming(true)
            }}>
              {checklist.title}
            </button>
          </h3>
        )}
        {canEdit ? (
          <Confirm
            title={t.checklist.deleteTitle}
            description={t.checklist.deleteText(checklist.title)}
            confirmLabel={t.checklist.deleteConfirm}
            onConfirm={() => m.deleteChecklist.mutate(checklist.id)}
            trigger={
              <Button size="sm" variant="ghost">
                {t.common.delete}
              </Button>
            }
          />
        ) : null}
      </div>
      <div className="mb-2 flex items-center gap-2.5 pl-0.5">
        <span className={`w-9 font-mono text-xs tabular-nums transition-colors duration-(--dur-base) ${pct === 100 ? 'text-success' : 'text-muted'}`}>{pct}%</span>
        <div
          className={`h-1.5 flex-1 overflow-hidden rounded-full bg-hover ${pct === 100 && completedNow ? 'anim-done' : ''}`}
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className={`h-full rounded-full transition-[width,background-color] duration-(--dur-slow) ease-(--ease-out) ${pct === 100 ? 'bg-success' : 'bg-accent'}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
      <ul>
        {items.map((item) => (
          <ItemRow key={item.id} item={item} m={m} canEdit={canEdit} />
        ))}
      </ul>
      {!canEdit ? null : adding ? (
        <AddItem checklist={checklist} m={m} onClose={() => setAdding(false)} />
      ) : (
        <Button size="sm" className="mt-1 ml-8" onClick={() => setAdding(true)}>
          {t.checklist.addItem}
        </Button>
      )}
    </section>
  )
}

function ItemRow({ item, m, canEdit }: { item: ChecklistItem; m: Mutations; canEdit: boolean }) {
  const t = useT()
  const ref = useRef<HTMLLIElement>(null)
  const handleRef = useRef<HTMLSpanElement>(null)
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(item.text)
  const [edge, setEdge] = useState<Edge | null>(null)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    const el = ref.current
    const handle = handleRef.current
    if (!canEdit || !el || !handle) return
    const data = { type: 'checklist-item', itemId: item.id, checklistId: item.checklist_id }
    return combine(
      draggable({
        element: el,
        dragHandle: handle,
        getInitialData: () => data,
        onDragStart: () => setDragging(true),
        onDrop: () => setDragging(false),
      }),
      dropTargetForElements({
        element: el,
        canDrop: ({ source }) => source.data.type === 'checklist-item' && source.data.checklistId === item.checklist_id,
        getData: ({ input }) => attachClosestEdge(data, { element: el, input, allowedEdges: ['top', 'bottom'] }),
        onDrag: ({ self, source }) => setEdge(source.data.itemId === item.id ? null : extractClosestEdge(self.data)),
        onDragLeave: () => setEdge(null),
        onDrop: () => setEdge(null),
      }),
    )
  }, [item.id, item.checklist_id, canEdit])

  const toggled = useChangedSinceMount(item.done)

  const save = () => {
    setEditing(false)
    const t = text.trim()
    if (t && t !== item.text) m.updateItem.mutate({ item, patch: { text: t } })
    else setText(item.text)
  }

  return (
    <li ref={ref} className={`group relative flex items-start gap-1 rounded-lg py-0.5 ${dragging ? 'opacity-40' : ''}`}>
      {edge === 'top' ? <span className="absolute -top-px right-0 left-8 h-[2px] rounded-full bg-accent" /> : null}
      <span
        ref={handleRef}
        className={`mt-1.5 text-faint opacity-0 ${canEdit ? 'cursor-grab group-hover:opacity-100 active:cursor-grabbing' : ''}`}
        aria-hidden
      >
        <GripVertical size={14} />
      </span>
      <label className={`relative mt-1 flex h-6 w-6 shrink-0 items-center justify-center ${canEdit ? 'cursor-pointer' : ''}`}>
        <input
          type="checkbox"
          checked={item.done}
          disabled={!canEdit}
          onChange={(e) => m.updateItem.mutate({ item, patch: { done: e.target.checked } })}
          className="peer sr-only"
          aria-label={item.text}
        />
        <span
          key={item.done ? 'on' : 'off'}
          aria-hidden
          className={`flex h-4 w-4 items-center justify-center rounded border transition-[background-color,border-color] duration-(--dur-fast) peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-1 peer-focus-visible:ring-offset-surface ${item.done ? `${toggled ? 'anim-check ' : ''}border-accent bg-accent text-white` : 'border-line-strong bg-surface hover:border-muted'}`}
        >
          {item.done ? <Check size={12} strokeWidth={3} /> : null}
        </span>
      </label>
      {editing ? (
        <div className="flex-1 pl-1">
          <textarea
            autoFocus
            rows={2}
            className={textareaClass}
            value={text}
            maxLength={500}
            onChange={(e) => setText(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                save()
              }
              if (e.key === 'Escape') {
                setText(item.text)
                setEditing(false)
              }
            }}
          />
        </div>
      ) : !canEdit ? (
        <p className={`min-w-0 flex-1 px-2 py-1 text-sm break-words ${item.done ? 'text-muted line-through' : ''}`}>{item.text}</p>
      ) : (
        <button
          type="button"
          onClick={() => {
            setText(item.text)
            setEditing(true)
          }}
          className={`min-w-0 flex-1 rounded-md px-2 py-1 text-left text-sm break-words hover:bg-hover ${item.done ? 'text-muted line-through' : ''}`}
        >
          {item.text}
        </button>
      )}
      {!editing && canEdit ? (
        <IconButton label={t.checklist.deleteItem} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => m.deleteItem.mutate(item)}>
          <Trash2 size={14} />
        </IconButton>
      ) : null}
      {edge === 'bottom' ? <span className="absolute right-0 -bottom-px left-8 h-[2px] rounded-full bg-accent" /> : null}
    </li>
  )
}

function AddItem({ checklist, m, onClose }: { checklist: Checklist; m: Mutations; onClose: () => void }) {
  const t = useT()
  const [text, setText] = useState('')
  const submit = () => {
    const t = text.trim()
    if (!t) return
    m.addItem.mutate({ checklist, text: t })
    setText('')
  }
  return (
    <div className="mt-1 pl-8">
      <textarea
        autoFocus
        rows={2}
        className={textareaClass}
        placeholder={t.checklist.newItem}
        value={text}
        maxLength={500}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            submit()
          }
          if (e.key === 'Escape') onClose()
        }}
      />
      <div className="mt-2 flex gap-1">
        <Button size="sm" variant="primary" onClick={submit}>
          {t.checklist.add}
        </Button>
        <IconButton label={t.common.cancel} onClick={onClose}>
          <X size={16} />
        </IconButton>
      </div>
    </div>
  )
}
