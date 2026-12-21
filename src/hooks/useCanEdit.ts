import { useMyWorkspaces } from '../api/workspaces'
import { canEditWorkspace } from '../lib/roles'

/**
 * True when the signed-in user may change content in this workspace (not a
 * viewer). While the role is still loading it answers true, so editors never
 * see their controls flicker away; the database refuses viewers anyway.
 */
export function useCanEdit(workspaceId: string | null | undefined): boolean {
  const mine = useMyWorkspaces()
  if (!workspaceId) return true
  // Unknown role after a failed load: hide edits rather than fake them.
  if (mine.isError) return false
  if (!mine.data) return true
  return canEditWorkspace(mine.data.find((w) => w.id === workspaceId))
}
