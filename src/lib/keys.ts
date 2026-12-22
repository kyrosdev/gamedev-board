// Query keys. Everything for one board lives under ['b', boardId] so a single
// invalidation (realtime or after a mutation) refreshes the whole board.
export const qk = {
  workspaces: ['workspaces'] as const,
  workspace: (id: string) => ['ws', id] as const,
  members: (wsId: string) => ['ws', wsId, 'members'] as const,
  directory: (wsId: string) => ['directory', wsId] as const,
  adminUsers: ['admin', 'users'] as const,
  adminMemberships: ['admin', 'memberships'] as const,
  allWorkspaces: ['admin', 'workspaces'] as const,
  boards: (wsId: string) => ['ws', wsId, 'boards'] as const,
  stars: ['stars'] as const,
  profile: (userId: string) => ['profile', userId] as const,
  board: (boardId: string) => ['b', boardId] as const,
  boardRow: (boardId: string) => ['b', boardId, 'row'] as const,
  lists: (boardId: string) => ['b', boardId, 'lists'] as const,
  archivedLists: (boardId: string) => ['b', boardId, 'archived-lists'] as const,
  cards: (boardId: string) => ['b', boardId, 'cards'] as const,
  archivedCards: (boardId: string) => ['b', boardId, 'archived-cards'] as const,
  labels: (boardId: string) => ['b', boardId, 'labels'] as const,
  activity: (boardId: string) => ['b', boardId, 'activity'] as const,
  card: (boardId: string, cardId: string) => ['b', boardId, 'card', cardId] as const,
  signedUrl: (path: string) => ['signed-url', path] as const,
  // Game updates (releases). The workspace's list sits under ['ws', wsId] on
  // purpose: every workspace:<id> listener (BoardPage, WorkspacePage) already
  // invalidates that prefix, so renames and recolors reach chips and focus
  // selectors without an extra hook. Everything for one update page lives
  // under ['r', releaseId]; My tasks under ['me'].
  releases: (wsId: string) => ['ws', wsId, 'releases'] as const,
  // Card templates: under ['ws', wsId] for the same reason as releases.
  templates: (wsId: string) => ['ws', wsId, 'templates'] as const,
  release: (releaseId: string) => ['r', releaseId] as const,
  releaseCards: (releaseId: string) => ['r', releaseId, 'cards'] as const,
  allReleasePages: ['r'] as const,
  me: ['me'] as const,
  myTasks: ['me', 'cards'] as const,
  // "Para a sua função": open cards meant for one of my functions, nobody on
  // them yet. Under qk.myTasks on purpose: everything that refreshes My tasks
  // (card edits, live events, the done flow) refreshes this too.
  functionTasks: ['me', 'cards', 'function'] as const,
  // Areas, team functions and who has which function (site-wide, small).
  // Invalidate ['teams'] to refresh all three.
  teams: ['teams'] as const,
  areas: ['teams', 'areas'] as const,
  teamFunctions: ['teams', 'functions'] as const,
  profileFunctions: ['teams', 'profile-functions'] as const,
  // My inbox. Invalidate ['notifications'] to refresh the list and the count.
  notifications: ['notifications'] as const,
  notificationList: ['notifications', 'list'] as const,
  notificationUnread: ['notifications', 'unread'] as const,
}
