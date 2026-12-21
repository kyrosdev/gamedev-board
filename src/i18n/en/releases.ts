import type { releasesNs as Pt } from '../pt/releases'

export const releasesNs: typeof Pt = {
  releases: {
    update: 'Update',
    updates: 'Updates',
    status: {
      planning: 'Planning',
      in_progress: 'In progress',
      testing: 'Testing',
      released: 'Released',
      archived: 'Archived',
    },
    none: 'No update',
    backlog: 'No update (backlog)',
    all: 'All',
    doneList: 'Done list',
  },
}
