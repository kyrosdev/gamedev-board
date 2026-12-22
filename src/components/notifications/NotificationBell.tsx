import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { useMatch, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { AlarmClock, Bell, Briefcase, CircleAlert, Monitor } from 'lucide-react'
import { useMarkAllNotificationsRead, useMarkNotificationRead, useNotifications, useUnreadCount } from '../../api/notifications'
import { useAuth } from '../../hooks/auth-context'
import { disableDesktopNotify, enableDesktopNotify, showDesktop, useDesktopNotify } from '../../hooks/useDesktopNotify'
import { useLiveTopic } from '../../hooks/useLiveTopic'
import { useNow } from '../../hooks/useNow'
import { tr, useT } from '../../i18n'
import { formatDateTime, formatRelative } from '../../lib/dates'
import { qk } from '../../lib/keys'
import type { AppNotification } from '../../lib/types'
import { Avatar } from '../ui/Avatar'
import { Button, IconButton } from '../ui/Button'
import { Pop } from '../ui/Pop'
import { EmptyState, ErrorState, Skeleton } from '../ui/States'
import { notificationText } from './notificationText'

const TITLE_PREFIX = /^\(\d+\) /

/**
 * Header bell: live unread count, the inbox panel, a toast for new arrivals
 * and the count in the tab title. Mount once (AppShell, every page).
 */
export function NotificationBell({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT()
  const tn = t.notifications
  const { userId } = useAuth()
  const navigate = useNavigate()
  const list = useNotifications()
  const unread = useUnreadCount()
  const markRead = useMarkNotificationRead()
  const markAll = useMarkAllNotificationsRead()
  useLiveTopic(userId ? `inbox:${userId}` : null, [qk.notifications])
  const count = unread.data ?? 0

  // Badge pop when the number goes up (not on the first load).
  const [shown, setShown] = useState(unread.data)
  const [bump, setBump] = useState(0)
  if (unread.data !== shown) {
    setShown(unread.data)
    if (shown !== undefined && unread.data !== undefined && unread.data > shown) setBump((b) => b + 1)
  }

  const openCard = (n: AppNotification) => {
    if (!n.read_at) markRead.mutate(n.id)
    onOpenChange(false)
    navigate(`/b/${n.card.board_id}/c/${n.card_id}`)
  }

  // An open card modal would cover the panel: leave it for its board first.
  const cardRoute = useMatch('/b/:boardId/c/:cardId')
  const cardBoard = useRef<string | null>(null)
  useEffect(() => {
    cardBoard.current = cardRoute?.params.boardId ?? null
  })
  const openPanel = () => {
    if (cardBoard.current) navigate(`/b/${cardBoard.current}`)
    onOpenChange(true)
  }

  // One toast per burst of new unread rows, never for the first load or my own read changes.
  // "New" means created after the newest row seen so far: older unread rows that
  // slide into the 50-row window (deletes above them) are not news. The ids only
  // dedupe rows that share that newest timestamp.
  const seen = useRef<{ newest: number; ids: Set<string> } | null>(null)
  const announce = useEffectEvent((rows: AppNotification[]) => {
    const at = (n: AppNotification) => Date.parse(n.created_at)
    const prev = seen.current
    const newest = Math.max(prev?.newest ?? 0, ...rows.map(at))
    const ids = new Set(newest === prev?.newest ? prev.ids : [])
    rows.forEach((n) => at(n) === newest && ids.add(n.id))
    seen.current = { newest, ids }
    if (!prev) return
    const fresh = rows.filter((n) => !n.read_at && (at(n) > prev.newest || (at(n) === prev.newest && !prev.ids.has(n.id))))
    if (!fresh.length) return
    const s = tr().notifications
    // The PC notification checks focus itself (an open panel in a window you
    // left still deserves one); the toast is skipped while the panel shows the rows.
    if (fresh.length === 1) {
      const n = fresh[0]
      showDesktop({ title: notificationText(n, Date.now()), body: n.card.title, tag: n.id, onClick: () => openCard(n) })
      if (open) return
      toast(notificationText(n, Date.now()), {
        id: 'notifications',
        description: n.card.title,
        action: { label: s.open, onClick: () => openCard(n) },
      })
    } else {
      // Fixed tag: tabs that counted the burst differently still share one.
      showDesktop({ title: s.many(fresh.length), tag: 'many', onClick: openPanel })
      if (open) return
      toast(s.many(fresh.length), { id: 'notifications', action: { label: s.open, onClick: openPanel } })
    }
  })
  useEffect(() => {
    if (list.data) announce(list.data)
  }, [list.data])

  // "(3) Gamedev Board" while something is unread.
  useEffect(() => {
    const base = document.title.replace(TITLE_PREFIX, '')
    document.title = count > 0 ? `(${count}) ${base}` : base
  }, [count])
  useEffect(
    () => () => {
      document.title = document.title.replace(TITLE_PREFIX, '')
    },
    [],
  )

  return (
    <Pop
      open={open}
      onOpenChange={onOpenChange}
      title={tn.title}
      align="end"
      width="w-96"
      sheet
      trigger={
        <IconButton label={tn.bell(count)} className="relative" aria-keyshortcuts="g i">
          <Bell size={16} />
          {count > 0 ? (
            <span
              key={bump}
              aria-hidden
              className={`${bump ? 'anim-pop-star ' : ''}absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] leading-none font-semibold text-white tabular-nums ring-2 ring-surface`}
            >
              {count > 9 ? '9+' : count}
            </span>
          ) : null}
        </IconButton>
      }
    >
      {list.isPending ? (
        <div className="space-y-2" aria-busy>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !list.data.length ? (
        <EmptyState icon={<Bell size={28} />} title={tn.emptyTitle}>
          {tn.emptyBody}
        </EmptyState>
      ) : (
        <>
          <div className="mb-1 flex items-center justify-between gap-2 pl-1">
            <span className="text-xs text-faint">{count ? tn.unread(count) : tn.allRead}</span>
            <Button size="sm" variant="ghost" disabled={!count || markAll.isPending} onClick={() => markAll.mutate()}>
              {tn.markAll}
            </Button>
          </div>
          <NotificationList rows={list.data} onOpen={openCard} />
        </>
      )}
      <DesktopToggle />
    </Pop>
  )
}

function NotificationList({ rows, onOpen }: { rows: AppNotification[]; onOpen: (n: AppNotification) => void }) {
  // Keeps "Vence em 3 h" and "há 5 min" current while the panel stays open.
  const now = useNow()
  return (
    <ul className="space-y-0.5">
      {rows.map((n) => (
        <NotificationRow key={n.id} n={n} now={now} onOpen={() => onOpen(n)} />
      ))}
    </ul>
  )
}

function NotificationRow({ n, now, onOpen }: { n: AppNotification; now: number; onOpen: () => void }) {
  const t = useT()
  const unread = !n.read_at
  const snippet = n.comment?.body.replace(/\s+/g, ' ').trim()
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={`flex w-full gap-2.5 rounded-lg px-2 py-2 text-left transition-colors duration-(--dur-fast) ${unread ? 'bg-accent-soft/60 hover:bg-accent-soft' : 'hover:bg-hover'}`}
      >
        <Lead n={n} />
        <span className="min-w-0 flex-1">
          <span className={`block text-sm ${unread ? 'font-semibold' : 'font-medium'}`}>{notificationText(n, now)}</span>
          <span className="block truncate text-sm text-muted">{n.card.title}</span>
          {snippet ? <span className="block truncate text-xs text-muted">{snippet}</span> : null}
          <span className="mt-0.5 block truncate text-xs text-faint" title={formatDateTime(n.created_at)}>
            {n.card.board?.name ? `${n.card.board.name} · ` : ''}
            {formatRelative(n.created_at)}
          </span>
        </span>
        {unread ? (
          <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent">
            <span className="sr-only">{t.notifications.unreadDot}</span>
          </span>
        ) : null}
      </button>
    </li>
  )
}

/** Panel footer: switch the PC (system) notifications on or off. */
function DesktopToggle() {
  const tn = useT().notifications
  const state = useDesktopNotify()
  if (state === 'unsupported') return null
  const turnOn = async () => {
    if ((await enableDesktopNotify()) === 'on') {
      showDesktop({ title: tn.desktopReadyTitle, body: tn.desktopReadyBody, tag: 'desktop-ready' }, true)
    }
  }
  return (
    <div className="mt-2 flex items-center gap-2.5 border-t border-line px-1 pt-2.5">
      <Monitor size={16} aria-hidden className="shrink-0 text-muted" />
      <p role="status" className="min-w-0 flex-1 text-xs text-muted">
        <span className="block font-medium text-fg">{tn.desktopTitle}</span>
        {state === 'blocked' ? tn.desktopBlocked : state === 'on' ? tn.desktopHint : tn.desktopHintOff}
      </p>
      {state === 'on' ? (
        <Button size="sm" variant="ghost" onClick={disableDesktopNotify}>
          {tn.desktopOff}
        </Button>
      ) : state !== 'blocked' ? (
        <Button size="sm" onClick={turnOn}>
          {tn.desktopOn}
        </Button>
      ) : null}
    </div>
  )
}

/** Who did it, or an icon for the deadline job and the "Para" function. */
function Lead({ n }: { n: AppNotification }) {
  const icon = (node: ReactNode, tone: string) => (
    <span aria-hidden className={`flex size-7 shrink-0 items-center justify-center rounded-full ${tone}`}>
      {node}
    </span>
  )
  if (n.type === 'due_soon') return icon(<AlarmClock size={15} />, 'bg-warning-soft text-warning')
  if (n.type === 'overdue') return icon(<CircleAlert size={15} />, 'bg-danger-soft text-danger')
  if (n.type === 'function_task' && !n.actor) return icon(<Briefcase size={15} />, 'bg-hover text-muted')
  return <Avatar name={n.actor?.display_name} color={n.actor?.avatar_color} path={n.actor?.avatar_path} size={28} />
}
