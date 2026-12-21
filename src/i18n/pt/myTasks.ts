// Strings for the My tasks page and nav item.
// English mirror in ../en/myTasks.ts (same shape, checked by the compiler).
export const myTasksNs = {
  myTasks: {
    title: 'Minhas tarefas',
    openCount: (n: number) => (n === 0 ? 'Nada em aberto' : n === 1 ? '1 cartão em aberto' : `${n} cartões em aberto`),
    /** Sidebar badge, read by screen readers. */
    openBadge: (n: number) => (n === 1 ? '1 em aberto' : `${n} em aberto`),
    groups: {
      overdue: 'Atrasados',
      today: 'Hoje',
      week: 'Esta semana',
      later: 'Depois',
      none: 'Sem data',
      done: 'Concluídos nos últimos 7 dias',
    },
    workspace: 'Workspace',
    allWorkspaces: 'Todos os workspaces',
    clearFilters: 'Limpar filtros',
    markDone: 'Marcar entrega como concluída',
    markUndone: 'Desmarcar entrega concluída',
    /** Accessible name of the row checkbox (aria-checked carries the state). */
    dueDoneLabel: (title: string) => `Entrega concluída: ${title}`,
    doneInList: (list: string) => `Concluído: está na lista ${list}`,
    doneAgo: (when: string) => `concluído ${when}`,
    emptyTitle: 'Nenhum cartão com você',
    emptyBody: 'Quando alguém te colocar como membro de um cartão, ele aparece aqui, de todos os seus workspaces.',
    allClearTitle: 'Tudo em dia',
    allClearBody: 'Nenhum cartão em aberto com você.',
    filteredTitle: 'Nada com esses filtros',
    filteredBody: 'Troque o workspace ou o update, ou limpe os filtros.',
  },
}
