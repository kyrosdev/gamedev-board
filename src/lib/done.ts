import { dueState, type DueState } from './dates'

// What counts as done. One rule for the whole app (mirrors
// private.card_is_done in the releases migration):
//   a card is done when its list is a done list OR its due date is marked done.

export function isCardDone(card: { due_done: boolean }, list: { is_done: boolean } | null | undefined): boolean {
  return card.due_done || !!list?.is_done
}

/** Done rule for cards on a board, where lists come from useLists(boardId). */
export function makeIsDone(lists: { id: string; is_done: boolean }[] | undefined) {
  const done = new Set((lists ?? []).filter((l) => l.is_done).map((l) => l.id))
  return (card: { due_done: boolean; list_id: string }) => card.due_done || done.has(card.list_id)
}

/**
 * Due badge state with the done rule: 'done' for a done card that has a due
 * date (so a card in a done list is never shown as overdue), otherwise dueState.
 * Use it instead of dueState wherever a card's due state is shown or filtered.
 */
export function doneDueState(
  card: { due_at: string | null; due_done: boolean },
  listDone: boolean,
  now = Date.now(),
): DueState | null {
  if (!card.due_at) return null
  return card.due_done || listDone ? 'done' : dueState(card, now)
}

/** done/total of cards that carry their list (update page, My tasks). */
export function doneCount(cards: { due_done: boolean; list: { is_done: boolean } | null }[]): { done: number; total: number } {
  let done = 0
  for (const c of cards) if (isCardDone(c, c.list)) done++
  return { done, total: cards.length }
}
