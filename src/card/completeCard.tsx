import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { MutationObserver, useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query'
import { toast } from 'sonner'
import { CircleCheck } from 'lucide-react'
import { patchCardCaches } from '../api/board'
import { toggleListDoneOptions } from '../api/releases'
import { Button } from '../components/ui/Button'
import { Modal } from '../components/ui/Modal'
import { tr, useT } from '../i18n'
import { toastError } from '../lib/errors'
import { qk } from '../lib/keys'
import { byPosition, keyBetween } from '../lib/position'
import { sb, unwrap } from '../lib/supabase'
import type { List } from '../lib/types'

// One-click "Concluir": moves a card to the bottom of its board's done list
// (lib/done.ts: a card in a done list is done). When the board has no done list
// yet, a dialog asks which list becomes it. requestCompleteCard works from
// anywhere; <CompleteCardHost /> (mounted once in App.tsx) renders the dialog.
// The whole flow runs here, outside React, with awaited calls: closing the card
// modal or leaving the page halfway does not lose the move, the toast or the undo.
// Callers hide the action from viewers (useCanEdit); the database refuses them anyway.

export interface CompleteTarget {
  id: string
  board_id: string
  list_id: string
  title: string
}

interface CardSpot {
  list_id: string
  position: string
  done_at: string | null
}

interface Picking {
  card: CompleteTarget
  lists: List[]
  /** List the card is in now (the dialog preselects another one when it can). */
  currentListId: string
  /** Chosen list id, or null when the dialog closes without a choice. */
  resolve: (listId: string | null) => void
}

// Module store: the dialog state and the query client of the mounted host.
let picking: Picking | null = null
let client: QueryClient | null = null
const listeners = new Set<() => void>()
/** Cards with a completion (or its undo) running, dialog included: a second click does nothing. */
const inFlight = new Set<string>()

function setPicking(next: Picking | null) {
  const prev = picking
  picking = next
  listeners.forEach((l) => l())
  // A replaced or closed dialog answers "no choice" (a second resolve is ignored).
  if (prev && prev !== next) prev.resolve(null)
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

/**
 * Completes a card: moves it to the board's done list, or first asks which list
 * becomes the done list. Resolves true once the card is done (false when
 * cancelled, refused or failed; errors already showed a toast).
 */
// eslint-disable-next-line react-refresh/only-export-components
export async function requestCompleteCard(card: CompleteTarget): Promise<boolean> {
  const qc = client
  if (!qc || inFlight.has(card.id)) return false
  inFlight.add(card.id)
  try {
    const [listRows, cardRow] = await Promise.all([
      sb().from('lists').select('*').eq('board_id', card.board_id).is('archived_at', null),
      sb().from('cards').select('list_id, position, done_at, archived_at').eq('id', card.id).maybeSingle(),
    ])
    const lists = (unwrap(listRows) as List[]).sort(byPosition)
    const row = unwrap(cardRow) as (CardSpot & { archived_at: string | null }) | null
    const t = tr().complete
    if (!row || row.archived_at) {
      toast.info(t.gone)
      return false
    }
    if (!lists.length) {
      toast.info(t.noLists)
      return false
    }
    if (lists.find((l) => l.id === row.list_id)?.is_done) {
      toast.info(t.alreadyDone)
      return false
    }
    const from: CardSpot = { list_id: row.list_id, position: row.position, done_at: row.done_at }
    const doneList = lists.find((l) => l.is_done)
    if (doneList) return await completeInto(qc, card, from, doneList, lists, null)

    // No done list yet: the dialog picks one, then it is marked and the card goes there.
    const chosenId = await new Promise<string | null>((resolve) =>
      setPicking({ card, lists, currentListId: row.list_id, resolve }),
    )
    const chosen = lists.find((l) => l.id === chosenId)
    if (!chosen) return false
    if (!(await setListDone(qc, card.board_id, chosen.id, true))) return false
    const marked = { ...chosen, is_done: true }
    const ok = await completeInto(
      qc,
      card,
      from,
      marked,
      lists.map((l) => (l.id === chosen.id ? marked : l)),
      chosen.id,
    )
    // The card could not move: the list does not stay a done list on its own.
    if (!ok) await setListDone(qc, card.board_id, chosen.id, false)
    return ok
  } catch (err) {
    toastError(err)
    return false
  } finally {
    inFlight.delete(card.id)
  }
}

/**
 * Moves the card to the bottom of `target` (no move when it is already there:
 * its list just became the done list) and offers an undo. `markedListId` is the
 * list this completion marked as done, which the undo unmarks.
 */
async function completeInto(
  qc: QueryClient,
  card: CompleteTarget,
  from: CardSpot,
  target: List,
  lists: List[],
  markedListId: string | null,
): Promise<boolean> {
  const moves = target.id !== from.list_id
  if (moves) {
    const position = await bottomOf(target.id)
    const ok = await moveCard(qc, card, { list_id: target.id, position, done_at: from.done_at ?? new Date().toISOString() }, target)
    if (!ok) return false
  }
  const t = tr().complete
  const origin = lists.find((l) => l.id === from.list_id)
  const canUndo = moves ? !!origin : !!markedListId
  toast.success(t.done, {
    description: card.title,
    action: canUndo
      ? { label: t.undo, onClick: () => void undoComplete(qc, card, from, origin, target.id, markedListId) }
      : undefined,
  })
  return true
}

/**
 * Undo: only when the card is still where the completion put it (someone may
 * have moved it since). Moves it back to its old spot, then unmarks the list
 * the completion marked as done.
 */
async function undoComplete(
  qc: QueryClient,
  card: CompleteTarget,
  from: CardSpot,
  origin: List | undefined,
  doneListId: string,
  markedListId: string | null,
) {
  if (inFlight.has(card.id)) return
  inFlight.add(card.id)
  try {
    const row = unwrap(
      await sb().from('cards').select('list_id, archived_at').eq('id', card.id).maybeSingle(),
    ) as { list_id: string; archived_at: string | null } | null
    if (!row || row.archived_at || row.list_id !== doneListId) {
      toast.info(tr().complete.undoStale)
      return
    }
    if (doneListId !== from.list_id) {
      if (!origin || !(await moveCard(qc, card, from, origin))) return
    }
    if (markedListId) await setListDone(qc, card.board_id, markedListId, false)
  } catch (err) {
    toastError(err)
  } finally {
    inFlight.delete(card.id)
  }
}

/**
 * Marks (or unmarks) a done list with useToggleListDone's options (optimistic,
 * rollback, refetch), run outside React. Returns success; failures already
 * showed a toast (the mutation cache shows it).
 */
async function setListDone(qc: QueryClient, boardId: string, listId: string, isDone: boolean): Promise<boolean> {
  try {
    await new MutationObserver(qc, toggleListDoneOptions(qc, boardId)).mutate({ listId, isDone })
    return true
  } catch {
    return false
  }
}

/** Position after the last open card of a list (positions use "C" collation, like byPosition). */
async function bottomOf(listId: string): Promise<string> {
  const last = unwrap(
    await sb()
      .from('cards')
      .select('position')
      .eq('list_id', listId)
      .is('archived_at', null)
      .order('position', { ascending: false })
      .limit(1),
  ) as { position: string }[]
  return keyBetween(last[0]?.position ?? null, null)
}

/**
 * Optimistic move in the board, update page and My tasks caches, then the
 * database write. Rolls back and shows a toast on error. Returns success.
 * `spot.done_at` only feeds the caches: the database trigger sets the real one.
 */
async function moveCard(qc: QueryClient, card: CompleteTarget, spot: CardSpot, list: List): Promise<boolean> {
  const rollbackBoard = await patchCardCaches(qc, card.board_id, card.id, spot)
  const rollbackLists = await patchListedCards(qc, card.id, spot, list)
  try {
    // RLS refuses a viewer's update with 0 rows and no error: treat that as forbidden.
    const rows = unwrap(
      await sb().from('cards').update({ list_id: spot.list_id, position: spot.position }).eq('id', card.id).select('id'),
    )
    if (!rows.length) throw new Error(tr().errors.forbidden)
    return true
  } catch (err) {
    rollbackBoard()
    rollbackLists()
    toastError(err)
    return false
  } finally {
    qc.invalidateQueries({ queryKey: qk.board(card.board_id) })
    qc.invalidateQueries({ queryKey: qk.allReleasePages })
    qc.invalidateQueries({ queryKey: qk.myTasks })
  }
}

type ListedCard = { id: string; list_id: string; position: string; done_at: string | null; list: Partial<List> | null }

/** Patches the card in every update page and My tasks cache (cards that carry their list). */
async function patchListedCards(qc: QueryClient, cardId: string, spot: CardSpot, list: List): Promise<() => void> {
  const filters: { queryKey: QueryKey }[] = [{ queryKey: qk.allReleasePages }, { queryKey: qk.myTasks }]
  await Promise.all(filters.map((f) => qc.cancelQueries(f)))
  const saved: [QueryKey, unknown][] = filters.flatMap((f) => qc.getQueriesData(f))
  for (const [key, data] of saved) {
    const d = data as { cards?: unknown } | undefined
    if (!d || !Array.isArray(d.cards) || !(d.cards as ListedCard[]).some((c) => c.id === cardId)) continue
    qc.setQueryData(key, {
      ...d,
      cards: (d.cards as ListedCard[]).map((c) =>
        c.id === cardId
          ? {
              ...c,
              ...spot,
              list: c.list
                ? { ...c.list, id: list.id, name: list.name, is_done: list.is_done, ...('position' in c.list ? { position: list.position } : {}) }
                : c.list,
            }
          : c,
      ),
    })
  }
  return () => saved.forEach(([key, data]) => qc.setQueryData(key, data))
}

/** Mount once, for signed-in users: gives requestCompleteCard the query client and renders its dialog. */
export function CompleteCardHost() {
  const qc = useQueryClient()
  const current = useSyncExternalStore(subscribe, () => picking)
  useEffect(() => {
    client = qc
    return () => {
      if (client === qc) client = null
      setPicking(null)
    }
  }, [qc])
  return current ? <PickDoneList key={current.card.id} picking={current} /> : null
}

function PickDoneList({ picking: p }: { picking: Picking }) {
  const t = useT()
  // Preselect the last list (the usual "Done" column), even when the card is already in it:
  // then nothing moves and undo only unmarks the list.
  const [listId, setListId] = useState(() => p.lists[p.lists.length - 1].id)
  const selectedRef = useRef<HTMLInputElement>(null)

  // Hands the choice to requestCompleteCard, which does the work after the dialog closes.
  const finish = (choice: string | null) => {
    p.resolve(choice)
    setPicking(null)
  }

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) finish(null)
      }}
      title={t.complete.pickTitle}
      description={t.complete.pickText}
      initialFocus={selectedRef}
    >
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium text-muted">{t.complete.pickLabel}</legend>
        <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
          {p.lists.map((l) => {
            const on = l.id === listId
            return (
              <label
                key={l.id}
                className={`flex h-9 cursor-pointer items-center gap-2.5 rounded-lg border px-3 text-sm transition-colors duration-(--dur-fast) has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-soft ${on ? 'border-accent bg-accent-soft font-medium' : 'border-line hover:bg-hover'}`}
              >
                <input
                  ref={on ? selectedRef : undefined}
                  type="radio"
                  name="complete-done-list"
                  value={l.id}
                  checked={on}
                  onChange={() => setListId(l.id)}
                  className="size-3.5 accent-accent"
                />
                <span className="min-w-0 flex-1 truncate">{l.name}</span>
                {on ? <CircleCheck size={15} className="shrink-0 text-success" aria-hidden /> : null}
              </label>
            )
          })}
        </div>
      </fieldset>
      <p className="mt-3 text-[13px] text-muted">{t.complete.pickNote}</p>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={() => finish(null)}>
          {t.common.cancel}
        </Button>
        <Button variant="primary" onClick={() => finish(listId)}>
          {t.complete.confirm}
        </Button>
      </div>
    </Modal>
  )
}
