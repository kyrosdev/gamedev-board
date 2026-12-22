import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Archive, Circle, CircleCheck, Lock, X } from 'lucide-react'
import { isOpenBlocker, useAddBlocker, useCardBlockers, useRemoveBlocker, useSearchWorkspaceCards } from '../api/blockers'
import { Button, IconButton } from '../components/ui/Button'
import { inputClass } from '../components/ui/fields'
import { Pop } from '../components/ui/Pop'
import { Skeleton } from '../components/ui/States'
import { useT } from '../i18n'
import { errorMessage } from '../lib/errors'
import type { BlockerCard, CardDetail } from '../lib/types'

/**
 * "Dependências" section of the card modal: the cards this one waits for and
 * the cards waiting for it. Hidden while loading and when there is nothing, like
 * Checklists and Attachments: the sidebar "Bloqueado por" button adds the first one.
 */
export function CardBlockers({ card, workspaceId, canEdit }: { card: CardDetail; workspaceId: string; canEdit: boolean }) {
  const t = useT()
  const links = useCardBlockers(card.board_id, card.id)
  const remove = useRemoveBlocker(card.board_id, card.id)
  const sectionRef = useRef<HTMLElement>(null)
  // A removed row unmounts with its button: keep focus on the nearest remove
  // button, or on what follows the section when the last link goes.
  const refocus = useRef<{ index: number; after: HTMLElement | null } | null>(null)
  useEffect(() => {
    const target = refocus.current
    if (!target) return
    refocus.current = null
    const buttons = sectionRef.current?.querySelectorAll<HTMLElement>('[data-blocker-remove]')
    if (buttons?.length) buttons[Math.min(target.index, buttons.length - 1)].focus()
    else if (target.after?.isConnected) target.after.focus()
  }, [links.data])

  if (!links.data) return null
  const { blockedBy, blocks } = links.data
  if (!blockedBy.length && !blocks.length) return null
  const openCount = blockedBy.filter(isOpenBlocker).length

  const removeLink = (e: MouseEvent<HTMLButtonElement>, vars: { cardId: string; blockerId: string; otherBoardId: string }) => {
    const section = sectionRef.current
    const buttons = Array.from(section?.querySelectorAll<HTMLElement>('[data-blocker-remove]') ?? [])
    refocus.current = { index: Math.max(0, buttons.indexOf(e.currentTarget)), after: section ? nextFocusable(section) : null }
    // Errors reach the global toast (App.tsx mutationCache).
    remove.mutate(vars)
  }

  return (
    <section ref={sectionRef}>
      <div className="mb-2 flex items-center gap-2">
        <Lock size={18} className="text-muted" />
        <h3 className="flex-1 text-[15px] font-semibold">{t.blockers.title}</h3>
        {canEdit ? <BlockerPicker card={card} workspaceId={workspaceId} trigger={<Button size="sm">{t.blockers.add}</Button>} /> : null}
      </div>
      <div className="space-y-3 pl-8">
        {openCount ? (
          <p className="flex items-center gap-2 rounded-lg bg-warning-soft px-3 py-1.5 text-sm">
            <Lock size={14} className="shrink-0 text-warning" />
            {t.blockers.waiting(openCount)}
          </p>
        ) : null}
        {blockedBy.length ? (
          <LinkList title={t.blockers.blockedBy}>
            {blockedBy.map((c) => (
              <LinkRow
                key={c.id}
                card={c}
                fromBoardId={card.board_id}
                onRemove={canEdit ? (e) => removeLink(e, { cardId: card.id, blockerId: c.id, otherBoardId: c.board_id }) : undefined}
              />
            ))}
          </LinkList>
        ) : null}
        {blocks.length ? (
          <LinkList title={t.blockers.blocks}>
            {blocks.map((c) => (
              <LinkRow
                key={c.id}
                card={c}
                fromBoardId={card.board_id}
                onRemove={canEdit ? (e) => removeLink(e, { cardId: c.id, blockerId: card.id, otherBoardId: c.board_id }) : undefined}
              />
            ))}
          </LinkList>
        ) : null}
      </div>
    </section>
  )
}

function LinkList({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-muted">{title}</p>
      <ul className="space-y-0.5">{children}</ul>
    </div>
  )
}

function StatusIcon({ card }: { card: BlockerCard }) {
  const t = useT()
  if (card.archived) return <Archive size={16} className="shrink-0 text-faint" aria-label={t.blockers.archived} />
  if (card.done) return <CircleCheck size={16} className="shrink-0 text-success" aria-label={t.blockers.done} />
  return <Circle size={16} className="shrink-0 text-faint" aria-label={t.blockers.open} />
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** First focusable element after `el` (outside it) within the same dialog. */
function nextFocusable(el: HTMLElement): HTMLElement | null {
  const scope = el.closest('[role="dialog"]') ?? document.body
  for (const node of scope.querySelectorAll<HTMLElement>(FOCUSABLE)) {
    if (!el.contains(node) && el.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) return node
  }
  return null
}

function LinkRow({ card, fromBoardId, onRemove }: { card: BlockerCard; fromBoardId: string; onRemove?: (e: MouseEvent<HTMLButtonElement>) => void }) {
  const t = useT()
  const closed = !isOpenBlocker(card)
  return (
    <li className="flex min-h-8 items-center gap-2 rounded-lg pl-1.5 transition-colors duration-(--dur-fast) hover:bg-hover/60">
      <StatusIcon card={card} />
      <Link
        to={`/b/${card.board_id}/c/${card.id}`}
        className={`min-w-0 flex-1 truncate py-1 text-sm hover:underline focus-visible:underline focus-visible:outline-none ${closed ? 'text-muted' : ''}`}
      >
        {card.title}
      </Link>
      {card.board_id !== fromBoardId && card.board_name ? (
        <span className="max-w-32 shrink-0 truncate text-xs text-muted">{card.board_name}</span>
      ) : null}
      {onRemove ? (
        <IconButton label={t.blockers.remove(card.title)} onClick={onRemove} data-blocker-remove="">
          <X size={14} />
        </IconButton>
      ) : (
        <span className="w-1" />
      )}
    </li>
  )
}

/** "Bloqueado por" picker: search the workspace's cards; Enter or a click adds the card as a blocker. */
export function BlockerPicker({ card, workspaceId, trigger }: { card: CardDetail; workspaceId: string; trigger: ReactNode }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <Pop title={t.blockers.pickerTitle} trigger={trigger} open={open} onOpenChange={setOpen} width="w-80">
      <PickerBody card={card} workspaceId={workspaceId} onDone={() => setOpen(false)} />
    </Pop>
  )
}

// Mounted only while the popover is open: the search runs then, and closing resets it.
function PickerBody({ card, workspaceId, onDone }: { card: CardDetail; workspaceId: string; onDone: () => void }) {
  const t = useT()
  const listId = useId()
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const id = setTimeout(() => setQuery(text), 200)
    return () => clearTimeout(id)
  }, [text])

  const links = useCardBlockers(card.board_id, card.id)
  const exclude = [card.id, ...(links.data?.blockedBy ?? []).map((c) => c.id), ...(links.data?.blocks ?? []).map((c) => c.id)]
  const search = useSearchWorkspaceCards(workspaceId, query, exclude)
  const add = useAddBlocker(card.board_id, card.id)
  const results = search.data ?? []
  const current = Math.min(active, results.length - 1)

  const pick = (c: BlockerCard) => {
    if (add.isPending) return
    setError(null)
    add.mutate(c, { onSuccess: onDone, onError: (e) => setError(errorMessage(e)) })
  }

  return (
    <div>
      <input
        autoFocus
        data-autofocus
        className={inputClass}
        value={text}
        placeholder={t.blockers.search}
        aria-label={t.blockers.search}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={results.length > 0}
        aria-controls={listId}
        aria-activedescendant={results[current] ? `${listId}-${current}` : undefined}
        onChange={(e) => {
          setText(e.target.value)
          setActive(0)
          setError(null)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            if (!results.length) return
            const step = e.key === 'ArrowDown' ? 1 : -1
            setActive((current + step + results.length) % results.length)
          } else if (e.key === 'Enter') {
            e.preventDefault()
            // Still debouncing: the list is for the previous text. Search now and wait for the next Enter.
            if (text.trim() !== query.trim()) setQuery(text)
            else if (results[current]) pick(results[current])
          }
        }}
      />
      {error ? <p className="mt-2 rounded-lg bg-danger-soft px-2.5 py-1.5 text-[13px] text-danger">{error}</p> : null}
      <div className="mt-2">
        {search.isPending ? (
          <div className="space-y-1.5">
            <Skeleton className="h-9" />
            <Skeleton className="h-9" />
          </div>
        ) : results.length === 0 ? (
          <p className="px-1.5 py-1 text-sm text-muted">{t.blockers.noResults}</p>
        ) : (
          // Same pattern as SearchDialog: focus stays on the input, the options are not tab stops.
          <div id={listId} className="space-y-0.5" role="listbox" aria-label={t.blockers.pickerTitle}>
            {results.map((c, i) => (
              <button
                key={c.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === current}
                tabIndex={-1}
                type="button"
                disabled={add.isPending}
                onClick={() => pick(c)}
                onMouseEnter={() => setActive(i)}
                className={`flex w-full items-start gap-2 rounded-md p-1.5 text-left text-sm transition-colors duration-(--dur-fast) disabled:opacity-60 ${i === current ? 'bg-hover' : ''}`}
              >
                <span className="mt-0.5">
                  <StatusIcon card={c} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 break-words">{c.title}</span>
                  {c.board_id !== card.board_id ? <span className="block truncate text-xs text-muted">{c.board_name}</span> : null}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
