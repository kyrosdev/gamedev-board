import { useNavigate } from 'react-router'
import { useActivity } from '../api/board'
import { Avatar } from '../components/ui/Avatar'
import { EmptyState, ErrorState, Skeleton } from '../components/ui/States'
import { useT } from '../i18n'
import { formatRelative } from '../lib/dates'
import type { PersonRef } from '../lib/types'
import { activityText } from './activityText'
import { SidePanel } from './SidePanel'

export function ActivityPanel({
  boardId,
  people,
  onClose,
}: {
  boardId: string
  people: Map<string, PersonRef>
  onClose: () => void
}) {
  const t = useT()
  const activity = useActivity(boardId)
  const navigate = useNavigate()
  return (
    <SidePanel title={t.boardHeader.activity} onClose={onClose}>
      {activity.isPending ? (
        <div className="space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </div>
      ) : activity.isError ? (
        <ErrorState error={activity.error} onRetry={() => activity.refetch()} />
      ) : activity.data.length === 0 ? (
        <EmptyState title={t.activityPanel.empty}>{t.activityPanel.emptyText}</EmptyState>
      ) : (
        <ul className="space-y-1">
          {activity.data.map((a) => {
            const who = a.user_id ? people.get(a.user_id) : undefined
            return (
              <li key={a.id}>
                <button
                  type="button"
                  disabled={!a.card_id}
                  onClick={() => a.card_id && navigate(`/b/${boardId}/c/${a.card_id}`)}
                  className="flex w-full gap-3 rounded-lg p-2 text-left transition-[background-color] duration-150 enabled:hover:bg-hover"
                >
                  <Avatar name={who?.display_name} color={who?.avatar_color} path={who?.avatar_path} size={28} />
                  <span className="min-w-0 text-sm">
                    <span className="font-medium">{who?.display_name ?? t.activity.someone}</span>{' '}
                    <span className="text-muted">{activityText(a, false)}</span>
                    <span className="mt-0.5 block font-mono text-xs text-faint tabular-nums">{formatRelative(a.created_at)}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </SidePanel>
  )
}
