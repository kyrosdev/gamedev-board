// Strings for the one-click "Concluir" (complete a card).
// English mirror in ../en/complete.ts (same shape, checked by the compiler).
export const completeNs = {
  complete: {
    action: 'Concluir',
    /** Icon button on a pending card (update page). */
    actionLabel: (title: string) => `Concluir: ${title}`,
    done: 'Cartão concluído',
    undo: 'Desfazer',
    /** Undo after someone else moved or archived the card. */
    undoStale: 'O cartão mudou de lugar depois disso, então nada foi desfeito',
    alreadyDone: 'Esse cartão já está concluído',
    gone: 'Esse cartão não existe mais ou foi arquivado',
    noLists: 'Esse quadro ainda não tem listas',
    pickTitle: 'Escolher a lista de concluídos',
    pickText: 'Esse quadro ainda não tem uma lista de concluídos. Escolha qual lista vai ser ela.',
    pickLabel: 'Lista de concluídos',
    pickNote: 'Os cartões que já estão nessa lista também passam a contar como concluídos.',
    confirm: 'Marcar e concluir',
  },
}
