import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { UserPlus } from 'lucide-react'
import { useTeamIndex } from '../api/teams'
import { useAddMember, useDirectory, useLeaveWorkspace, useMembers, useMyWorkspaces, useRemoveMember, useSetMemberRole, useWorkspace } from '../api/workspaces'
import { getLang, useT } from '../i18n'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { Confirm } from '../components/ui/Confirm'
import { FunctionChip } from '../components/teams/FunctionChip'
import { Modal } from '../components/ui/Modal'
import { EmptyState, ErrorState, Skeleton } from '../components/ui/States'
import { inputClass, labelClass } from '../components/ui/fields'
import { useAuth } from '../hooks/auth-context'
import type { Role } from '../lib/types'
import { WorkspaceHeader } from './WorkspaceHeader'
import { useLiveTopic } from '../hooks/useLiveTopic'
import { qk } from '../lib/keys'

// Listed in this order everywhere a role is picked or explained.
const ROLE_ORDER: Role[] = ['owner', 'admin', 'member', 'viewer']

export function MembersPage() {
  const t = useT()
  const { wsId = '' } = useParams()
  const { userId, profile } = useAuth()
  const ws = useWorkspace(wsId)
  const mine = useMyWorkspaces()
  const members = useMembers(wsId)
  const setRole = useSetMemberRole(wsId)
  const remove = useRemoveMember(wsId)
  const leave = useLeaveWorkspace(wsId)
  const navigate = useNavigate()
  const [adding, setAdding] = useState(false)
  const team = useTeamIndex()
  // A person's functions changing also arrives as a profiles change on this topic.
  useLiveTopic(wsId ? `workspace:${wsId}` : null, [qk.workspaces, qk.workspace(wsId), qk.directory(wsId), qk.profileFunctions])

  if (ws.isPending) return <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6"><Skeleton className="h-10 w-64" /></div>
  if (ws.isError) return <ErrorState error={ws.error} onRetry={() => ws.refetch()} />
  if (!ws.data) {
    return (
      <EmptyState title={t.workspace.notFound} action={<Link to="/"><Button>{t.workspace.goHome}</Button></Link>}>
        {t.workspace.notFoundText}
      </EmptyState>
    )
  }

  const myRole = mine.data?.find((w) => w.id === wsId)?.role
  const siteAdmin = !!profile?.is_admin
  const canManage = siteAdmin || myRole === 'owner' || myRole === 'admin'
  const canSetRoles = siteAdmin || myRole === 'owner'
  // Same rules as set_member_role: only site admins grant or change "Dono".
  const grantable = ROLE_ORDER.filter((r) => r !== 'owner' || siteAdmin)
  const list = members.data ?? []

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <WorkspaceHeader ws={ws.data} mine={mine.data?.find((w) => w.id === wsId)} />
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">
          {t.members.title} <span className="font-normal text-muted">({list.length})</span>
        </h2>
        {canManage ? (
          <Button variant="primary" size="sm" onClick={() => setAdding(true)}>
            <UserPlus size={16} /> {t.members.add}
          </Button>
        ) : null}
      </div>

      {members.isPending ? (
        <div className="space-y-2">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : members.isError ? (
        <ErrorState error={members.error} onRetry={() => members.refetch()} />
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {list.map((m) => {
            const me = m.user_id === userId
            const fns = team.functionsOf(m.user_id)
            return (
              <li key={m.user_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <Avatar name={m.profiles?.display_name} color={m.profiles?.avatar_color} path={m.profiles?.avatar_path} size={34} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {m.profiles?.display_name ?? t.common.formerMember}
                    {me ? <span className="font-normal text-muted"> {t.account.you}</span> : null}
                  </p>
                  <p className="truncate text-xs text-faint">@{m.profiles?.username}</p>
                  {fns.length ? (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {fns.map((f) => (
                        <FunctionChip key={f.id} fn={f} />
                      ))}
                    </div>
                  ) : null}
                </div>
                {canSetRoles && !me && (m.role !== 'owner' || siteAdmin) ? (
                  <select
                    aria-label={t.members.roleOf(m.profiles?.display_name ?? t.members.unknownMember)}
                    className={`${inputClass} h-8 w-auto! py-0`}
                    value={m.role}
                    onChange={(e) => setRole.mutate({ userId: m.user_id, role: e.target.value as Role })}
                  >
                    {grantable.map((r) => (
                      <option key={r} value={r}>
                        {t.roles[r]}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="rounded-md bg-hover px-2 py-1 text-xs font-medium text-muted">{t.roles[m.role]}</span>
                )}
                {me ? (
                  <Confirm
                    title={t.members.leaveTitle}
                    description={t.members.leaveText}
                    confirmLabel={t.members.leave}
                    onConfirm={() => leave.mutate(undefined, { onSuccess: () => navigate('/') })}
                    trigger={
                      <Button size="sm" variant="ghost">
                        {t.members.leave}
                      </Button>
                    }
                  />
                ) : canManage && (m.role !== 'owner' || canSetRoles) ? (
                  <Confirm
                    title={t.members.removeTitle}
                    description={t.members.removeText(m.profiles?.display_name ?? t.members.thisPerson)}
                    confirmLabel={t.members.remove}
                    onConfirm={() => remove.mutate(m.user_id)}
                    trigger={
                      <Button size="sm" variant="ghost">
                        {t.members.remove}
                      </Button>
                    }
                  />
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
      <RoleGuide />
      {canManage ? (
        <AddMemberDialog
          wsId={wsId}
          open={adding}
          onOpenChange={setAdding}
          existing={new Set(list.map((m) => m.user_id))}
          allowOwner={siteAdmin}
        />
      ) : null}
    </div>
  )
}

/** Quiet explainer under the member list: one line per role, matching the RLS rules. */
function RoleGuide() {
  const t = useT()
  return (
    <section className="mt-8 px-1" aria-labelledby="role-guide">
      <h3 id="role-guide" className="mb-2 text-[13px] font-medium text-muted">
        {t.members.rolesTitle}
      </h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
        {ROLE_ORDER.map((r) => (
          <div key={r} className="contents">
            <dt className="font-medium text-muted">{t.roles[r]}</dt>
            <dd className="text-faint">{t.members.roleHelp[r]}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function AddMemberDialog({
  wsId,
  open,
  onOpenChange,
  existing,
  allowOwner,
}: {
  wsId: string
  open: boolean
  onOpenChange: (o: boolean) => void
  existing: Set<string>
  allowOwner: boolean
}) {
  const t = useT()
  const directory = useDirectory(wsId, open)
  const add = useAddMember(wsId)
  const [q, setQ] = useState('')
  const [role, setRole] = useState<Role>('member')
  const term = q.trim().toLocaleLowerCase(getLang())
  const candidates = (directory.data ?? [])
    .filter((p) => !existing.has(p.id))
    .filter((p) => !term || p.display_name.toLocaleLowerCase(getLang()).includes(term) || p.username.includes(term))

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t.members.addTitle} description={t.members.addDescription}>
      <div className="flex gap-2">
        <input className={inputClass} placeholder={t.members.search} value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        <select aria-label={t.members.role} className={`${inputClass} w-auto!`} value={role} onChange={(e) => setRole(e.target.value as Role)}>
          {ROLE_ORDER.filter((r) => r !== 'owner' || allowOwner).map((r) => (
            <option key={r} value={r}>
              {t.roles[r]}
            </option>
          ))}
        </select>
      </div>
      <p className={`${labelClass} mt-4`}>{t.members.people}</p>
      <div className="max-h-72 overflow-y-auto rounded-lg border border-line">
        {directory.isPending ? (
          <div className="space-y-1 p-2">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        ) : directory.isError ? (
          <ErrorState error={directory.error} onRetry={() => directory.refetch()} />
        ) : candidates.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-faint">
            {term ? t.members.noneFound : t.members.everyoneIn}
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {candidates.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-3 py-2">
                <Avatar name={p.display_name} color={p.avatar_color} path={p.avatar_path} size={28} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{p.display_name}</p>
                  <p className="truncate text-xs text-faint">@{p.username}</p>
                </div>
                <Button size="sm" disabled={add.isPending} onClick={() => add.mutate({ userId: p.id, role })}>
                  {t.members.addButton}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  )
}
