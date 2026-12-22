import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Ban, Building2, KeyRound, MoreHorizontal, Pencil, Shield, ShieldOff, Trash2, UserCheck, UserPlus } from 'lucide-react'
import { useAdminAction, useAdminUsers, useAllMemberships, useAllWorkspaces } from '../api/admin'
import { useTeamIndex } from '../api/teams'
import { TeamsAdminSection } from '../components/teams/admin/TeamsAdminSection'
import { UserFunctionsPicker } from '../components/teams/admin/UserFunctionsPicker'
import { Avatar } from '../components/ui/Avatar'
import { Button, IconButton } from '../components/ui/Button'
import { Menu, MenuItem, MenuSeparator } from '../components/ui/Menu'
import { Modal } from '../components/ui/Modal'
import { ErrorState, Skeleton } from '../components/ui/States'
import { inputClass, labelClass } from '../components/ui/fields'
import { getLang, tr, useT } from '../i18n'
import { useAuth } from '../hooks/auth-context'
import { normalizeUsername, USERNAME_RE } from '../lib/auth'
import { sb, unwrap } from '../lib/supabase'
import type { Profile, Role } from '../lib/types'

type Dialog = { kind: 'create' } | { kind: 'edit' | 'password' | 'workspaces' | 'delete'; user: Profile } | null

export function AdminPage() {
  const t = useT()
  const ta = t.admin
  const users = useAdminUsers()
  const action = useAdminAction()
  const team = useTeamIndex()
  const { userId } = useAuth()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [q, setQ] = useState('')
  const term = q.trim().toLocaleLowerCase(getLang())
  const list = (users.data ?? []).filter(
    (u) => !term || u.display_name.toLocaleLowerCase(getLang()).includes(term) || u.username.includes(term) || (u.discord_id ?? '').includes(term),
  )
  const close = () => setDialog(null)

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{ta.title}</h1>
        <span className="text-sm text-muted">{users.data ? ta.accounts(users.data.length) : ''}</span>
        <Button variant="primary" size="sm" className="ml-auto" onClick={() => setDialog({ kind: 'create' })}>
          <UserPlus size={16} /> {ta.newAccount}
        </Button>
      </div>
      <input className={`${inputClass} mb-4 max-w-xs`} placeholder={ta.search} value={q} onChange={(e) => setQ(e.target.value)} />

      {users.isPending ? (
        <div className="space-y-2">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : users.isError ? (
        <ErrorState error={users.error} onRetry={() => users.refetch()} />
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {list.map((u) => {
            const me = u.id === userId
            return (
              <li key={u.id} className={`flex items-center gap-3 px-4 py-3 ${u.disabled ? 'opacity-60' : ''}`}>
                <Avatar name={u.display_name} color={u.avatar_color} path={u.avatar_path} size={34} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 text-sm font-medium">
                    <span className="truncate">{u.display_name}</span>
                    {u.is_admin ? <Badge>{ta.badgeAdmin}</Badge> : null}
                    {u.disabled ? <Badge danger>{ta.badgeDisabled}</Badge> : null}
                    {me ? <span className="text-xs font-normal text-faint">{t.account.you}</span> : null}
                  </p>
                  <p className="truncate text-xs text-faint">
                    @{u.username}
                    {u.discord_id ? ` · Discord ${u.discord_id}` : ''}
                  </p>
                  {team.isLoading || team.isError ? null : <UserFunctionsPicker user={u} team={team} />}
                </div>
                <Menu trigger={<IconButton label={ta.actionsFor(u.display_name)}><MoreHorizontal size={17} /></IconButton>}>
                  <MenuItem icon={<Pencil size={15} />} onSelect={() => setDialog({ kind: 'edit', user: u })}>
                    {ta.edit}
                  </MenuItem>
                  <MenuItem icon={<KeyRound size={15} />} onSelect={() => setDialog({ kind: 'password', user: u })}>
                    {ta.resetPassword}
                  </MenuItem>
                  <MenuItem icon={<Building2 size={15} />} onSelect={() => setDialog({ kind: 'workspaces', user: u })}>
                    {ta.workspaces}
                  </MenuItem>
                  {!me ? (
                    <>
                      <MenuSeparator />
                      <MenuItem
                        icon={u.is_admin ? <ShieldOff size={15} /> : <Shield size={15} />}
                        onSelect={() =>
                          action.mutate(
                            { action: 'set_admin', user_id: u.id, is_admin: !u.is_admin },
                            { onSuccess: () => toast.success(u.is_admin ? ta.adminRemoved : ta.adminGranted) },
                          )
                        }
                      >
                        {u.is_admin ? ta.removeAdmin : ta.makeAdmin}
                      </MenuItem>
                      <MenuItem
                        icon={u.disabled ? <UserCheck size={15} /> : <Ban size={15} />}
                        onSelect={() =>
                          action.mutate(
                            { action: 'set_disabled', user_id: u.id, disabled: !u.disabled },
                            { onSuccess: () => toast.success(u.disabled ? ta.reactivated : ta.deactivated) },
                          )
                        }
                      >
                        {u.disabled ? ta.reactivate : ta.deactivate}
                      </MenuItem>
                      <MenuItem danger icon={<Trash2 size={15} />} onSelect={() => setDialog({ kind: 'delete', user: u })}>
                        {ta.deleteAccount}
                      </MenuItem>
                    </>
                  ) : null}
                </Menu>
              </li>
            )
          })}
          {list.length === 0 ? <li className="px-4 py-8 text-center text-sm text-faint">{ta.noneFound}</li> : null}
        </ul>
      )}

      <TeamsAdminSection team={team} />

      <CreateUserDialog open={dialog?.kind === 'create'} onClose={close} />
      {dialog && dialog.kind === 'edit' ? <EditUserDialog user={dialog.user} onClose={close} /> : null}
      {dialog && dialog.kind === 'password' ? <ResetPasswordDialog user={dialog.user} onClose={close} /> : null}
      {dialog && dialog.kind === 'workspaces' ? <UserWorkspacesDialog user={dialog.user} onClose={close} /> : null}
      {dialog && dialog.kind === 'delete' ? <DeleteUserDialog user={dialog.user} onClose={close} /> : null}
    </div>
  )
}

function Badge({ children, danger }: { children: string; danger?: boolean }) {
  return (
    <span className={`rounded-md border px-1.5 text-xs leading-5 font-medium ${danger ? 'border-danger/30 text-danger' : 'border-line-strong text-muted'}`}>
      {children}
    </span>
  )
}

function FormError({ error }: { error: string | null }) {
  return error ? (
    <p className="mt-3 text-sm text-danger" role="alert">
      {error}
    </p>
  ) : null
}

function validateUsername(raw: string): string | null {
  return USERNAME_RE.test(normalizeUsername(raw)) ? null : tr().account.usernameRule
}

function validateDiscord(raw: string): string | null {
  return !raw.trim() || /^[0-9]{5,25}$/.test(raw.trim()) ? null : tr().account.discordRule
}

function CreateUserDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT()
  const ta = t.admin
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [discord, setDiscord] = useState('')
  const [error, setError] = useState<string | null>(null)
  const action = useAdminAction(true)

  const reset = () => {
    setUsername('')
    setDisplayName('')
    setPassword('')
    setDiscord('')
    setError(null)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const err =
      validateUsername(username) ??
      (displayName.trim() ? null : t.account.displayNameRequired) ??
      (password.length >= 6 ? null : t.errors.passwordShort) ??
      validateDiscord(discord)
    setError(err)
    if (err) return
    action.mutate(
      {
        action: 'create',
        username: normalizeUsername(username),
        display_name: displayName.trim(),
        password,
        discord_id: discord.trim() || null,
      },
      {
        onSuccess: () => {
          toast.success(ta.created(normalizeUsername(username)))
          reset()
          onClose()
        },
        onError: (err2) => setError(err2.message),
      },
    )
  }

  return (
    <Modal
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          reset()
          onClose()
        }
      }}
      title={ta.newAccount}
      description={ta.createDescription}
    >
      <form onSubmit={submit} noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="nu-user">
              {t.account.username}
            </label>
            <input id="nu-user" autoFocus autoCapitalize="none" spellCheck={false} className={inputClass} value={username} onChange={(e) => setUsername(e.target.value)} />
          </div>
          <div>
            <label className={labelClass} htmlFor="nu-name">
              {t.account.displayName}
            </label>
            <input id="nu-name" className={inputClass} maxLength={60} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </div>
          <div>
            <label className={labelClass} htmlFor="nu-pass">
              {ta.initialPassword}
            </label>
            <input id="nu-pass" type="text" autoComplete="off" spellCheck={false} className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div>
            <label className={labelClass} htmlFor="nu-discord">
              {ta.discordOptional}
            </label>
            <input id="nu-discord" inputMode="numeric" className={inputClass} value={discord} onChange={(e) => setDiscord(e.target.value)} />
          </div>
        </div>
        <FormError error={error} />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button type="submit" variant="primary" disabled={action.isPending}>
            {action.isPending ? ta.creating : ta.createAccount}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function EditUserDialog({ user, onClose }: { user: Profile; onClose: () => void }) {
  const t = useT()
  const ta = t.admin
  const [username, setUsername] = useState(user.username)
  const [displayName, setDisplayName] = useState(user.display_name)
  const [discord, setDiscord] = useState(user.discord_id ?? '')
  const [error, setError] = useState<string | null>(null)
  const action = useAdminAction(true)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const err = validateUsername(username) ?? (displayName.trim() ? null : t.account.displayNameRequired) ?? validateDiscord(discord)
    setError(err)
    if (err) return
    const u = normalizeUsername(username)
    const d = discord.trim() || null
    action.mutate(
      {
        action: 'update',
        user_id: user.id,
        ...(u !== user.username ? { username: u } : {}),
        ...(displayName.trim() !== user.display_name ? { display_name: displayName.trim() } : {}),
        ...(d !== user.discord_id ? { discord_id: d } : {}),
      },
      {
        onSuccess: () => {
          toast.success(ta.saved)
          onClose()
        },
        onError: (err2) => setError(err2.message),
      },
    )
  }

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={ta.editTitle(user.username)}>
      <form onSubmit={submit} noValidate>
        <label className={labelClass} htmlFor="eu-name">
          {t.account.displayName}
        </label>
        <input id="eu-name" className={inputClass} maxLength={60} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        <label className={`${labelClass} mt-4`} htmlFor="eu-user">
          {ta.loginUsername}
        </label>
        <input id="eu-user" autoCapitalize="none" spellCheck={false} className={inputClass} value={username} onChange={(e) => setUsername(e.target.value)} />
        {normalizeUsername(username) !== user.username ? (
          <p className="mt-1.5 text-xs text-muted">{ta.usernameChangeNote}</p>
        ) : null}
        <label className={`${labelClass} mt-4`} htmlFor="eu-discord">
          {ta.discordId}
        </label>
        <input id="eu-discord" inputMode="numeric" className={inputClass} placeholder={ta.discordNone} value={discord} onChange={(e) => setDiscord(e.target.value)} />
        <FormError error={error} />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button type="submit" variant="primary" disabled={action.isPending}>
            {t.common.save}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function ResetPasswordDialog({ user, onClose }: { user: Profile; onClose: () => void }) {
  const t = useT()
  const ta = t.admin
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const action = useAdminAction(true)
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={ta.resetTitle(user.username)} description={ta.resetDescription}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (password.length < 6) return setError(t.errors.passwordShort)
          action.mutate(
            { action: 'reset_password', user_id: user.id, password },
            {
              onSuccess: () => {
                toast.success(ta.resetDone)
                onClose()
              },
              onError: (err) => setError(err.message),
            },
          )
        }}
        noValidate
      >
        <label className={labelClass} htmlFor="rp-pass">
          {ta.newPassword}
        </label>
        <input id="rp-pass" autoFocus type="text" autoComplete="off" spellCheck={false} className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} />
        <FormError error={error} />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button type="submit" variant="primary" disabled={action.isPending}>
            {ta.reset}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function DeleteUserDialog({ user, onClose }: { user: Profile; onClose: () => void }) {
  const t = useT()
  const ta = t.admin
  const action = useAdminAction()
  const [typed, setTyped] = useState('')
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={ta.deleteTitle(user.username)}
      description={ta.deleteDescription}
    >
      <label className={labelClass} htmlFor="del-confirm">
        {ta.typeToConfirm(user.username)}
      </label>
      <input id="del-confirm" autoFocus className={inputClass} value={typed} onChange={(e) => setTyped(e.target.value)} />
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {t.common.cancel}
        </Button>
        <Button
          variant="danger"
          disabled={typed.trim() !== user.username || action.isPending}
          onClick={() =>
            action.mutate(
              { action: 'delete', user_id: user.id },
              {
                onSuccess: () => {
                  toast.success(ta.deleted)
                  onClose()
                },
              },
            )
          }
        >
          {ta.deleteAccount}
        </Button>
      </div>
    </Modal>
  )
}

function UserWorkspacesDialog({ user, onClose }: { user: Profile; onClose: () => void }) {
  const t = useT()
  const ta = t.admin
  const workspaces = useAllWorkspaces()
  const memberships = useAllMemberships()
  const qc = useQueryClient()
  const rpc = useMutation({
    mutationFn: async (v: { fn: 'add_workspace_member' | 'set_member_role' | 'remove_member'; ws: string; role?: Role }) =>
      unwrap(
        await sb().rpc(v.fn, v.fn === 'remove_member' ? { p_workspace: v.ws, p_user: user.id } : { p_workspace: v.ws, p_user: user.id, p_role: v.role }),
      ),
    onSettled: (_d, _e, v) => {
      qc.invalidateQueries({ queryKey: ['admin'] })
      qc.invalidateQueries({ queryKey: ['ws', v.ws] })
      qc.invalidateQueries({ queryKey: ['workspaces'] })
    },
  })
  const roleIn = new Map((memberships.data ?? []).filter((m) => m.user_id === user.id).map((m) => [m.workspace_id, m.role]))

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={ta.workspacesTitle(user.display_name)} className="max-w-lg">
      {workspaces.isPending || memberships.isPending ? (
        <div className="space-y-2">
          <Skeleton className="h-11" />
          <Skeleton className="h-11" />
        </div>
      ) : workspaces.isError ? (
        <ErrorState error={workspaces.error} onRetry={() => workspaces.refetch()} />
      ) : workspaces.data.length === 0 ? (
        <p className="py-6 text-center text-sm text-faint">{ta.noWorkspaces}</p>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {workspaces.data.map((ws) => {
            const role = roleIn.get(ws.id)
            return (
              <li key={ws.id} className="flex items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-sm">{ws.name}</span>
                {role ? (
                  <>
                    <select
                      aria-label={ta.roleIn(ws.name)}
                      className={`${inputClass} h-8 w-auto! py-0`}
                      value={role}
                      disabled={rpc.isPending}
                      onChange={(e) => rpc.mutate({ fn: 'set_member_role', ws: ws.id, role: e.target.value as Role })}
                    >
                      {(['owner', 'admin', 'member', 'viewer'] as Role[]).map((r) => (
                        <option key={r} value={r}>
                          {t.roles[r]}
                        </option>
                      ))}
                    </select>
                    <Button size="sm" variant="ghost" disabled={rpc.isPending} onClick={() => rpc.mutate({ fn: 'remove_member', ws: ws.id })}>
                      {ta.remove}
                    </Button>
                  </>
                ) : (
                  <Button size="sm" disabled={rpc.isPending} onClick={() => rpc.mutate({ fn: 'add_workspace_member', ws: ws.id, role: 'member' })}>
                    {ta.add}
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
