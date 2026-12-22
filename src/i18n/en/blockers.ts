import type { blockersNs as Pt } from '../pt/blockers'

export const blockersNs: typeof Pt = {
  blockers: {
    title: 'Dependencies',
    blockedBy: 'Blocked by',
    blocks: 'Blocks',
    waiting: (n: number) => (n === 1 ? 'Waiting for 1 card' : `Waiting for ${n} cards`),
    empty: 'This card does not wait for any other card.',
    add: 'Add',
    done: 'Done',
    open: 'Open',
    archived: 'Archived',
    remove: (title: string) => `Remove "${title}"`,
    pickerTitle: 'Blocked by',
    search: 'Search cards by title',
    noResults: 'No cards found.',
    tileTitle: (n: number) => (n === 1 ? 'Blocked by 1 card' : `Blocked by ${n} cards`),
    errors: {
      blocker_cycle: 'Not possible: that card already waits for this one (cycle).',
      blocker_other_workspace: 'The card is in another workspace.',
      blocker_limit: 'A card can wait for at most 20 cards.',
    },
  },
}
