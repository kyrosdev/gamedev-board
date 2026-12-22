import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useAuth } from '../hooks/auth-context'
import { sb, unwrap } from '../lib/supabase'
import { qk } from '../lib/keys'
import type { AppNotification } from '../lib/types'

// My inbox. Contract with the database: docs/notificacoes-spec.md.
// Rows are written only by the database; the client reads them and sets read_at.

const LIST_LIMIT = 50

// Two FKs point at profiles (user_id, actor_id), so the actor embed names its column.
const LIST_SELECT =
  'id, type, card_id, read_at, created_at, due_at, ' +
  'actor:profiles!notifications_actor_id_fkey(id, display_name, avatar_color, avatar_path), ' +
  'card:cards(id, title, board_id, board:boards(name)), comment:comments(body), fn:team_functions(name)'

type Row = Omit<AppNotification, 'card'> & { card: AppNotification['card'] | null }

/** The 50 newest, newest first. Rows whose card I cannot see are left out. */
export function useNotifications() {
  const { userId } = useAuth()
  return useQuery({
    queryKey: qk.notificationList,
    enabled: !!userId,
    queryFn: async () => {
      const rows = unwrap(
        await sb()
          .from('notifications')
          .select(LIST_SELECT)
          .eq('user_id', userId!)
          .order('created_at', { ascending: false })
          .limit(LIST_LIMIT),
      ) as unknown as Row[]
      return rows.filter((r): r is AppNotification => !!r.card)
    },
  })
}

/** How many are unread (head count, same visibility rule as the list). */
export function useUnreadCount() {
  const { userId } = useAuth()
  return useQuery({
    queryKey: qk.notificationUnread,
    enabled: !!userId,
    queryFn: async () => {
      const { count, error } = await sb()
        .from('notifications')
        .select('id, card:cards!inner(id)', { count: 'exact', head: true })
        .eq('user_id', userId!)
        .is('read_at', null)
      if (error) throw error
      return count ?? 0
    },
  })
}

/** Optimistic read state for the list and the count. Returns a rollback. */
async function patchInbox(qc: QueryClient, readIds: (n: AppNotification) => boolean, unread: (prev: number) => number) {
  await qc.cancelQueries({ queryKey: qk.notifications })
  const prevList = qc.getQueryData<AppNotification[]>(qk.notificationList)
  const prevCount = qc.getQueryData<number>(qk.notificationUnread)
  const at = new Date().toISOString()
  if (prevList) qc.setQueryData<AppNotification[]>(qk.notificationList, prevList.map((n) => (!n.read_at && readIds(n) ? { ...n, read_at: at } : n)))
  if (prevCount !== undefined) qc.setQueryData<number>(qk.notificationUnread, Math.max(0, unread(prevCount)))
  return () => {
    qc.setQueryData(qk.notificationList, prevList)
    qc.setQueryData(qk.notificationUnread, prevCount)
  }
}

export function useMarkNotificationRead() {
  const qc = useQueryClient()
  return useMutation({
    // Already read (another tab) matches nothing; that is fine, not an error.
    mutationFn: async (id: string) =>
      unwrap(
        await sb().from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id).is('read_at', null).select('id'),
      ),
    onMutate: (id) => {
      const wasUnread = qc.getQueryData<AppNotification[]>(qk.notificationList)?.some((n) => n.id === id && !n.read_at)
      return patchInbox(qc, (n) => n.id === id, (c) => (wasUnread ? c - 1 : c))
    },
    onError: (_e, _v, rollback) => rollback?.(),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.notifications }),
  })
}

export function useMarkAllNotificationsRead() {
  const qc = useQueryClient()
  const { userId } = useAuth()
  return useMutation({
    // The hosted database rejects an UPDATE without WHERE: read_at is null is the filter.
    mutationFn: async () =>
      unwrap(
        await sb().from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', userId!).is('read_at', null),
      ),
    onMutate: () => patchInbox(qc, () => true, () => 0),
    onError: (_e, _v, rollback) => rollback?.(),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.notifications }),
  })
}
