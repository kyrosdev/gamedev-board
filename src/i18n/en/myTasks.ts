import type { myTasksNs as Pt } from '../pt/myTasks'

export const myTasksNs: typeof Pt = {
  myTasks: {
    title: 'My tasks',
    openCount: (n: number) => (n === 0 ? 'Nothing open' : n === 1 ? '1 open card' : `${n} open cards`),
    openBadge: (n: number) => `${n} open`,
    groups: {
      overdue: 'Overdue',
      today: 'Today',
      week: 'This week',
      later: 'Later',
      none: 'No date',
      done: 'Done in the last 7 days',
    },
    workspace: 'Workspace',
    allWorkspaces: 'All workspaces',
    clearFilters: 'Clear filters',
    markDone: 'Mark due date complete',
    markUndone: 'Mark due date incomplete',
    dueDoneLabel: (title: string) => `Due date complete: ${title}`,
    doneInList: (list: string) => `Done: it is in the ${list} list`,
    doneAgo: (when: string) => `done ${when}`,
    emptyTitle: 'No cards with you',
    emptyBody: 'When someone adds you as a member of a card, it shows up here, from all your workspaces.',
    allClearTitle: 'All caught up',
    allClearBody: 'No open cards with you.',
    filteredTitle: 'Nothing with these filters',
    filteredBody: 'Pick another workspace or update, or clear the filters.',
  },
}
