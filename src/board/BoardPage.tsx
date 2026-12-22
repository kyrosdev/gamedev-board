import { lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { monitorForElements } from '@atlaskit/pragmatic-drag-and-drop/adapter/element-adapter'
import { autoScrollForElements } from '@atlaskit/pragmatic-drag-and-drop-auto-scroll/element'
import { extractClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge/extract-closest-edge'
import { Plus, X } from 'lucide-react'
import { useBoardRow, useCards, useCreateList, useLabels, useLists, useUpdateCard, useUpdateList } from '../api/board'
import { useReleases } from '../api/releases'
import { useAreas } from '../api/teams'
import { useMembers } from '../api/workspaces'
import { Button, IconButton } from '../components/ui/Button'
import { EmptyState, ErrorState, Skeleton } from '../components/ui/States'
import { useAuth } from '../hooks/auth-context'
import { useCanEdit } from '../hooks/useCanEdit'
import { useLiveTopic } from '../hooks/useLiveTopic'
import { useHotkeys } from '../hooks/useHotkeys'
import { useNow } from '../hooks/useNow'
import { useT } from '../i18n'
import { backgroundStyle, boardSurface } from '../lib/backgrounds'
import { makeIsDone } from '../lib/done'
import {
  getReleaseFocus,
  matchesReleaseFocus,
  resolveReleaseFocus,
  setReleaseFocus,
  useReleaseFocus,
  type ReleaseFocus,
} from '../lib/focus'
import { useSignedUrl } from '../lib/images'
import { byPosition, keyAfterLast, keyAtIndex } from '../lib/position'
import { qk } from '../lib/keys'
import { flashAfterRender, useFlip } from '../lib/motion'
import type { Board, BoardCard, List, PersonRef } from '../lib/types'
import { ActivityPanel } from './ActivityPanel'
import { ArchivedPanel } from './ArchivedPanel'
import { BoardHeader } from './BoardHeader'
import { asDragData } from './dnd'
import { decodeBoardUrlFilter, EMPTY_FILTER, encodeBoardUrlFilter, filterCount, matchesFilter, pruneFilter, type BoardFilter } from './filters'
import { ListColumn } from './ListColumn'

// The card modal carries the rich text editor; load it on first open.
const loadCardModal = () => import('../card/CardModal')
const CardModal = lazy(() => loadCardModal().then((m) => ({ default: m.CardModal })))

const LABELS_EXPANDED_KEY = 'labels-expanded'

export function BoardPage() {
  const t = useT()
  const { boardId = '', cardId } = useParams()
  const board = useBoardRow(boardId)
  const lists = useLists(boardId)
  const cards = useCards(boardId)
  const labels = useLabels(boardId)
  const members = useMembers(board.data?.workspace_id)
  const areas = useAreas()
  const wsId = board.data?.workspace_id
  // Viewers read and comment only: no add list, no quick add, no drag and drop.
  const canEdit = useCanEdit(wsId)
  // Everything on the board (lists, cards, open card, labels, activity) lives
  // under one query key, so one event refreshes all of it.
  const present = useLiveTopic(`board:${boardId}`, [qk.board(boardId)], true)
  // Workspace members (card member pickers, avatars) and the workspace name.
  // Profile changes (name, color, photo) arrive on the workspace topic and
  // also live inside the board caches (card members, comments).
  useLiveTopic(wsId ? `workspace:${wsId}` : null, wsId ? [qk.workspace(wsId), qk.board(boardId)] : [])
  const now = useNow()
  const { userId } = useAuth()

  // Update focus: one store per workspace, shared with every board and quick add.
  const releases = useReleases(wsId)
  const savedFocus = useReleaseFocus(wsId)
  const focus = resolveReleaseFocus(savedFocus.focus, releases.data)
  const dim = savedFocus.dim
  const [focusOpen, setFocusOpen] = useState(false)

  const [filter, setFilter] = useState<BoardFilter>(EMPTY_FILTER)
  const [filterOpen, setFilterOpen] = useState(false)

  // Board URL filter ?f= (spec section 8). Read when the board loads (once
  // the workspace is known) and whenever a different f shows up while the
  // board is open (a shared link pasted or followed): a present f wins over
  // the current filter and focus. An f that is only missing (opening or
  // closing a card drops the query) is written back below, not applied.
  const [params, setParams] = useSearchParams()
  const urlF = params.get('f') ?? ''
  const [urlFor, setUrlFor] = useState<string | null>(null)
  const [seenF, setSeenF] = useState('')
  const [urlFocus, setUrlFocus] = useState<{ focus: ReleaseFocus } | null>(null)
  const expectedF = encodeBoardUrlFilter(filter, focus)
  if (wsId && (urlFor !== boardId || (urlF && urlF !== seenF && urlF !== expectedF))) {
    const parsed = decodeBoardUrlFilter(urlF)
    setUrlFor(boardId)
    setSeenF(urlF)
    setFilter(parsed.filter)
    setUrlFocus(parsed.focus ? { focus: parsed.focus } : null)
  } else if (urlF !== seenF && urlF === expectedF) {
    setSeenF(urlF)
  }
  // Ids that are not labels of this board, members of the workspace or areas are dropped once they load.
  const known = pruneFilter(filter, labels.data, members.data, areas.data)
  if (known !== filter) setFilter(known)
  // Fetch the card modal while the board is on screen: a tab left open across a
  // deploy finds out now (and reloads, lib/chunkReload.ts) instead of on a card click.
  useEffect(() => {
    loadCardModal().catch(() => {})
  }, [])
  useEffect(() => {
    if (wsId && urlFocus) setReleaseFocus(wsId, { focus: urlFocus.focus })
  }, [wsId, urlFocus])
  // Then every change of filter or focus rewrites f (replace: no history spam).
  // The store is read here, not the rendered focus, so the write right after
  // a link applied its focus already carries it.
  const urlReady = !!wsId && urlFor === boardId
  const releaseRows = releases.data
  useEffect(() => {
    if (!urlReady || !wsId) return
    const value = encodeBoardUrlFilter(filter, resolveReleaseFocus(getReleaseFocus(wsId).focus, releaseRows))
    if ((params.get('f') ?? '') === value) return
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value) next.set('f', value)
        else next.delete('f')
        return next
      },
      { replace: true },
    )
  }, [urlReady, wsId, filter, focus, releaseRows, params, setParams])
  const [panel, setPanel] = useState<'archive' | 'activity' | null>(null)
  const [labelsExpanded, setLabelsExpanded] = useState(() => localStorage.getItem(LABELS_EXPANDED_KEY) === '1')
  const [composerList, setComposerList] = useState<string | null>(null)
  const hoveredList = useRef<string | null>(null)
  const columnsRef = useRef<HTMLDivElement>(null)
  useFlip(columnsRef, 'data-list-id', (lists.data ?? []).map((l) => l.id).join(','))

  const people = useMemo(() => {
    const map = new Map<string, PersonRef>()
    for (const m of members.data ?? []) if (m.profiles) map.set(m.user_id, m.profiles)
    return map
  }, [members.data])

  const labelMap = useMemo(() => new Map((labels.data ?? []).map((l) => [l.id, l])), [labels.data])
  const releaseMap = useMemo(() => new Map((releases.data ?? []).map((r) => [r.id, r])), [releases.data])
  const isDone = useMemo(() => makeIsDone(lists.data), [lists.data])

  useHotkeys(
    {
      n: () => {
        if (!canEdit) return
        const first = lists.data?.[0]?.id
        const target = hoveredList.current && lists.data?.some((l) => l.id === hoveredList.current) ? hoveredList.current : first
        if (target) setComposerList(target)
      },
      f: () => setFilterOpen(true),
      // Only when the selector is shown (the workspace has updates or a focus is set).
      u: () => {
        if (releases.data?.length || focus !== 'all') setFocusOpen(true)
      },
      q: () => setFilter((f) => ({ ...f, mine: !f.mine })),
    },
    !cardId,
  )

  const toggleLabels = () =>
    setLabelsExpanded((v) => {
      localStorage.setItem(LABELS_EXPANDED_KEY, v ? '0' : '1')
      return !v
    })

  useBoardDnd(boardId, lists.data, cards.data)

  const scrollRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    return autoScrollForElements({ element: el, getAllowedAxis: () => 'horizontal' })
  }, [lists.isSuccess, board.data?.id])

  if (board.isPending) return <BoardSkeleton />
  if (board.isError) return <ErrorState error={board.error} onRetry={() => board.refetch()} />
  if (!board.data) {
    return (
      <EmptyState title={t.board.notFound} action={<Link to="/"><Button>{t.board.goHome}</Button></Link>}>
        {t.board.notFoundText}
      </EmptyState>
    )
  }

  const b = board.data
  // Light presets and colors get a denser chrome so white text keeps its contrast.
  const lightSurface = !b.background_path && !backgroundStyle(b.background).dark
  const allCards = cards.data ?? []
  const filtering = filterCount(filter) > 0
  const focusing = focus !== 'all'
  // Per list: filter first, then the focus hides (or, in dim mode, marks) cards outside it.
  const dimmedIds = new Set<string>()
  const columns = (lists.data ?? []).map((list) => {
    const inList = allCards.filter((c) => c.list_id === list.id)
    let shown = filtering ? inList.filter((c) => matchesFilter(c, filter, now, { isDone, me: userId })) : inList
    if (focusing && dim) {
      for (const c of shown) if (!matchesReleaseFocus(c.release_id, focus)) dimmedIds.add(c.id)
    } else if (focusing) {
      shown = shown.filter((c) => matchesReleaseFocus(c.release_id, focus))
    }
    return { list, shown, hidden: inList.length - shown.length }
  })
  const total = columns.reduce((n, c) => n + c.shown.length + c.hidden, 0)
  const visible = columns.reduce((n, c) => n + c.shown.length, 0) - dimmedIds.size
  const count = (filtering || focusing) && lists.data && cards.data ? { shown: visible, total } : null
  // The focus hides cards only in hide mode (dim keeps them in place).
  const hiddenReason = filtering && focusing && !dim ? 'both' : focusing && !dim ? 'focus' : 'filter'

  return (
    <div className="relative isolate flex h-full flex-col" data-surface={lightSurface ? 'light' : undefined}>
      <BoardBackdrop board={b} />
      <BoardHeader
        board={b}
        present={present}
        filter={filter}
        onFilterChange={setFilter}
        filterOpen={filterOpen}
        onFilterOpenChange={setFilterOpen}
        labels={labels.data ?? []}
        members={members.data ?? []}
        onOpenPanel={setPanel}
        releases={releases.data ?? []}
        focus={focus}
        dim={dim}
        onFocusChange={savedFocus.setFocus}
        onDimChange={savedFocus.setDim}
        focusOpen={focusOpen}
        onFocusOpenChange={setFocusOpen}
        count={count}
        canEdit={canEdit}
      />
      {b.archived_at ? (
        <div className="border-t border-white/10 bg-chrome px-4 py-2 text-sm text-white backdrop-blur-md">{t.board.archivedBanner}</div>
      ) : null}

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-x-auto overflow-y-hidden">
        <div ref={columnsRef} className="flex h-full items-start gap-3 p-3 sm:p-4">
          {lists.isPending || cards.isPending ? (
            [0, 1, 2].map((i) => <Skeleton key={i} className="h-48 w-68 shrink-0 !bg-chrome" />)
          ) : lists.isError || cards.isError ? (
            <div className="rounded-xl bg-surface">
              <ErrorState error={lists.error ?? cards.error} onRetry={() => {
                  lists.refetch()
                  cards.refetch()
                }} />
            </div>
          ) : (
            <>
              {columns.map(({ list, shown, hidden }) => {
                return (
                  <ListColumn
                    key={list.id}
                    list={list}
                    cards={shown}
                    hiddenCount={hidden}
                    hiddenReason={hiddenReason}
                    wsId={b.workspace_id}
                    releases={releaseMap}
                    dimmedIds={dimmedIds}
                    labels={labelMap}
                    people={people}
                    labelsExpanded={labelsExpanded}
                    onToggleLabels={toggleLabels}
                    composerOpen={composerList === list.id}
                    onComposerChange={(open) => setComposerList(open ? list.id : null)}
                    onHover={(id) => (hoveredList.current = id)}
                  />
                )
              })}
              {canEdit ? (
                <AddList boardId={boardId} hasLists={lists.data.length > 0} />
              ) : !lists.data.length ? (
                <p className="rounded-lg bg-chrome px-3 py-2 text-sm text-white/80 backdrop-blur-md">{t.ctxCards.noLists}</p>
              ) : null}
            </>
          )}
        </div>
      </div>

      {panel === 'archive' ? <ArchivedPanel boardId={boardId} canEdit={canEdit} onClose={() => setPanel(null)} /> : null}
      {panel === 'activity' ? <ActivityPanel boardId={boardId} people={people} onClose={() => setPanel(null)} /> : null}

      {cardId ? (
        <Suspense fallback={null}>
          <CardModal
          boardId={boardId}
          cardId={cardId}
          workspaceId={b.workspace_id}
          lists={lists.data ?? []}
          labels={labels.data ?? []}
          members={members.data ?? []}
          people={people}
          />
        </Suspense>
      ) : null}
    </div>
  )
}

/** One monitor for the whole board: works out the new position on drop. */
function useBoardDnd(boardId: string, lists: List[] | undefined, cards: BoardCard[] | undefined) {
  const moveCard = useUpdateCard(boardId).mutate
  const moveList = useUpdateList(boardId).mutate
  const qc = useQueryClient()
  const latest = useRef({ lists, cards })
  useEffect(() => {
    latest.current = { lists, cards }
  })

  useEffect(
    () =>
        monitorForElements({
          canMonitor: ({ source }) => {
            const t = asDragData(source.data)?.type
            return t === 'card' || t === 'list'
          },
          onDrop: ({ source, location }) => {
            const src = asDragData(source.data)
            const target = location.current.dropTargets[0]
            if (!src || !target) return
            const tgt = asDragData(target.data)
            if (!tgt) return
            const allLists = latest.current.lists ?? []
            const allCards = (latest.current.cards ?? qc.getQueryData<BoardCard[]>(qk.cards(boardId)) ?? []).slice().sort(byPosition)

            if (src.type === 'list' && tgt.type === 'list') {
              if (src.listId === tgt.listId) return
              const rest = allLists.filter((l) => l.id !== src.listId)
              const idx = rest.findIndex((l) => l.id === tgt.listId)
              if (idx < 0) return
              const edge = extractClosestEdge(target.data)
              const position = keyAtIndex(rest, edge === 'right' ? idx + 1 : idx)
              moveList({ listId: src.listId, patch: { position } })
              flashAfterRender('data-list-id', src.listId)
              return
            }

            if (src.type !== 'card') return
            const moving = allCards.find((c) => c.id === src.cardId)
            if (!moving) return
            if (tgt.type === 'card') {
              if (tgt.cardId === moving.id) return
              const rest = allCards.filter((c) => c.list_id === tgt.listId && c.id !== moving.id)
              const idx = rest.findIndex((c) => c.id === tgt.cardId)
              if (idx < 0) return
              const edge = extractClosestEdge(target.data)
              const position = keyAtIndex(rest, edge === 'bottom' ? idx + 1 : idx)
              moveCard({ cardId: moving.id, patch: { list_id: tgt.listId, position } })
              flashAfterRender('data-card-id', moving.id)
            } else {
              // Dropped on the list itself or its empty space: go to the bottom.
              const rest = allCards.filter((c) => c.list_id === tgt.listId && c.id !== moving.id)
              if (moving.list_id === tgt.listId && rest.length && byPosition(moving, rest[rest.length - 1]) > 0) return
              moveCard({ cardId: moving.id, patch: { list_id: tgt.listId, position: keyAfterLast(rest) } })
              flashAfterRender('data-card-id', moving.id)
            }
          },
        }),
    [boardId, qc, moveCard, moveList],
  )
}

function AddList({ boardId, hasLists }: { boardId: string; hasLists: boolean }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const create = useCreateList(boardId)

  if (!open) {
    return (
      // Sits on the bare background: always on the translucent chrome surface.
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group relative flex h-11 w-68 shrink-0 items-center gap-2 overflow-hidden rounded-xl bg-chrome px-3 text-sm font-medium text-white backdrop-blur-md transition-[scale] duration-150 active:scale-[0.98]"
      >
        <span aria-hidden className="absolute inset-0 transition-[background-color] duration-150 group-hover:bg-white/10" />
        <Plus size={16} className="relative" />
        <span className="relative">{hasLists ? t.board.addAnotherList : t.board.addList}</span>
      </button>
    )
  }

  const submit = () => {
    const n = name.trim()
    if (!n) return
    create.mutate(n)
    setName('')
  }

  return (
    <div className="w-68 shrink-0 rounded-xl bg-column p-2 shadow-tile backdrop-blur">
      <input
        autoFocus
        value={name}
        maxLength={120}
        placeholder={t.board.listName}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit()
          if (e.key === 'Escape') setOpen(false)
        }}
        onBlur={() => !name.trim() && setOpen(false)}
        className="h-9 w-full rounded-lg border border-accent bg-surface px-3 text-sm outline-none focus:ring-2 focus:ring-accent-soft"
      />
      <div className="mt-2 flex items-center gap-1">
        <Button variant="primary" size="sm" onMouseDown={(e) => e.preventDefault()} onClick={submit}>
          {t.board.addList}
        </Button>
        <IconButton label={t.common.cancel} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen(false)}>
          <X size={16} />
        </IconButton>
      </div>
    </div>
  )
}

function BoardSkeleton() {
  return (
    <div className="flex h-full flex-col bg-hover">
      <div className="h-14" />
      <div className="flex gap-3 p-4">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-56 w-68" />
        ))}
      </div>
    </div>
  )
}

/**
 * Full-bleed board background. An uploaded image shows its thumb (or the base
 * color) until the full image has decoded, and a replaced image stays up until
 * the new one is ready. Every change crossfades.
 */
function BoardBackdrop({ board }: { board: Board }) {
  const full = useDecodedImage(board.background_path)
  const thumb = useDecodedImage(full ? null : board.background_thumb_path)
  const ready = full ?? thumb
  const [shown, setShown] = useState<string | null>(ready)
  // Adjusting state during render: hold the previous image while the next one loads.
  const next = board.background_path ? (ready ?? shown) : null
  if (next !== shown) setShown(next)
  return <Crossfade style={boardSurface(board.background, next).style} />
}

/**
 * Signed URL of a background file, returned only once the browser has decoded
 * it. Keyed by path: a re-signed URL keeps the old one until it decodes.
 */
function useDecodedImage(path: string | null): string | null {
  const { data: url } = useSignedUrl(path, 'backgrounds')
  const [decoded, setDecoded] = useState<{ path: string; url: string } | null>(null)
  useEffect(() => {
    if (!path || !url || decoded?.url === url) return
    let live = true
    const img = new Image()
    img.src = url
    img
      .decode()
      .then(() => live && setDecoded({ path, url }))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [path, url, decoded])
  return path && decoded?.path === path ? decoded.url : null
}

interface Layer {
  key: string
  style: CSSProperties
  /** Still fading in (keeps its animation even after a newer layer lands on top). */
  fading: boolean
}

/** Stacked layers: the new background fades in over the old one, then the ones below it go. */
function Crossfade({ style }: { style: CSSProperties }) {
  const key = JSON.stringify(style)
  const [layers, setLayers] = useState<Layer[]>(() => [{ key, style, fading: false }])
  // Adjusting state during render (no effect): a new background starts a fade.
  if (layers[layers.length - 1].key !== key) {
    setLayers([...layers.filter((l) => l.key !== key), { key, style, fading: true }])
  }
  const settle = (done: string) =>
    setLayers((cur) => {
      const i = cur.findIndex((l) => l.key === done)
      return i < 0 ? cur : cur.slice(i).map((l, j) => (j === 0 ? { ...l, fading: false } : l))
    })
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      {layers.map((l) => (
        <div
          key={l.key}
          className="absolute inset-0"
          style={l.fading ? { ...l.style, animation: 'fade-in var(--dur-slow) var(--ease-out) both' } : l.style}
          onAnimationEnd={l.fading ? () => settle(l.key) : undefined}
        />
      ))}
    </div>
  )
}
