import { useState } from 'react'
import { NavLink } from 'react-router'
import { Lock, Pencil } from 'lucide-react'
import { useRenameWorkspace, type MyWorkspace } from '../api/workspaces'
import { IconButton } from '../components/ui/Button'
import { inputClass } from '../components/ui/fields'
import { WorkspaceIcon } from '../components/workspaces/WorkspaceIcon'
import { useAuth } from '../hooks/auth-context'
import { canManageWorkspace } from '../lib/roles'
import { useT } from '../i18n'
import { useSignedUrl } from '../lib/images'
import type { Workspace } from '../lib/types'

export function WorkspaceHeader({ ws, mine, boardCount }: { ws: Workspace; mine: MyWorkspace | undefined; boardCount?: number }) {
  const all = useT()
  const t = all.workspaceHeader
  const updatesLabel = all.releases.updates
  const { profile } = useAuth()
  const canRename = canManageWorkspace(mine, !!profile?.is_admin)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(ws.name)
  const rename = useRenameWorkspace(ws.id)
  const banner = useSignedUrl(ws.banner_path, 'backgrounds')

  const save = () => {
    setEditing(false)
    const n = name.trim()
    if (n && n !== ws.name) rename.mutate(n)
    else setName(ws.name)
  }

  const tab = ({ isActive }: { isActive: boolean }) =>
    `inline-flex h-10 shrink-0 items-center border-b-2 px-1 text-sm font-medium whitespace-nowrap transition-colors duration-(--dur-fast) ${isActive ? 'border-accent text-fg' : 'border-transparent text-muted hover:text-fg'}`

  return (
    <div className="mb-8 border-b border-line">
      {ws.banner_path ? (
        <div className="mb-5 h-32 overflow-hidden rounded-xl bg-well sm:h-40">
          {banner.data ? <img src={banner.data} alt="" className="anim-fade-img h-full w-full object-cover" /> : null}
        </div>
      ) : null}
      <div className="flex items-center gap-4 pb-5">
        <WorkspaceIcon ws={ws} size={56} className="shadow-tile" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            {editing ? (
              <input
                autoFocus
                className={`${inputClass} max-w-sm text-lg font-medium`}
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
                onBlur={save}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') save()
                  if (e.key === 'Escape') {
                    setName(ws.name)
                    setEditing(false)
                  }
                }}
                aria-label={t.name}
              />
            ) : (
              <h1 className="min-w-0 truncate text-xl font-medium">{ws.name}</h1>
            )}
            {canRename && !editing ? (
              <IconButton
                label={t.rename}
                onClick={() => {
                  setName(ws.name)
                  setEditing(true)
                }}
              >
                <Pencil size={16} />
              </IconButton>
            ) : null}
          </div>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
            <Lock size={14} className="shrink-0 text-faint" />
            <span className="truncate">{t.privacy}</span>
            {boardCount !== undefined ? (
              <span className="hidden shrink-0 font-mono text-xs text-faint tabular-nums sm:inline">· {t.boardCount(boardCount)}</span>
            ) : null}
          </p>
        </div>
      </div>
      {/* Four tabs do not fit a phone in pt-BR: tighter gap, then a horizontal scroll. */}
      <nav className="flex gap-4 overflow-x-auto [scrollbar-width:none] sm:gap-6 [&::-webkit-scrollbar]:hidden">
        <NavLink to={`/w/${ws.id}`} end className={tab}>
          {t.boards}
        </NavLink>
        <NavLink to={`/w/${ws.id}/updates`} className={tab}>
          {updatesLabel}
        </NavLink>
        <NavLink to={`/w/${ws.id}/members`} className={tab}>
          {t.members}
        </NavLink>
        <NavLink to={`/w/${ws.id}/settings`} className={tab}>
          {t.settings}
        </NavLink>
      </nav>
    </div>
  )
}
