import { useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import {
  ChevronDown,
  HelpCircle,
  House,
  Kanban,
  ListTodo,
  LogOut,
  Menu as MenuIcon,
  Milestone,
  Moon,
  Pencil,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Shield,
  Sun,
  Trash2,
  User,
  Users,
} from 'lucide-react'
import { useAuth } from '../hooks/auth-context'
import { useHotkeys, useKeySequence } from '../hooks/useHotkeys'
import { useTheme } from '../hooks/useTheme'
import { sb } from '../lib/supabase'
import { Avatar } from '../components/ui/Avatar'
import { ErrorBoundary } from '../components/ui/ErrorBoundary'
import { IconButton } from '../components/ui/Button'
import { LanguageSwitch } from '../components/ui/LanguageSwitch'
import { MotionSwitch } from '../components/ui/MotionSwitch'
import { ContextMenu, Menu, MenuItem, MenuLabel, MenuSeparator } from '../components/ui/Menu'
import { WorkspaceIcon } from '../components/workspaces/WorkspaceIcon'
import { useMyWorkspaces, useRenameWorkspace, type MyWorkspace } from '../api/workspaces'
import { RenameDialog } from '../components/ui/RenameDialog'
import { useMyTasks } from '../api/releases'
import { isCardDone } from '../lib/done'
import { canManageWorkspace } from '../lib/roles'
import { useT } from '../i18n'
import { SearchDialog } from './SearchDialog'
import { useLiveTopic, useLiveTopics } from '../hooks/useLiveTopic'
import { qk } from '../lib/keys'
import { ShortcutsDialog } from './ShortcutsDialog'
import { NotificationBell } from '../components/notifications/NotificationBell'

const SIDEBAR_KEY = 'sidebar-collapsed'

/** /b/<id>/c/<card> and /b/<id> are the same page. */
function pageKey(path: string): string {
  return path.split('/').slice(0, 3).join('/') + (path.endsWith('/members') ? '/members' : path.endsWith('/settings') ? '/settings' : '')
}
const CLOSED_WS_KEY = 'sidebar-closed-ws'

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Not persisted in private mode.
  }
}

export function AppShell() {
  const t = useT()
  const { profile } = useAuth()
  // Added to or removed from a workspace: refresh the workspace lists.
  useLiveTopic(profile ? `user:${profile.id}` : null, [qk.workspaces, ['ws'], ['b'], ['starred-boards'], ['admin']])
  const [theme, toggleTheme] = useTheme()
  const [searchOpen, setSearchOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [inboxOpen, setInboxOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => readJson(SIDEBAR_KEY, false))
  // The mobile drawer belongs to the page it was opened on, so navigating closes it.
  const [drawerPath, setDrawerPath] = useState<string | null>(null)
  const navigate = useNavigate()
  const location = useLocation()
  // Boards are full-bleed; the sidebar lives on the other pages.
  const onBoard = location.pathname.startsWith('/b/')
  // Keeps the My tasks badge live on every page: my cards (tasks:<me>) plus board
  // archives and update changes (workspace:<ws>), same topics as useMyTasksLive.
  // The My tasks page joins them itself, so skip it there. Channels are shared.
  const myWorkspaces = useMyWorkspaces()
  useLiveTopics(
    profile && location.pathname !== '/me'
      ? [`tasks:${profile.id}`, ...(myWorkspaces.data ?? []).map((w) => `workspace:${w.id}`)]
      : [],
    [qk.myTasks],
  )

  useHotkeys({ '/': () => setSearchOpen(true), '?': () => setHelpOpen(true) })
  useKeySequence({ 'g m': () => navigate('/me'), 'g i': () => setInboxOpen(true) })

  const drawer = drawerPath === location.pathname
  const setDrawer = (open: boolean) => setDrawerPath(open ? location.pathname : null)

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      writeJson(SIDEBAR_KEY, !c)
      return !c
    })
  }

  return (
    <div className="flex h-dvh flex-col">
      <header className="relative z-20 flex h-12 shrink-0 items-center gap-2 border-b border-line bg-surface px-3 sm:px-4">
        {!onBoard ? (
          <IconButton label={t.shell.openMenu} className="md:hidden" onClick={() => setDrawer(true)}>
            <MenuIcon size={16} />
          </IconButton>
        ) : null}
        <Link to="/" className="flex items-center gap-2 rounded-lg px-1.5 py-1 transition-colors duration-(--dur-fast) hover:bg-hover">
          <Logo />
          <span className="hidden text-sm font-medium sm:inline">{t.common.appName}</span>
        </Link>
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="ml-2 flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-well px-3 text-sm text-faint transition-colors duration-(--dur-fast) hover:border-line-strong sm:max-w-80"
          aria-keyshortcuts="/"
        >
          <Search size={16} />
          <span className="truncate">{t.shell.search}</span>
          <kbd className="ml-auto hidden rounded border border-line px-1.5 font-mono text-xs sm:inline">/</kbd>
        </button>
        <div className="ml-auto flex items-center gap-1">
          <NotificationBell open={inboxOpen} onOpenChange={setInboxOpen} />
          <IconButton label={theme === 'dark' ? t.shell.themeLight : t.shell.themeDark} onClick={toggleTheme}>
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </IconButton>
          <IconButton label={t.shell.shortcuts} onClick={() => setHelpOpen(true)} aria-keyshortcuts="?">
            <HelpCircle size={16} />
          </IconButton>
          <Menu
            trigger={
              <button type="button" className="ml-1 rounded-full outline-offset-2" aria-label={t.shell.account}>
                <Avatar name={profile?.display_name} color={profile?.avatar_color} path={profile?.avatar_path} size={30} />
              </button>
            }
          >
            <MenuLabel>
              <span className="block text-sm font-medium text-fg">{profile?.display_name}</span>
              <span className="block">@{profile?.username}</span>
            </MenuLabel>
            <MenuSeparator />
            <MenuItem icon={<User size={16} />} onSelect={() => navigate('/profile')}>
              {t.shell.profile}
            </MenuItem>
            {profile?.is_admin ? (
              <MenuItem icon={<Shield size={16} />} onSelect={() => navigate('/admin')}>
                {t.shell.admin}
              </MenuItem>
            ) : null}
            <MenuSeparator />
            <div className="px-2 py-1.5" onKeyDown={(e) => e.stopPropagation()}>
              <p className="mb-1.5 text-xs text-faint">{t.common.language}</p>
              <LanguageSwitch />
              <p className="mb-1.5 mt-3 text-xs text-faint">{t.common.animations}</p>
              <MotionSwitch />
            </div>
            <MenuSeparator />
            <MenuItem icon={<LogOut size={16} />} onSelect={() => sb().auth.signOut()}>
              {t.shell.signOut}
            </MenuItem>
          </Menu>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        {!onBoard ? (
          <>
            <aside
              aria-label={t.shell.sidebar}
              className={`hidden shrink-0 border-r border-line bg-surface transition-[width] duration-(--dur-base) ease-(--ease-out) md:block ${collapsed ? 'w-14' : 'w-64'}`}
            >
              <Sidebar collapsed={collapsed} onToggle={toggleCollapsed} />
            </aside>
            {drawer ? (
              <div className="fixed inset-0 z-40 md:hidden">
                <div className="anim-fade absolute inset-0 bg-scrim" data-state="open" onClick={() => setDrawer(false)} />
                <aside aria-label={t.shell.sidebar} className="anim-drawer absolute inset-y-0 left-0 w-72 border-r border-line bg-surface shadow-pop">
                  <Sidebar collapsed={false} />
                </aside>
              </div>
            ) : null}
          </>
        ) : null}
        <main className={`min-h-0 min-w-0 flex-1 overflow-y-auto ${onBoard ? '' : '[scrollbar-gutter:stable]'}`}>
          {/* Re-keyed per page (not per card), so opening a card keeps the board. */}
          <div key={pageKey(location.pathname)} className={onBoard ? 'h-full' : 'anim-page min-h-full'}>
            {/* A crash shows an error in the page area only; the keyed div above remounts it on another page. */}
            <ErrorBoundary>
              <Outlet />
            </ErrorBoundary>
          </div>
        </main>
      </div>
      <SearchDialog open={searchOpen} onOpenChange={setSearchOpen} />
      <ShortcutsDialog open={helpOpen} onOpenChange={setHelpOpen} />
    </div>
  )
}

const navRow =
  'flex h-8 items-center gap-2.5 rounded-lg px-2 text-sm transition-colors duration-(--dur-fast) hover:bg-hover'
const navActive = ({ isActive }: { isActive: boolean }) =>
  `${navRow} ${isActive ? 'bg-accent-soft text-accent-text' : 'text-muted hover:text-fg'}`

function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle?: () => void }) {
  const t = useT()
  const { profile } = useAuth()
  const workspaces = useMyWorkspaces()
  // Open cards with me, from the same cache as the My tasks page.
  const tasks = useMyTasks()
  const openTasks = (tasks.data?.cards ?? []).filter((c) => !isCardDone(c, c.list)).length
  const [closed, setClosed] = useState<string[]>(() => readJson(CLOSED_WS_KEY, []))

  const toggleWs = (id: string) => {
    setClosed((c) => {
      const next = c.includes(id) ? c.filter((x) => x !== id) : [...c, id]
      writeJson(CLOSED_WS_KEY, next)
      return next
    })
  }

  if (collapsed) {
    return (
      <nav className="flex h-full flex-col items-center gap-1 overflow-y-auto py-3">
        <NavLink to="/" end title={t.shell.home} aria-label={t.shell.home} className={({ isActive }) => `${navActive({ isActive })} w-9 justify-center px-0`}>
          <House size={16} />
        </NavLink>
        <NavLink
          to="/me"
          title={openTasks ? `${t.myTasks.title} (${t.myTasks.openBadge(openTasks)})` : t.myTasks.title}
          aria-label={openTasks ? `${t.myTasks.title}, ${t.myTasks.openBadge(openTasks)}` : t.myTasks.title}
          className={({ isActive }) => `${navActive({ isActive })} relative w-9 justify-center px-0`}
        >
          <ListTodo size={16} />
          {openTasks ? (
            <span aria-hidden className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-accent" />
          ) : null}
        </NavLink>
        <div className="my-2 h-px w-6 bg-line" />
        {(workspaces.data ?? []).map((ws) => (
          <WorkspaceContextMenu key={ws.id} ws={ws}>
            <NavLink to={`/w/${ws.id}`} title={ws.name} aria-label={ws.name} className="rounded-lg p-1 transition-colors duration-(--dur-fast) hover:bg-hover">
              <WorkspaceIcon ws={ws} size={28} />
            </NavLink>
          </WorkspaceContextMenu>
        ))}
        {onToggle ? (
          <div className="mt-auto pt-2">
            <IconButton label={t.shell.expand} onClick={onToggle}>
              <PanelLeftOpen size={16} />
            </IconButton>
          </div>
        ) : null}
      </nav>
    )
  }

  return (
    <nav className="flex h-full flex-col overflow-y-auto px-3 py-3">
      <div className="space-y-0.5">
        <NavLink to="/" end className={navActive}>
          <House size={16} />
          {t.shell.home}
        </NavLink>
        <NavLink to="/me" className={navActive}>
          <ListTodo size={16} />
          <span className="min-w-0 flex-1 truncate">{t.myTasks.title}</span>
          {openTasks ? (
            <span
              className="min-w-5 rounded-full bg-hover px-1.5 text-center font-mono text-xs leading-5 tabular-nums"
              aria-label={t.myTasks.openBadge(openTasks)}
            >
              {openTasks > 99 ? '99+' : openTasks}
            </span>
          ) : null}
        </NavLink>
        {profile?.is_admin ? (
          <NavLink to="/admin" className={navActive}>
            <Shield size={16} />
            {t.shell.admin}
          </NavLink>
        ) : null}
      </div>
      <p className="mt-6 mb-2 px-2 text-xs font-medium text-faint">{t.shell.workspaces}</p>
      <ul className="space-y-0.5">
        {(workspaces.data ?? []).map((ws) => (
          <SidebarWorkspace key={ws.id} ws={ws} open={!closed.includes(ws.id)} onToggle={() => toggleWs(ws.id)} />
        ))}
      </ul>
      {onToggle ? (
        <div className="mt-auto flex justify-end pt-3">
          <IconButton label={t.shell.collapse} onClick={onToggle}>
            <PanelLeftClose size={16} />
          </IconButton>
        </div>
      ) : null}
    </nav>
  )
}

function SidebarWorkspace({ ws, open, onToggle }: { ws: MyWorkspace; open: boolean; onToggle: () => void }) {
  const t = useT()
  const sub = ({ isActive }: { isActive: boolean }) => `${navActive({ isActive })} pl-9`
  return (
    <li>
      <WorkspaceContextMenu ws={ws}>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-label={t.shell.toggleWorkspace(ws.name)}
          className={`${navRow} w-full text-fg`}
        >
          <WorkspaceIcon ws={ws} size={20} />
          <span className="min-w-0 flex-1 truncate text-left">{ws.name}</span>
          <ChevronDown
            size={16}
            className={`shrink-0 text-faint transition-transform duration-(--dur-base) ease-(--ease-out) ${open ? '' : '-rotate-90'}`}
          />
        </button>
      </WorkspaceContextMenu>
      <div className={`grid transition-[grid-template-rows,opacity] duration-(--dur-base) ease-(--ease-out) ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
        <div className="overflow-hidden">
          <div className="space-y-0.5 py-0.5">
            <NavLink to={`/w/${ws.id}`} end className={sub} tabIndex={open ? 0 : -1}>
              <Kanban size={16} />
              {t.workspaceHeader.boards}
            </NavLink>
            <NavLink to={`/w/${ws.id}/updates`} className={sub} tabIndex={open ? 0 : -1}>
              <Milestone size={16} />
              {t.releases.updates}
            </NavLink>
            <NavLink to={`/w/${ws.id}/members`} className={sub} tabIndex={open ? 0 : -1}>
              <Users size={16} />
              {t.workspaceHeader.members}
            </NavLink>
            <NavLink to={`/w/${ws.id}/settings`} className={sub} tabIndex={open ? 0 : -1}>
              <Settings size={16} />
              {t.workspaceHeader.settings}
            </NavLink>
          </div>
        </div>
      </div>
    </li>
  )
}

/** Right-click menu around a sidebar workspace (open and collapsed sidebar), with its rename dialog. */
function WorkspaceContextMenu({ ws, children }: { ws: MyWorkspace; children: ReactNode }) {
  const t = useT()
  // Lives here, not in the menu items: those unmount when the menu closes.
  const [renaming, setRenaming] = useState(false)
  const rename = useRenameWorkspace(ws.id)
  return (
    <>
      <RenameDialog
        open={renaming}
        onOpenChange={setRenaming}
        title={t.workspaceHeader.rename}
        label={t.workspaceHeader.name}
        value={ws.name}
        onSave={(name) => rename.mutate(name)}
      />
      <ContextMenu menu={<WorkspaceNavItems ws={ws} onRename={() => requestAnimationFrame(() => setRenaming(true))} />}>{children}</ContextMenu>
    </>
  )
}

/**
 * Right-click menu of a sidebar workspace: its pages, then rename (managers)
 * and delete (site admins; it opens Settings, where deleting asks for the name).
 */
function WorkspaceNavItems({ ws, onRename }: { ws: MyWorkspace; onRename: () => void }) {
  const t = useT()
  const { profile } = useAuth()
  const navigate = useNavigate()
  const canManage = canManageWorkspace(ws, !!profile?.is_admin)
  return (
    <>
      <MenuItem icon={<Kanban size={16} />} onSelect={() => navigate(`/w/${ws.id}`)}>
        {t.workspaceHeader.boards}
      </MenuItem>
      <MenuItem icon={<Milestone size={16} />} onSelect={() => navigate(`/w/${ws.id}/updates`)}>
        {t.releases.updates}
      </MenuItem>
      <MenuItem icon={<Users size={16} />} onSelect={() => navigate(`/w/${ws.id}/members`)}>
        {t.workspaceHeader.members}
      </MenuItem>
      <MenuItem icon={<Settings size={16} />} onSelect={() => navigate(`/w/${ws.id}/settings`)}>
        {t.workspaceHeader.settings}
      </MenuItem>
      {canManage ? (
        <>
          <MenuSeparator />
          <MenuItem icon={<Pencil size={16} />} onSelect={onRename}>
            {t.workspaceHeader.rename}
          </MenuItem>
          {profile?.is_admin ? (
            <MenuItem danger icon={<Trash2 size={16} />} onSelect={() => navigate(`/w/${ws.id}/settings`)}>
              {t.workspaceHeader.delete}
            </MenuItem>
          ) : null}
        </>
      ) : null}
    </>
  )
}

/** A kanban board seen from above: three columns of cards, the middle one shorter. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <rect x="1" y="1" width="22" height="22" rx="6" fill="var(--accent)" />
      <rect x="5" y="5.5" width="4" height="11" rx="1.25" fill="white" />
      <rect x="10" y="5.5" width="4" height="6.5" rx="1.25" fill="white" opacity="0.8" />
      <rect x="15" y="5.5" width="4" height="13" rx="1.25" fill="white" opacity="0.6" />
    </svg>
  )
}
