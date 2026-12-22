import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Dialog } from 'radix-ui'
import { CreditCard, Kanban, Search } from 'lucide-react'
import { sb, unwrap } from '../lib/supabase'
import { backgroundStyle } from '../lib/backgrounds'
import { keepOpenOnToast } from '../lib/toasts'
import { useT } from '../i18n'

interface Result {
  kind: 'board' | 'card'
  id: string
  title: string
  sub: string
  to: string
  bg?: string
}

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`)
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

export function SearchDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useT().search
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const term = useDebounced(q.trim(), 200)

  const results = useQuery({
    queryKey: ['search', term],
    enabled: open && term.length >= 2,
    staleTime: 10_000,
    queryFn: async (): Promise<Result[]> => {
      const pattern = `%${escapeLike(term)}%`
      const [boards, cards] = await Promise.all([
        sb().from('boards').select('id, name, background, workspaces(name)').ilike('name', pattern).is('archived_at', null).limit(6),
        sb()
          .from('cards')
          .select('id, title, board_id, boards!inner(name, archived_at), lists(name)')
          .ilike('title', pattern)
          .is('archived_at', null)
          .is('boards.archived_at', null)
          .order('updated_at', { ascending: false })
          .limit(15),
      ])
      const b = unwrap(boards) as unknown as { id: string; name: string; background: string; workspaces: { name: string } | null }[]
      const c = unwrap(cards) as unknown as { id: string; title: string; board_id: string; boards: { name: string }; lists: { name: string } | null }[]
      return [
        ...b.map((x) => ({ kind: 'board' as const, id: x.id, title: x.name, sub: x.workspaces?.name ?? '', to: `/b/${x.id}`, bg: x.background })),
        ...c.map((x) => ({
          kind: 'card' as const,
          id: x.id,
          title: x.title,
          sub: x.lists ? t.inList(x.lists.name, x.boards.name) : x.boards.name,
          to: `/b/${x.board_id}/c/${x.id}`,
        })),
      ]
    },
  })

  const items = term.length >= 2 ? (results.data ?? []) : []
  const go = (r: Result) => {
    onOpenChange(false)
    setQ('')
    navigate(r.to)
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o)
        if (!o) setQ('')
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="anim-fade fixed inset-0 z-40 bg-scrim" />
        <Dialog.Content
          aria-describedby={undefined}
          onInteractOutside={keepOpenOnToast}
          className="anim-modal fixed top-[10vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-xl border border-line bg-surface shadow-pop outline-none"
        >
          <Dialog.Title className="sr-only">{t.title}</Dialog.Title>
          <div className="flex items-center gap-2.5 border-b border-line px-4">
            <Search size={17} className="text-muted" />
            <input
              autoFocus
              value={q}
              onChange={(e) => {
                setQ(e.target.value)
                setActive(0)
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  setActive((i) => Math.min(i + 1, items.length - 1))
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  setActive((i) => Math.max(i - 1, 0))
                } else if (e.key === 'Enter' && items[active]) {
                  go(items[active])
                }
              }}
              placeholder={t.placeholder}
              className="h-12 flex-1 bg-transparent text-[15px] outline-none placeholder:text-faint"
              role="combobox"
              aria-expanded={items.length > 0}
              aria-controls="search-results"
              aria-activedescendant={items[active] ? `sr-${items[active].id}` : undefined}
            />
          </div>
          <div className="max-h-[60vh] overflow-y-auto p-1.5" id="search-results" role="listbox">
            {term.length < 2 ? (
              <p className="px-3 py-6 text-center text-sm text-faint">{t.minChars}</p>
            ) : results.isPending ? (
              <p className="px-3 py-6 text-center text-sm text-faint">{t.searching}</p>
            ) : results.isError ? (
              <p className="px-3 py-6 text-center text-sm text-danger">{t.failed}</p>
            ) : items.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-faint">{t.empty}</p>
            ) : (
              items.map((r, i) => (
                <button
                  key={`${r.kind}-${r.id}`}
                  id={`sr-${r.id}`}
                  role="option"
                  aria-selected={i === active}
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(r)}
                  className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left ${i === active ? 'bg-hover' : ''}`}
                >
                  {r.kind === 'board' ? (
                    <span className="flex h-7 w-9 shrink-0 items-center justify-center rounded-md text-white" style={r.bg ? backgroundStyle(r.bg).style : undefined}>
                      <Kanban size={14} />
                    </span>
                  ) : (
                    <span className="flex h-7 w-9 shrink-0 items-center justify-center rounded-md bg-hover text-muted">
                      <CreditCard size={14} />
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="block truncate text-sm">{r.title}</span>
                    <span className="block truncate text-xs text-faint">{r.sub}</span>
                  </span>
                </button>
              ))
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
