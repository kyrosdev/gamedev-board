import type { notificationsNs as Pt } from '../pt/notifications'

export const notificationsNs: typeof Pt = {
  notifications: {
    title: 'Notifications',
    bell: (n: number) => (n === 0 ? 'Notifications' : n === 1 ? 'Notifications, 1 unread' : `Notifications, ${n} unread`),
    unread: (n: number) => `${n} unread`,
    allRead: 'All read',
    markAll: 'Mark all as read',
    unreadDot: 'Unread',
    emptyTitle: 'Nothing here',
    emptyBody: 'When someone mentions you, comments on your card or hands you a task, it shows up here.',
    mention: (who: string) => `${who} mentioned you`,
    comment: (who: string) => `${who} commented`,
    assigned: (who: string) => `${who} added you to the card`,
    functionTask: (fn: string | null) => (fn ? `New task for ${fn}` : 'New task for your function'),
    dueSoon: (hours: number) => (hours < 1 ? 'Due in less than 1 h' : `Due in ${hours} h`),
    overdue: 'Overdue',
    many: (n: number) => `${n} new notifications`,
    open: 'Open',
    shortcut: 'Open notifications',
    mentionList: 'People to mention',
  },
}
