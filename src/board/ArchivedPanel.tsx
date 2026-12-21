import { useState } from 'react'
import { useNavigate } from 'react-router'
import { RotateCcw } from 'lucide-react'
import { useArchivedCards, useArchivedLists, useUpdateCard, useUpdateList } from '../api/board'
import { Button } from '../components/ui/Button'
import { EmptyState, ErrorState, Skeleton } from '../components/ui/States'
import { useT } from '../i18n'
import { formatRelative } from '../lib/dates'
import { SidePanel } from './SidePanel'

/** Archived cards and lists. Viewers (`canEdit` false) see them without the restore buttons. */
export function ArchivedPanel({ boardId, canEdit, onClose }: { boardId: string; canEdit: boolean; onClose: () => void }) {
  const t = useT()
  const [tab, setTab] = useState<'cards' | 'lists'>('cards')
  const cards = useArchivedCards(boardId, tab === 'cards')
  const lists = useArchivedLists(boardId, true)
  const updateCard = useUpdateCard(boardId)
  const updateList = useUpdateList(boardId)
  const navigate = useNavigate()
  const archivedListIds = new Set((lists.data ?? []).map((l) => l.id))

  const query = tab === 'cards' ? cards : lists
  return (
    <SidePanel title={t.archived.title} onClose={onClose}>
      <div className="mb-3 grid grid-cols-2 gap-1 rounded-lg bg-hover p-1" role="tablist">
        {(['cards', 'lists'] as const).map((k) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`h-8 rounded-md text-sm font-medium transition-[background-color,color] duration-150 ${tab === k ? 'bg-surface text-fg shadow-tile' : 'text-muted hover:text-fg'}`}
          >
            {k === 'cards' ? t.archived.cards : t.archived.lists}
          </button>
        ))}
      </div>
      {query.isPending ? (
        <div className="space-y-2">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : tab === 'cards' ? (
        cards.data?.length ? (
          <ul className="space-y-2">
            {cards.data.map((c) => (
              <li key={c.id} className="flex items-center gap-2 rounded-lg border border-line p-3">
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() => navigate(`/b/${boardId}/c/${c.id}`)}
                >
                  <p className="truncate text-sm">{c.title}</p>
                  <p className="mt-0.5 text-xs text-faint">
                    {t.archived.archivedAt} {c.archived_at ? formatRelative(c.archived_at) : ''}
                    {archivedListIds.has(c.list_id) ? ` · ${t.archived.listArchived}` : ''}
                  </p>
                </button>
                {canEdit ? (
                  <Button size="sm" onClick={() => updateCard.mutate({ cardId: c.id, patch: { archived_at: null } })}>
                    <RotateCcw size={16} /> {t.archived.restore}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title={t.archived.emptyCards}>{t.archived.emptyCardsText}</EmptyState>
        )
      ) : lists.data?.length ? (
        <ul className="space-y-2">
          {lists.data.map((l) => (
            <li key={l.id} className="flex items-center gap-2 rounded-lg border border-line p-3">
              <p className="min-w-0 flex-1 truncate text-sm">{l.name}</p>
              {canEdit ? (
                <Button size="sm" onClick={() => updateList.mutate({ listId: l.id, patch: { archived_at: null } })}>
                  <RotateCcw size={16} /> {t.archived.restore}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={t.archived.emptyLists}>{t.archived.emptyListsText}</EmptyState>
      )}
    </SidePanel>
  )
}
