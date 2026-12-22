import { tr } from '../../i18n'
import type { AppNotification } from '../../lib/types'

/** First line of a notification ("Kyros mencionou você", "Vence em 3 h"...). */
export function notificationText(n: AppNotification, now: number): string {
  const t = tr().notifications
  const who = n.actor?.display_name ?? tr().common.formerMember
  switch (n.type) {
    case 'mention':
      return t.mention(who)
    case 'comment':
      return t.comment(who)
    case 'assigned':
      return t.assigned(who)
    case 'function_task':
      return t.functionTask(n.fn?.name ?? null)
    case 'due_soon': {
      if (!n.due_at) return t.dueSoon(24)
      const hours = (new Date(n.due_at).getTime() - now) / 3_600_000
      // The deadline passed since the reminder was sent.
      if (hours <= 0) return t.overdue
      return t.dueSoon(hours < 1 ? 0 : Math.round(hours))
    }
    case 'overdue':
      return t.overdue
  }
}
