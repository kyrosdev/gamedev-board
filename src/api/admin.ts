import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { sb, unwrap } from '../lib/supabase'
import { callFunction } from '../lib/auth'
import { qk } from '../lib/keys'
import type { Profile, Role, Workspace } from '../lib/types'
import { getLang } from '../i18n'

/** True only before the first account exists (drives the one-time setup form). */
export function useNeedsSetup() {
  return useQuery({
    queryKey: ['needs-setup'],
    queryFn: async () => unwrap(await sb().rpc('needs_setup')) as boolean,
  })
}

export function useAdminUsers() {
  return useQuery({
    queryKey: qk.adminUsers,
    queryFn: async () =>
      (unwrap(await sb().rpc('admin_list_users')) as Profile[]).sort((a, b) =>
        a.display_name.localeCompare(b.display_name, getLang()),
      ),
  })
}

export function useAllWorkspaces() {
  return useQuery({
    queryKey: qk.allWorkspaces,
    queryFn: async () => unwrap(await sb().from('workspaces').select('*').order('name')) as Workspace[],
  })
}

export function useAllMemberships() {
  return useQuery({
    queryKey: qk.adminMemberships,
    queryFn: async () =>
      unwrap(await sb().from('workspace_members').select('workspace_id, user_id, role')) as {
        workspace_id: string
        user_id: string
        role: Role
      }[],
  })
}

export type AdminAction =
  | { action: 'bootstrap'; username: string; display_name: string; password: string }
  | { action: 'create'; username: string; display_name: string; password: string; discord_id: string | null }
  | { action: 'update'; user_id: string; display_name?: string; username?: string; discord_id?: string | null }
  | { action: 'reset_password'; user_id: string; password: string }
  | { action: 'set_disabled'; user_id: string; disabled: boolean }
  | { action: 'set_admin'; user_id: string; is_admin: boolean }
  | { action: 'delete'; user_id: string }

/** `inlineErrors`: the caller shows server errors in its form instead of a toast. */
export function useAdminAction(inlineErrors = false) {
  const qc = useQueryClient()
  return useMutation({
    meta: { inlineErrors },
    mutationFn: (body: AdminAction) => callFunction<unknown>('admin-users', body),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['admin'] })
      qc.invalidateQueries({ queryKey: ['directory'] })
      qc.invalidateQueries({ queryKey: ['needs-setup'] })
      qc.invalidateQueries({ queryKey: ['profile'] })
    },
  })
}
