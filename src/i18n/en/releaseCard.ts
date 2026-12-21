import type { releaseCardNs as Pt } from '../pt/releaseCard'

export const releaseCardNs: typeof Pt = {
  releaseCard: {
    noOpen: 'No open updates.',
    manage: 'Manage updates',
    chipTitle: (update: string) => `Update: ${update}`,
    composerTo: 'Goes into update',
    hiddenByFocus: (n: number) => (n === 1 ? '1 card outside the focus' : `${n} cards outside the focus`),
    hiddenByBoth: (n: number) => (n === 1 ? '1 card hidden by the filter or focus' : `${n} cards hidden by the filter or focus`),
    markDone: 'Mark as done list',
    unmarkDone: 'Unmark done list',
    activitySet: (card: string, to: string) => `added ${card} to update ${to}`,
    activityMoved: (card: string, from: string, to: string) => `moved ${card} from update ${from} to ${to}`,
    activityRemoved: (card: string, from: string) => `removed ${card} from update ${from}`,
  },
}
