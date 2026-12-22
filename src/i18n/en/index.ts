import type { pt } from '../pt'
import { core } from './core'
import { boardNs } from './board'
import { pagesNs } from './pages'
import { datePickerNs } from './datePicker'
import { releasesNs } from './releases'
import { releaseCardNs } from './releaseCard'
import { releasePagesNs } from './releasePages'
import { releaseFocusNs } from './releaseFocus'
import { myTasksNs } from './myTasks'
import { ctxBoardsNs } from './ctxBoards'
import { ctxCardsNs } from './ctxCards'
import { ctxNavNs } from './ctxNav'
import { completeNs } from './complete'
import { teamsNs } from './teams'
import { teamsAdminNs } from './teamsAdmin'
import { teamsCardNs } from './teamsCard'
import { teamsTasksNs } from './teamsTasks'
import { teamsForNs } from './teamsFor'
import { notificationsNs } from './notifications'
import { blockersNs } from './blockers'
import { templatesNs } from './templates'
import { discordNs } from './discord'

export const en: typeof pt = {
  ...core,
  ...boardNs,
  ...pagesNs,
  ...datePickerNs,
  ...releasesNs,
  ...releaseCardNs,
  ...releasePagesNs,
  ...releaseFocusNs,
  ...myTasksNs,
  ...ctxBoardsNs,
  ...ctxCardsNs,
  ...ctxNavNs,
  ...completeNs,
  ...teamsNs,
  ...teamsAdminNs,
  ...teamsCardNs,
  ...teamsTasksNs,
  ...teamsForNs,
  ...notificationsNs,
  ...blockersNs,
  ...templatesNs,
  ...discordNs,
}
