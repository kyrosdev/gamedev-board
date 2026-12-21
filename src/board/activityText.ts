import { tr } from '../i18n'
import { formatDateTime } from '../lib/dates'
import type { Activity } from '../lib/types'

/** Sentence after the actor's name. `inCard` drops the card title (shown inside the card already). */
export function activityText(a: Activity, inCard: boolean): string {
  const t = tr().activity
  const rc = tr().releaseCard
  const d = a.data as Record<string, string | null | undefined>
  const c = inCard ? t.thisCard : `"${d.title ?? t.card}"`
  switch (a.type) {
    case 'card_created':
      return inCard ? t.created(d.list ?? t.aList) : t.added(c, d.list ?? t.aList)
    case 'card_moved':
      return d.from_board
        ? t.movedBoard(c, d.from_board, d.to_list ?? t.otherList)
        : t.moved(c, d.from_list ?? '?', d.to_list ?? '?')
    case 'card_archived':
      return t.archived(c)
    case 'card_restored':
      return t.restored(c)
    case 'due_changed':
      return d.due_at ? t.dueSet(c, formatDateTime(d.due_at)) : t.dueRemoved(c)
    case 'member_added':
      return t.memberAdded(d.member_name ?? t.someone, c)
    case 'comment_added':
      return inCard ? t.commented : t.commentedOn(c)
    case 'checklist_item_done':
      return t.itemDone(d.item ?? t.anItem, c)
    case 'release_changed': {
      // Name plus version ("Natal v1.4"); null name = no update.
      const from = d.from ? [d.from, d.from_version].filter(Boolean).join(' ') : null
      const to = d.to ? [d.to, d.to_version].filter(Boolean).join(' ') : null
      if (from && to) return rc.activityMoved(c, from, to)
      if (to) return rc.activitySet(c, to)
      if (from) return rc.activityRemoved(c, from)
      return t.other
    }
    default:
      return t.other
  }
}
