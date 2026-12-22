// Strings for docs/dev-tools-spec.md section 1 ("Bloqueado por"): card modal
// section, picker and the lock badge on card tiles.
// English mirror in ../en/blockers.ts (same shape, checked by the compiler).
export const blockersNs = {
  blockers: {
    /** Section title in the card modal. */
    title: 'Dependências',
    blockedBy: 'Bloqueado por',
    blocks: 'Bloqueia',
    /** Strip on top of the section while some blocker is open. */
    waiting: (n: number) => (n === 1 ? 'Esperando 1 cartão' : `Esperando ${n} cartões`),
    empty: 'Este cartão não espera nenhum outro.',
    add: 'Adicionar',
    done: 'Feito',
    open: 'Aberto',
    archived: 'Arquivado',
    remove: (title: string) => `Remover "${title}"`,
    /** Picker. */
    pickerTitle: 'Bloqueado por',
    search: 'Buscar cartão pelo título',
    noResults: 'Nenhum cartão encontrado.',
    /** Lock badge on a card tile. */
    tileTitle: (n: number) => (n === 1 ? 'Bloqueado por 1 cartão' : `Bloqueado por ${n} cartões`),
    /** Database codes (private.card_blockers_check). */
    errors: {
      blocker_cycle: 'Não dá: esse cartão já espera por este (ciclo).',
      blocker_other_workspace: 'O cartão é de outro workspace.',
      blocker_limit: 'Um cartão pode esperar no máximo 20 cartões.',
    },
  },
}
