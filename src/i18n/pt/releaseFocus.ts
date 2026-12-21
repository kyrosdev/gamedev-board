// Game update strings for the update focus selector, board filters, hotkeys.
// English mirror in ../en/releaseFocus.ts (same shape, checked by the compiler).
export const releaseFocusNs = {
  releaseFocus: {
    /** Title of the focus selector popover. */
    title: 'Foco no update',
    /** Selector trigger: "Update: Todos". */
    trigger: (name: string) => `Update: ${name}`,
    /** Tooltip of the focus chip. */
    chipTitle: (name: string) => `Foco no update ${name}. Clique para trocar (u).`,
    /** Tooltip of the selector button, with its hotkey. */
    triggerTitle: 'Escolher o update em foco (u)',
    clear: 'Limpar foco',
    /** Visible of total open cards on the board. */
    count: (shown: number, total: number) => `${shown} de ${total}`,
    countLabel: (shown: number, total: number) => `${shown} de ${total} cartões visíveis`,
    noOpen: 'Nenhum update aberto.',
    manage: 'Gerenciar updates',
    outside: 'Cartões fora do foco',
    hide: 'Esconder',
    dim: 'Esmaecer',
    /** Workspace page hint under the selector, while a focus is active. */
    hintActive: 'Todos os quadros deste workspace mostram só os cartões em foco.',
    /** Workspace page hint in dim mode. */
    hintDim: 'Os quadros deste workspace destacam os cartões em foco e esmaecem o resto.',
    /** Filter popover: "only my cards" row (hotkey q). */
    mine: 'Só meus cartões',
    shortcutFocus: 'Escolher o update em foco',
    shortcutMine: 'Ligar ou desligar só meus cartões',
    shortcutMyTasks: 'Ir para Minhas tarefas',
  },
}
