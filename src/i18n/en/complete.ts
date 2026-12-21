import type { completeNs as Pt } from '../pt/complete'

export const completeNs: typeof Pt = {
  complete: {
    action: 'Complete',
    actionLabel: (title: string) => `Complete: ${title}`,
    done: 'Card completed',
    undo: 'Undo',
    undoStale: 'The card moved since then, so nothing was undone',
    alreadyDone: 'This card is already done',
    gone: 'This card no longer exists or was archived',
    noLists: 'This board has no lists yet',
    pickTitle: 'Choose the done list',
    pickText: 'This board has no done list yet. Pick the list that will be it.',
    pickLabel: 'Done list',
    pickNote: 'Cards already in that list will also count as done.',
    confirm: 'Mark and complete',
  },
}
