import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { sb, unwrap } from '../lib/supabase'
import { qk } from '../lib/keys'
import { useAuth } from '../hooks/auth-context'
import { byPosition, keyAfterLast } from '../lib/position'
import type { Board, PersonRef, Role, Workspace, WorkspaceMember } from '../lib/types'
import { getLang, tr } from '../i18n'

export interface MyWorkspace extends Workspace {
  role: Role
}

export function useMyWorkspaces() {
  const { userId } = useAuth()
  return useQuery({
    queryKey: qk.workspaces,
    enabled: !!userId,
    queryFn: async () => {
      const rows = unwrap(
        await sb().from('workspace_members').select('role, workspaces(*)').eq('user_id', userId!),
      ) as unknown as { role: Role; workspaces: Workspace | null }[]
      return rows
        .filter((r) => r.workspaces)
        .map((r) => ({ ...r.workspaces!, role: r.role }))
        .sort((a, b) => a.name.localeCompare(b.name, getLang()))
    },
  })
}

export function useWorkspace(wsId: string | undefined) {
  return useQuery({
    queryKey: qk.workspace(wsId ?? ''),
    enabled: !!wsId,
    queryFn: async () => unwrap(await sb().from('workspaces').select('*').eq('id', wsId!).maybeSingle()) as Workspace | null,
  })
}

export function useCreateWorkspace() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (name: string) => unwrap(await sb().rpc('create_workspace', { p_name: name })) as Workspace,
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.workspaces }),
  })
}

export function useRenameWorkspace(wsId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (name: string) => unwrap(await sb().from('workspaces').update({ name }).eq('id', wsId)),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.workspaces })
      qc.invalidateQueries({ queryKey: qk.workspace(wsId) })
    },
  })
}

export function useMembers(wsId: string | undefined) {
  return useQuery({
    queryKey: qk.members(wsId ?? ''),
    enabled: !!wsId,
    queryFn: async () => {
      const rows = unwrap(
        await sb()
          .from('workspace_members')
          .select('workspace_id, user_id, role, joined_at, profiles(id, username, display_name, avatar_color, avatar_path)')
          .eq('workspace_id', wsId!),
      ) as unknown as WorkspaceMember[]
      const order: Record<Role, number> = { owner: 0, admin: 1, member: 2, viewer: 3 }
      return rows.sort(
        (a, b) =>
          order[a.role] - order[b.role] ||
          (a.profiles?.display_name ?? '').localeCompare(b.profiles?.display_name ?? '', getLang()),
      )
    },
  })
}

/** Everyone who can be added to the workspace (site admins and workspace admins only). */
export function useDirectory(wsId: string, enabled: boolean) {
  return useQuery({
    queryKey: qk.directory(wsId),
    enabled,
    queryFn: async () => unwrap(await sb().rpc('directory_users', { p_workspace: wsId })) as PersonRef[],
  })
}

function useMemberMutation<V>(wsId: string, fn: (v: V) => PromiseLike<{ data: unknown; error: unknown }>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: V) => unwrap(await fn(v)),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.members(wsId) })
      qc.invalidateQueries({ queryKey: qk.workspaces })
      qc.invalidateQueries({ queryKey: ['admin'] })
    },
  })
}

export function useAddMember(wsId: string) {
  return useMemberMutation(wsId, (v: { userId: string; role: Role }) =>
    sb().rpc('add_workspace_member', { p_workspace: wsId, p_user: v.userId, p_role: v.role }),
  )
}

export function useSetMemberRole(wsId: string) {
  return useMemberMutation(wsId, (v: { userId: string; role: Role }) =>
    sb().rpc('set_member_role', { p_workspace: wsId, p_user: v.userId, p_role: v.role }),
  )
}

export function useRemoveMember(wsId: string) {
  return useMemberMutation(wsId, (userId: string) => sb().rpc('remove_member', { p_workspace: wsId, p_user: userId }))
}

export function useLeaveWorkspace(wsId: string) {
  return useMemberMutation(wsId, () => sb().rpc('leave_workspace', { p_workspace: wsId }))
}

// Boards -------------------------------------------------------------------

export function useBoards(wsId: string | undefined) {
  return useQuery({
    queryKey: qk.boards(wsId ?? ''),
    enabled: !!wsId,
    queryFn: async () =>
      (unwrap(await sb().from('boards').select('*').eq('workspace_id', wsId!)) as Board[]).sort(byPosition),
  })
}

export function useStars() {
  const { userId } = useAuth()
  return useQuery({
    queryKey: qk.stars,
    enabled: !!userId,
    queryFn: async () => {
      const rows = unwrap(await sb().from('board_stars').select('board_id').eq('user_id', userId!)) as { board_id: string }[]
      return new Set(rows.map((r) => r.board_id))
    },
  })
}

export function useToggleStar() {
  const qc = useQueryClient()
  const { userId } = useAuth()
  return useMutation({
    mutationFn: async ({ boardId, starred }: { boardId: string; starred: boolean }) => {
      if (starred) unwrap(await sb().from('board_stars').insert({ board_id: boardId, user_id: userId }))
      else unwrap(await sb().from('board_stars').delete().eq('board_id', boardId).eq('user_id', userId!))
    },
    onMutate: async ({ boardId, starred }) => {
      await qc.cancelQueries({ queryKey: qk.stars })
      const prev = qc.getQueryData<Set<string>>(qk.stars)
      const next = new Set(prev)
      if (starred) next.add(boardId)
      else next.delete(boardId)
      qc.setQueryData(qk.stars, next)
      return { prev }
    },
    onError: (_e, _v, ctx) => qc.setQueryData(qk.stars, ctx?.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.stars }),
  })
}

export function useCreateBoard(wsId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (
      input: { name: string; background: string } & Partial<Pick<Board, 'background_path' | 'background_thumb_path'>>,
    ) => {
      const boards = qc.getQueryData<Board[]>(qk.boards(wsId)) ?? []
      return unwrap(
        await sb()
          .from('boards')
          .insert({ workspace_id: wsId, ...input, position: keyAfterLast(boards) })
          .select()
          .single(),
      ) as Board
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.boards(wsId) }),
  })
}

export function useUpdateBoard() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ board, patch }: { board: Board; patch: Partial<Pick<Board, 'name' | 'background' | 'background_path' | 'background_thumb_path' | 'archived_at'>> }) =>
      unwrap(await sb().from('boards').update(patch).eq('id', board.id)),
    onMutate: async ({ board, patch }) => {
      await qc.cancelQueries({ queryKey: qk.boardRow(board.id) })
      const prevRow = qc.getQueryData<Board>(qk.boardRow(board.id))
      if (prevRow) qc.setQueryData(qk.boardRow(board.id), { ...prevRow, ...patch })
      return { prevRow }
    },
    onError: (_e, { board }, ctx) => {
      if (ctx?.prevRow) qc.setQueryData(qk.boardRow(board.id), ctx.prevRow)
    },
    onSettled: (_d, _e, { board }) => {
      qc.invalidateQueries({ queryKey: qk.boards(board.workspace_id) })
      qc.invalidateQueries({ queryKey: qk.boardRow(board.id) })
    },
  })
}

// Deleting ------------------------------------------------------------------------
// Rows cascade in the database; stored files do not, so they are removed first,
// best effort (a leftover file only costs space and must not block the delete).

async function boardFiles(boardIds: string[]): Promise<{ attachments: string[]; backgrounds: string[] }> {
  const attachments: string[] = []
  const backgrounds: string[] = []
  if (!boardIds.length) return { attachments, backgrounds }
  const boards = unwrap(
    await sb().from('boards').select('background_path, background_thumb_path').in('id', boardIds),
  ) as { background_path: string | null; background_thumb_path: string | null }[]
  for (const b of boards) {
    if (b.background_path) backgrounds.push(b.background_path)
    if (b.background_thumb_path) backgrounds.push(b.background_thumb_path)
  }
  const cards = unwrap(await sb().from('cards').select('id').in('board_id', boardIds)) as { id: string }[]
  for (let i = 0; i < cards.length; i += 100) {
    const chunk = cards.slice(i, i + 100).map((c) => c.id)
    const rows = unwrap(await sb().from('attachments').select('storage_path').in('card_id', chunk)) as { storage_path: string }[]
    attachments.push(...rows.map((r) => r.storage_path))
  }
  return { attachments, backgrounds }
}

async function removeFiles(bucket: 'attachments' | 'backgrounds', paths: string[]): Promise<void> {
  for (let i = 0; i < paths.length; i += 100) {
    try {
      await sb().storage.from(bucket).remove(paths.slice(i, i + 100))
    } catch {
      // Best effort.
    }
  }
}

/** Board owners/admins of the workspace and site admins (enforced by RLS). */
export function useDeleteBoard() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (board: Board) => {
      const files = await boardFiles([board.id]).catch(() => ({ attachments: [], backgrounds: [] }))
      // RLS hides a row it will not delete: no error, zero rows. Keep the files then.
      const gone = unwrap(await sb().from('boards').delete().eq('id', board.id).select('id')) as { id: string }[]
      if (!gone.length) throw new Error(tr().errors.forbidden)
      await removeFiles('attachments', files.attachments)
      await removeFiles('backgrounds', files.backgrounds)
    },
    onSuccess: (_d, board) => {
      qc.removeQueries({ queryKey: qk.board(board.id) })
      qc.invalidateQueries({ queryKey: qk.boards(board.workspace_id) })
      qc.invalidateQueries({ queryKey: qk.stars })
    },
  })
}

/** Site admins only (enforced by RLS). */
export function useDeleteWorkspace() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (ws: Workspace) => {
      let files = { attachments: [] as string[], backgrounds: [] as string[] }
      try {
        const boards = unwrap(await sb().from('boards').select('id').eq('workspace_id', ws.id)) as { id: string }[]
        files = await boardFiles(boards.map((b) => b.id))
      } catch {
        // Listing failed: delete anyway, files stay behind.
      }
      for (const p of [ws.icon_path, ws.banner_path]) if (p) files.backgrounds.push(p)
      const gone = unwrap(await sb().from('workspaces').delete().eq('id', ws.id).select('id')) as { id: string }[]
      if (!gone.length) throw new Error(tr().errors.forbidden)
      await removeFiles('attachments', files.attachments)
      await removeFiles('backgrounds', files.backgrounds)
    },
    onSuccess: (_d, ws) => {
      qc.removeQueries({ queryKey: qk.workspace(ws.id) })
      qc.invalidateQueries({ queryKey: qk.workspaces })
      qc.invalidateQueries({ queryKey: qk.stars })
    },
  })
}

export type WorkspacePatch = Partial<Pick<Workspace, 'name' | 'icon_color' | 'icon_path' | 'banner_path'>>

/** Workspace admins/owners and site admins (enforced by RLS). */
export function useUpdateWorkspace(wsId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (patch: WorkspacePatch) => unwrap(await sb().from('workspaces').update(patch).eq('id', wsId)),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: qk.workspace(wsId) })
      await qc.cancelQueries({ queryKey: qk.workspaces })
      const prev = qc.getQueryData<Workspace | null>(qk.workspace(wsId))
      if (prev) qc.setQueryData(qk.workspace(wsId), { ...prev, ...patch })
      const prevList = qc.getQueryData<MyWorkspace[]>(qk.workspaces)
      if (prevList) qc.setQueryData(qk.workspaces, prevList.map((w) => (w.id === wsId ? { ...w, ...patch } : w)))
      return { prev, prevList }
    },
    onError: (_e, _p, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.workspace(wsId), ctx.prev)
      if (ctx?.prevList) qc.setQueryData(qk.workspaces, ctx.prevList)
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.workspaces })
      qc.invalidateQueries({ queryKey: qk.workspace(wsId) })
    },
  })
}
