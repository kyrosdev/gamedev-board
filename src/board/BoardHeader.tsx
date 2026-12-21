import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Activity as ActivityIcon, Archive, ArchiveRestore, ChevronLeft, Eye, Milestone, MoreHorizontal, Palette, Settings2, Star, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { useDeleteBoard, useStars, useToggleStar, useUpdateBoard, useWorkspace } from '../api/workspaces'
import { Avatar } from '../components/ui/Avatar'
import { Button, IconButton } from '../components/ui/Button'
import { Confirm } from '../components/ui/Confirm'
import { Menu, MenuItem, MenuSeparator } from '../components/ui/Menu'
import { Pop } from '../components/ui/Pop'
import { useAuth } from '../hooks/auth-context'
import type { PresenceUser } from '../hooks/useLiveTopic'
import { useT } from '../i18n'
import type { ReleaseFocus } from '../lib/focus'
import { labelCss, labelInkFor } from '../lib/palette'
import type { Board, Label, Release, WorkspaceMember } from '../lib/types'
import { BackgroundPicker } from './BackgroundPicker'
import { FilterPopover, ReleaseFocusOptions } from './FilterPopover'
import type { BoardFilter } from './filters'

interface BoardHeaderProps {
  board: Board
  present: PresenceUser[]
  filter: BoardFilter
  onFilterChange: (f: BoardFilter) => void
  filterOpen: boolean
  onFilterOpenChange: (open: boolean) => void
  labels: Label[]
  members: WorkspaceMember[]
  onOpenPanel: (panel: 'archive' | 'activity') => void
  /** Updates of the workspace; focus is already resolved (resolveReleaseFocus). */
  releases: Release[]
  focus: ReleaseFocus
  dim: boolean
  onFocusChange: (f: ReleaseFocus) => void
  onDimChange: (d: boolean) => void
  focusOpen: boolean
  onFocusOpenChange: (open: boolean) => void
  /** Visible of total open cards, shown while a focus or filter is active. */
  count: { shown: number; total: number } | null
  /** False for viewers: no rename, background, archive or delete; a "view only" pill instead. */
  canEdit: boolean
}

export function BoardHeader(props: BoardHeaderProps) {
  const { board } = props
  const t = useT()
  const navigate = useNavigate()
  const { profile, userId } = useAuth()
  const workspace = useWorkspace(board.workspace_id)
  const stars = useStars()
  const toggleStar = useToggleStar()
  const update = useUpdateBoard()
  const del = useDeleteBoard()
  const [pickerOpen, setPickerOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const starred = stars.data?.has(board.id) ?? false
  // Same rule as the RLS policy: workspace owners/admins and site admins.
  const myRole = props.members.find((m) => m.user_id === userId)?.role
  const canDelete = !!profile?.is_admin || myRole === 'owner' || myRole === 'admin'
  const canEdit = props.canEdit

  // Open dialogs after the menu has closed and handed focus back, so the
  // two Radix layers do not fight over focus and body pointer-events.
  const afterMenu = (fn: () => void) => () => requestAnimationFrame(fn)

  const remove = () =>
    del
      .mutateAsync(board)
      .then(() => {
        toast.success(t.boardHeader.deleted)
        navigate(`/w/${board.workspace_id}`, { replace: true })
      })
      // Failures already show a toast (mutation cache).
      .catch(() => undefined)

  return (
    <header className="relative flex min-h-14 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 bg-chrome px-3 py-2 text-white backdrop-blur-md sm:px-4">
      <Link
        to={`/w/${board.workspace_id}`}
        className="inline-flex h-8 items-center gap-1 rounded-lg px-1.5 text-sm text-white/80 transition-[background-color,color] duration-150 hover:bg-white/15 hover:text-white"
        title={t.boardHeader.backToWorkspace}
      >
        <ChevronLeft size={16} />
        <span className="hidden max-w-40 truncate md:inline">{workspace.data?.name ?? t.boardHeader.workspace}</span>
      </Link>
      <BoardName board={board} canEdit={canEdit} onRename={(name) => update.mutate({ board, patch: { name } })} />
      {!canEdit ? (
        <span
          title={t.ctxCards.viewOnlyTitle}
          className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-white/15 px-2 text-xs text-white/80"
        >
          <Eye size={13} aria-hidden />
          {t.ctxCards.viewOnly}
        </span>
      ) : null}
      <IconButton
        variant="onColor"
        label={starred ? t.boardHeader.unstar : t.boardHeader.star}
        aria-pressed={starred}
        onClick={() => toggleStar.mutate({ boardId: board.id, starred: !starred })}
      >
        <Star size={16} className={starred ? 'fill-amber-300 text-amber-300' : ''} />
      </IconButton>
      {props.releases.length || props.focus !== 'all' ? (
        <FocusSelector
          wsId={board.workspace_id}
          releases={props.releases}
          focus={props.focus}
          dim={props.dim}
          onFocusChange={props.onFocusChange}
          onDimChange={props.onDimChange}
          open={props.focusOpen}
          onOpenChange={props.onFocusOpenChange}
          tone="onColor"
        />
      ) : null}
      {props.count ? (
        <span
          className="px-1 font-mono text-xs text-white/80 tabular-nums"
          title={t.releaseFocus.countLabel(props.count.shown, props.count.total)}
        >
          <span className="sr-only">{t.releaseFocus.countLabel(props.count.shown, props.count.total)}</span>
          <span aria-hidden>{t.releaseFocus.count(props.count.shown, props.count.total)}</span>
        </span>
      ) : null}

      <div className="ml-auto flex items-center gap-1">
        <MemberStack members={props.members} present={props.present} workspaceId={board.workspace_id} />
        <span aria-hidden className="mx-1 h-5 w-px bg-white/20" />
        <FilterPopover
          filter={props.filter}
          onChange={props.onFilterChange}
          labels={props.labels}
          members={props.members}
          releases={props.releases}
          focus={props.focus}
          onFocusChange={props.onFocusChange}
          open={props.filterOpen}
          onOpenChange={props.onFilterOpenChange}
        />
        <Button variant="onColor" size="sm" onClick={() => props.onOpenPanel('activity')}>
          <ActivityIcon size={16} />
          <span className="hidden sm:inline">{t.boardHeader.activity}</span>
        </Button>
        <Menu
          trigger={
            <IconButton variant="onColor" label={t.boardHeader.menu}>
              <MoreHorizontal size={16} />
            </IconButton>
          }
        >
          {canEdit ? (
            <MenuItem icon={<Palette size={16} />} onSelect={afterMenu(() => setPickerOpen(true))}>
              {t.boardHeader.changeBackground}
            </MenuItem>
          ) : null}
          <MenuItem icon={<Archive size={16} />} onSelect={() => props.onOpenPanel('archive')}>
            {t.boardHeader.archivedItems}
          </MenuItem>
          {canEdit || canDelete ? <MenuSeparator /> : null}
          {!canEdit ? null : board.archived_at ? (
            <MenuItem icon={<ArchiveRestore size={16} />} onSelect={() => update.mutate({ board, patch: { archived_at: null } })}>
              {t.boardHeader.restore}
            </MenuItem>
          ) : (
            <MenuItem
              danger
              icon={<Archive size={16} />}
              onSelect={() => update.mutate({ board, patch: { archived_at: new Date().toISOString() } })}
            >
              {t.boardHeader.archive}
            </MenuItem>
          )}
          {canDelete ? (
            <MenuItem danger icon={<Trash2 size={16} />} onSelect={afterMenu(() => setConfirmDelete(true))}>
              {t.boardHeader.delete}
            </MenuItem>
          ) : null}
        </Menu>
      </div>

      {canEdit ? <BackgroundPicker board={board} open={pickerOpen} onOpenChange={setPickerOpen} /> : null}
      {canDelete ? (
        <Confirm
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          title={t.boardHeader.deleteTitle(board.name)}
          description={t.boardHeader.deleteText}
          confirmLabel={t.boardHeader.delete}
          onConfirm={remove}
        />
      ) : null}
    </header>
  )
}

interface FocusSelectorProps {
  wsId: string
  releases: Release[]
  /** Resolved focus (resolveReleaseFocus). */
  focus: ReleaseFocus
  dim: boolean
  onFocusChange: (f: ReleaseFocus) => void
  onDimChange: (d: boolean) => void
  open: boolean
  onOpenChange: (open: boolean) => void
  /** onColor: on a board background; surface: on a normal page. */
  tone: 'onColor' | 'surface'
}

/**
 * Update focus selector (hotkey u). With no focus it is a quiet "Update: All"
 * button; with a focus it becomes a colored chip with an x to clear, so a
 * forgotten focus never hides cards silently.
 */
export function FocusSelector({ wsId, releases, focus, dim, onFocusChange, onDimChange, open, onOpenChange, tone }: FocusSelectorProps) {
  const t = useT()
  const current = focus === 'all' || focus === 'none' ? null : (releases.find((r) => r.id === focus) ?? null)
  const name = focus === 'all' ? t.releases.all : focus === 'none' ? t.releases.backlog : (current?.name ?? t.releases.update)
  const onColor = tone === 'onColor'
  // The trigger is a different element with and without a focus (button vs chip), so the
  // focused one unmounts on a change: hand keyboard focus to the new trigger next frame.
  const triggerRef = useRef<HTMLButtonElement>(null)
  const change = (f: ReleaseFocus) => {
    onFocusChange(f)
    requestAnimationFrame(() => triggerRef.current?.focus())
  }

  const content = (
    <>
      <ReleaseFocusOptions
        releases={releases}
        focus={focus}
        onChange={(f) => {
          change(f)
          onOpenChange(false)
        }}
      />
      <div className="mt-2 border-t border-line pt-2">
        <p className="mb-1 px-1 text-xs font-medium text-faint">{t.releaseFocus.outside}</p>
        <div role="group" aria-label={t.releaseFocus.outside} className="grid grid-cols-2 gap-0.5 rounded-lg bg-well p-0.5">
          {([false, true] as const).map((d) => (
            <button
              key={String(d)}
              type="button"
              aria-pressed={dim === d}
              onClick={() => onDimChange(d)}
              className={`h-7 rounded-md text-sm transition-[background-color,color,box-shadow] duration-150 ${dim === d ? 'bg-surface font-medium text-fg shadow-tile' : 'text-muted hover:text-fg'}`}
            >
              {d ? t.releaseFocus.dim : t.releaseFocus.hide}
            </button>
          ))}
        </div>
        <Link
          to={`/w/${wsId}/updates`}
          className="mt-2 flex h-8 items-center gap-2 rounded-md px-2 text-sm text-muted transition-[background-color,color] duration-150 hover:bg-hover hover:text-fg"
        >
          <Settings2 size={14} />
          {t.releaseFocus.manage}
        </Link>
      </div>
    </>
  )

  if (focus === 'all') {
    return (
      <Pop
        title={t.releaseFocus.title}
        open={open}
        onOpenChange={onOpenChange}
        align="start"
        width="w-72"
        trigger={
          <Button
            ref={triggerRef}
            variant={onColor ? 'onColor' : 'secondary'}
            size="sm"
            aria-keyshortcuts="u"
            title={t.releaseFocus.triggerTitle}
          >
            <Milestone size={16} />
            <span className={onColor ? 'hidden sm:inline' : ''}>{t.releaseFocus.trigger(name)}</span>
          </Button>
        }
      >
        {content}
      </Pop>
    )
  }

  // Release colors through labelCss; backlog gets a neutral dashed chip.
  const chipStyle = current ? { background: labelCss(current.color), color: labelInkFor(current.color) } : undefined
  const neutral = onColor ? 'border border-dashed border-white/50 bg-white/15 text-white' : 'border border-dashed border-line-strong bg-hover text-fg'
  return (
    <span
      key={focus}
      className={`inline-flex h-7 max-w-64 items-center rounded-full shadow-tile ${current ? '' : neutral}`}
      style={{ ...chipStyle, animation: 'pop-in var(--dur-base) var(--ease-back)' }}
    >
      <Pop
        title={t.releaseFocus.title}
        open={open}
        onOpenChange={onOpenChange}
        align="start"
        width="w-72"
        trigger={
          <button
            ref={triggerRef}
            type="button"
            aria-keyshortcuts="u"
            title={t.releaseFocus.chipTitle(current?.version ? `${name} ${current.version}` : name)}
            className="flex h-full min-w-0 items-center gap-1.5 rounded-l-full pr-1 pl-2.5 text-sm font-medium transition-[background-color] duration-150 hover:bg-black/10"
          >
            <Milestone size={14} className="shrink-0 opacity-80" />
            <span className="truncate">{name}</span>
            {current?.version ? <span className="shrink-0 font-mono text-xs opacity-80 tabular-nums">{current.version}</span> : null}
          </button>
        }
      >
        {content}
      </Pop>
      <button
        type="button"
        onClick={() => change('all')}
        aria-label={t.releaseFocus.clear}
        title={t.releaseFocus.clear}
        className="flex h-full shrink-0 items-center rounded-r-full pr-2 pl-1 opacity-80 transition-[background-color,opacity] duration-150 hover:bg-black/10 hover:opacity-100"
      >
        <X size={14} />
      </button>
    </span>
  )
}

const MAX_AVATARS = 5

interface StackPerson {
  id: string
  name: string | undefined
  color: string | undefined
  path: string | null | undefined
  here: boolean
}

/** Workspace members, people viewing the board first (with a dot). Links to the members page. */
function MemberStack({ members, present, workspaceId }: { members: WorkspaceMember[]; present: PresenceUser[]; workspaceId: string }) {
  const t = useT()
  const here = new Set(present.map((p) => p.user_id))
  const known = new Set(members.map((m) => m.user_id))
  const people: StackPerson[] = [
    ...members.map((m) => ({
      id: m.user_id,
      name: m.profiles?.display_name,
      color: m.profiles?.avatar_color,
      path: m.profiles?.avatar_path,
      here: here.has(m.user_id),
    })),
    // Site admins can open a board without being members.
    ...present.filter((p) => !known.has(p.user_id)).map((p) => ({ id: p.user_id, name: p.name, color: p.color, path: null, here: true })),
  ].sort((a, b) => Number(b.here) - Number(a.here))
  if (!people.length) return null
  const shown = people.slice(0, MAX_AVATARS)
  const extra = people.length - shown.length

  return (
    <Link
      to={`/w/${workspaceId}/members`}
      title={t.boardHeader.members}
      className="flex h-8 items-center rounded-full px-1 transition-[background-color] duration-150 hover:bg-white/15"
    >
      <span className="sr-only">{t.boardHeader.members}</span>
      <span className="flex -space-x-1.5">
        {shown.map((p) => (
          <span key={p.id} className="relative">
            <Avatar name={p.name} color={p.color} path={p.path} size={28} className="ring-2 ring-black/30" />
            {p.here ? (
              <span
                role="img"
                aria-label={t.boardHeader.viewing}
                title={t.boardHeader.viewing}
                className="absolute right-0 bottom-0 size-2 rounded-full bg-success ring-2 ring-black/40"
              />
            ) : null}
          </span>
        ))}
        {extra > 0 ? (
          <span className="relative flex size-7 items-center justify-center rounded-full bg-black/40 font-mono text-xs tabular-nums ring-2 ring-black/30">
            +{extra}
          </span>
        ) : null}
      </span>
    </Link>
  )
}

function BoardName({ board, canEdit, onRename }: { board: Board; canEdit: boolean; onRename: (name: string) => void }) {
  const t = useT()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(board.name)
  if (!canEdit) {
    return <h1 className="flex h-8 max-w-[60vw] items-center px-2 text-base font-semibold"><span className="truncate">{board.name}</span></h1>
  }
  if (editing) {
    const save = () => {
      setEditing(false)
      const n = name.trim()
      if (n && n !== board.name) onRename(n)
    }
    return (
      <input
        autoFocus
        value={name}
        maxLength={120}
        onChange={(e) => setName(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save()
          if (e.key === 'Escape') setEditing(false)
        }}
        aria-label={t.boardHeader.name}
        className="h-8 w-64 max-w-[60vw] rounded-lg bg-surface px-2 text-base font-semibold text-fg outline-none focus:ring-2 focus:ring-accent"
      />
    )
  }
  return (
    <h1>
      <button
        type="button"
        onClick={() => {
          setName(board.name)
          setEditing(true)
        }}
        className="h-8 max-w-[60vw] truncate rounded-lg px-2 text-base font-semibold transition-[background-color] duration-150 hover:bg-white/15"
        title={t.boardHeader.rename}
      >
        {board.name}
      </button>
    </h1>
  )
}
