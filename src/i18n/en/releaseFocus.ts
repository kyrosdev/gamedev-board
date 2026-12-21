import type { releaseFocusNs as Pt } from '../pt/releaseFocus'

export const releaseFocusNs: typeof Pt = {
  releaseFocus: {
    title: 'Update focus',
    trigger: (name: string) => `Update: ${name}`,
    chipTitle: (name: string) => `Focused on update ${name}. Click to change (u).`,
    triggerTitle: 'Choose the focused update (u)',
    clear: 'Clear focus',
    count: (shown: number, total: number) => `${shown} of ${total}`,
    countLabel: (shown: number, total: number) => `${shown} of ${total} cards visible`,
    noOpen: 'No open updates.',
    manage: 'Manage updates',
    outside: 'Cards outside the focus',
    hide: 'Hide',
    dim: 'Dim',
    hintActive: 'Every board in this workspace shows only the focused cards.',
    hintDim: 'Boards in this workspace highlight the focused cards and dim the rest.',
    mine: 'Only my cards',
    shortcutFocus: 'Choose the focused update',
    shortcutMine: 'Toggle only my cards',
    shortcutMyTasks: 'Go to My tasks',
  },
}
