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

/**
 * Can change content in a workspace (boards, lists, cards, labels, checklists,
 * attachments). Viewers only read and comment (mirrors private.can_edit_workspace).
 */
export function canEditWorkspace(mine: { role: string } | undefined): boolean {
  return !!mine && mine.role !== 'viewer'
}
