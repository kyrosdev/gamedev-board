import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { Check, Settings2 } from 'lucide-react'
import { useReleases, useSetCardRelease } from '../api/releases'
import { Pop } from '../components/ui/Pop'
import { Skeleton } from '../components/ui/States'
import { useT } from '../i18n'
import { labelCss } from '../lib/palette'
import type { CardDetail, Release } from '../lib/types'

const CLOSED: Release['status'][] = ['released', 'archived']

/**
 * Picks the card's game update. Open updates in their order, then the current
 * one when it is released or archived (hidden otherwise), then "Sem update".
 */
export function ReleasePicker({ card, workspaceId, trigger }: { card: CardDetail; workspaceId: string; trigger: ReactNode }) {
  const t = useT()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const releases = useReleases(workspaceId)
  const setRelease = useSetCardRelease(card.board_id)

  const all = releases.data ?? []
  const shown = all.filter((r) => !CLOSED.includes(r.status) || r.id === card.release_id)
  const pick = (releaseId: string | null) => {
    setOpen(false)
    if (releaseId !== card.release_id) setRelease.mutate({ cardId: card.id, releaseId })
  }

  return (
    <Pop title={t.releases.update} trigger={trigger} open={open} onOpenChange={setOpen}>
      {releases.isPending ? (
        <div className="space-y-1.5">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : (
        <ul className="space-y-0.5">
          {shown.length === 0 ? <li className="px-1.5 py-1 text-sm text-muted">{t.releaseCard.noOpen}</li> : null}
          {shown.map((r) => (
            <li key={r.id}>
              <Option on={r.id === card.release_id} onPick={() => pick(r.id)}>
                <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: labelCss(r.color) }} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-1.5">
                    <span className="truncate font-medium">{r.name}</span>
                    {r.version ? <span className="shrink-0 font-mono text-xs text-muted tabular-nums">{r.version}</span> : null}
                  </span>
                  <span className="block text-xs text-muted">{t.releases.status[r.status]}</span>
                </span>
              </Option>
            </li>
          ))}
          <li className="mt-1 border-t border-line pt-1">
            <Option on={card.release_id === null} onPick={() => pick(null)}>
              <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full border border-dashed border-line-strong" />
              <span className="min-w-0 flex-1 text-muted">{t.releases.none}</span>
            </Option>
          </li>
        </ul>
      )}
      <button
        type="button"
        onClick={() => navigate(`/w/${workspaceId}/updates`)}
        className="mt-2 flex h-8 w-full items-center gap-2 rounded-md px-1.5 text-[13px] text-muted transition-colors duration-(--dur-fast) hover:bg-hover hover:text-fg"
      >
        <Settings2 size={14} /> {t.releaseCard.manage}
      </button>
    </Pop>
  )
}

function Option({ on, onPick, children }: { on: boolean; onPick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onPick}
      className={`flex w-full items-start gap-2.5 rounded-md p-1.5 text-left text-sm transition-colors duration-(--dur-fast) hover:bg-hover ${on ? 'bg-accent-soft' : ''}`}
    >
      {children}
      {on ? <Check size={16} className="mt-0.5 shrink-0 text-accent-text" /> : null}
    </button>
  )
}
