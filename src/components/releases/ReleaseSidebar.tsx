import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { AlarmClock, CircleCheck, UserX, Users } from 'lucide-react'
import { useT } from '../../i18n'
import { formatShortDate } from '../../lib/dates'
import type { PersonRef, ReleaseCard } from '../../lib/types'
import { Avatar } from '../ui/Avatar'
import { ProgressBar } from './ReleaseBits'

export interface PersonStat {
  id: string
  person: PersonRef | undefined
  done: number
  total: number
}

interface ReleaseSidebarProps {
  overdue: ReleaseCard[]
  unassigned: ReleaseCard[]
  perPerson: PersonStat[]
  color: string
}

const LIMIT = 5

/** Side blocks of the update page: overdue cards, cards without an assignee, done/total per person. */
export function ReleaseSidebar({ overdue, unassigned, perPerson, color }: ReleaseSidebarProps) {
  const t = useT()
  const s = t.releasePages
  return (
    <div className="flex flex-col gap-4">
      <Block icon={<AlarmClock size={16} />} title={s.overdue} count={overdue.length} tone={overdue.length ? 'danger' : 'calm'}>
        {overdue.length ? (
          <CardLinks cards={overdue} dueTone />
        ) : (
          <Calm text={s.noOverdue} />
        )}
      </Block>
      <Block icon={<UserX size={16} />} title={s.unassigned} count={unassigned.length} tone="calm">
        {unassigned.length ? <CardLinks cards={unassigned} /> : <Calm text={s.noUnassigned} />}
      </Block>
      <Block icon={<Users size={16} />} title={s.perPerson} count={perPerson.length} tone="calm">
        {perPerson.length ? (
          <ul className="flex flex-col gap-1 px-2 pb-2">
            {perPerson.map((p) => (
              <li key={p.id} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
                <Avatar name={p.person?.display_name} color={p.person?.avatar_color} path={p.person?.avatar_path} size={26} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm">{p.person?.display_name ?? t.common.formerMember}</span>
                    <span className="shrink-0 font-mono text-xs text-muted tabular-nums">
                      {p.done}/{p.total}
                    </span>
                  </div>
                  <ProgressBar done={p.done} total={p.total} color={color} className="mt-1 h-1" />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Calm text={s.noPeople} />
        )}
      </Block>
    </div>
  )
}

function Block({
  icon,
  title,
  count,
  tone,
  children,
}: {
  icon: ReactNode
  title: string
  count: number
  tone: 'danger' | 'calm'
  children: ReactNode
}) {
  return (
    <section className="rounded-xl border border-line bg-surface shadow-tile">
      <header className="flex items-center gap-2 px-4 pt-3 pb-2">
        <span className={tone === 'danger' ? 'text-danger' : 'text-faint'}>{icon}</span>
        <h3 className="flex-1 text-sm font-semibold">{title}</h3>
        <span
          className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-mono text-xs font-medium tabular-nums ${tone === 'danger' ? 'bg-danger-soft text-danger' : 'bg-hover text-muted'}`}
        >
          {count}
        </span>
      </header>
      {children}
    </section>
  )
}

function Calm({ text }: { text: string }) {
  return (
    <p className="flex items-center gap-2 px-4 pb-3.5 text-sm text-faint">
      <CircleCheck size={14} className="shrink-0 text-success" />
      {text}
    </p>
  )
}

function CardLinks({ cards, dueTone = false }: { cards: ReleaseCard[]; dueTone?: boolean }) {
  const s = useT().releasePages
  const [all, setAll] = useState(false)
  const shown = all ? cards : cards.slice(0, LIMIT)
  return (
    <ul className="flex flex-col px-2 pb-2">
      {shown.map((c) => (
        <li key={c.id}>
          <Link
            to={`/b/${c.board_id}/c/${c.id}`}
            className="flex items-start gap-2 rounded-lg px-2 py-1.5 transition-colors duration-(--dur-fast) outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">{c.title}</span>
              <span className="block truncate text-xs text-faint">
                {c.board.name} · {c.list.name}
              </span>
            </span>
            {dueTone && c.due_at ? (
              <span className="mt-0.5 shrink-0 font-mono text-xs text-danger tabular-nums">{formatShortDate(c.due_at)}</span>
            ) : null}
          </Link>
        </li>
      ))}
      {cards.length > LIMIT ? (
        <li>
          <button
            type="button"
            onClick={() => setAll((v) => !v)}
            className="w-full rounded-lg px-2 py-1.5 text-left text-xs font-medium text-muted transition-colors duration-(--dur-fast) hover:bg-hover hover:text-fg"
          >
            {all ? s.showLess : s.more(cards.length - LIMIT)}
          </button>
        </li>
      ) : null}
    </ul>
  )
}
