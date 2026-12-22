import type { teamsForNs as Pt } from '../pt/teamsFor'

export const teamsForNs: typeof Pt = {
  teamsFor: {
    label: 'For',
    nobody: 'Nobody',
    change: 'Change who it is for',
    title: (fn: string) => `For: ${fn}`,
    hint: 'People with this function see the card in My tasks until someone takes it.',
    sectionTitle: 'For your function',
    sectionHint: 'Cards for your functions that nobody has taken yet.',
    take: 'Take task',
    taking: 'Taking...',
    taken: (title: string) => `You took "${title}"`,
  },
}
