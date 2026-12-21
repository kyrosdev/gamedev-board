import { tr } from '../i18n'
import type { Role } from './types'

/** Role display name in the current language. */
export function roleName(role: Role): string {
  return tr().roles[role]
}

/** Workspace owners/admins and site admins manage a workspace (mirrors RLS). */
export function canManageWorkspace(mine: { role: string } | undefined, isSiteAdmin: boolean): boolean {
  return mine?.role === 'owner' || mine?.role === 'admin' || isSiteAdmin
}
