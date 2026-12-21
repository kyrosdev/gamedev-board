import { core } from './core'
import { boardNs } from './board'
import { pagesNs } from './pages'
import { datePickerNs } from './datePicker'
import { releasesNs } from './releases'
import { releaseCardNs } from './releaseCard'
import { releasePagesNs } from './releasePages'
import { releaseFocusNs } from './releaseFocus'
import { myTasksNs } from './myTasks'

export const pt = {
  ...core,
  ...boardNs,
  ...pagesNs,
  ...datePickerNs,
  ...releasesNs,
  ...releaseCardNs,
  ...releasePagesNs,
  ...releaseFocusNs,
  ...myTasksNs,
}
