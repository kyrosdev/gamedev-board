import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { tr } from '../i18n'
import { isCardDone } from '../lib/done'
import { qk } from '../lib/keys'
import { sb, unwrap } from '../lib/supabase'
import type { BlockerCard, CardBlockers } from '../lib/types'

// "Bloqueado por" (docs/dev-tools-spec.md, section 1). The lock count on
// tiles comes with the board query (CARD_SELECT in api/board.ts); this file
// is the card modal side: both lists, add, remove and the card search.

/** Under the card detail key, so every board:<id> event refreshes it with the card. */
const blockersKey = (boardId: string, cardId: string) => [...qk.card(boardId, cardId), 'blockers'] as const

const CARD_FIELDS =
  'id, title, board_id, due_done, archived_at, board:boards(name, archived_at), list:lists(is_done, archived_at)'

interface LinkedCardRow {
  id: string
  title: string
  board_id: string
  due_done: boolean
  archived_at: string | null
  board: { name: string; archived_at: string | null } | null
  list: { is_done: boolean; archived_at: string | null } | null
}

function toBlockerCard(c: LinkedCardRow): BlockerCard {
  return {
    id: c.id,
    title: c.title,
    board_id: c.board_id,
    board_name: c.board?.name ?? '',
    done: isCardDone(c, c.list),
    // A card in an archived list or board counts as archived (same rule as blocked_count in api/board.ts).
    archived: !!(c.archived_at || c.list?.archived_at || c.board?.archived_at),
  }
}

/** True when the card still blocks: not archived and not done. */
export function isOpenBlocker(c: BlockerCard): boolean {
  return !c.archived && !c.done
}

export function useCardBlockers(boardId: string, cardId: string) {
  return useQuery({
    queryKey: blockersKey(boardId, cardId),
    queryFn: async (): Promise<CardBlockers> => {
      const rows = unwrap(
        await sb()
          .from('card_blockers')
          .select(
            `card_id, blocker_id, blocker:cards!card_blockers_blocker_id_fkey(${CARD_FIELDS}), ` +
              `card:cards!card_blockers_card_id_fkey(${CARD_FIELDS})`,
          )
          .or(`card_id.eq.${cardId},blocker_id.eq.${cardId}`)
          .order('created_at'),
      ) as unknown as { card_id: string; blocker_id: string; blocker: LinkedCardRow | null; card: LinkedCardRow | null }[]
      const blockedBy: BlockerCard[] = []
      const blocks: BlockerCard[] = []
      for (const r of rows) {
        if (r.card_id === cardId && r.blocker) blockedBy.push(toBlockerCard(r.blocker))
        else if (r.blocker_id === cardId && r.card) blocks.push(toBlockerCard(r.card))
      }
      return { blockedBy, blocks }
    },
  })
}

/** Everything that shows the lock or the lists: both boards, update pages and My tasks (only queries on screen refetch). */
function useInvalidateBlockers() {
  const qc = useQueryClient()
  return (boardIds: string[]) => {
    for (const id of new Set(boardIds)) qc.invalidateQueries({ queryKey: qk.board(id) })
    qc.invalidateQueries({ queryKey: qk.allReleasePages })
    qc.invalidateQueries({ queryKey: qk.myTasks })
  }
}

/** `card` waits for `blocker`. Database errors (cycle, other workspace, limit) map in lib/errors.ts. */
export function useAddBlocker(boardId: string, cardId: string) {
  const invalidate = useInvalidateBlockers()
  return useMutation({
    mutationFn: async (blocker: Pick<BlockerCard, 'id' | 'board_id'>) =>
      unwrap(await sb().from('card_blockers').insert({ card_id: cardId, blocker_id: blocker.id })),
    // The picker shows the error itself (cycle, limit...).
    meta: { inlineErrors: true },
    onSettled: (_d, _e, blocker) => invalidate([boardId, blocker.board_id]),
  })
}

/**
 * Removes one link. `cardId` is the waiting card and `blocker` the card it
 * waited for; from the "Bloqueia" list the open card is the blocker.
 * `viewBoardId`/`viewCardId`: the open card, whose lists update at once.
 */
export function useRemoveBlocker(viewBoardId: string, viewCardId: string) {
  const qc = useQueryClient()
  const invalidate = useInvalidateBlockers()
  const key = blockersKey(viewBoardId, viewCardId)
  return useMutation({
    mutationFn: async ({ cardId, blockerId }: { cardId: string; blockerId: string; otherBoardId: string }) => {
      // RLS refuses a viewer with 0 rows and no error: make that an error so the rollback runs.
      const rows = unwrap(
        await sb().from('card_blockers').delete().eq('card_id', cardId).eq('blocker_id', blockerId).select('card_id'),
      ) as unknown[]
      if (!rows.length) throw new Error(tr().errors.forbidden)
    },
    onMutate: async ({ cardId, blockerId }) => {
      await qc.cancelQueries({ queryKey: key })
      const prev = qc.getQueryData<CardBlockers>(key)
      if (prev) {
        qc.setQueryData<CardBlockers>(key, {
          blockedBy: cardId === viewCardId ? prev.blockedBy.filter((c) => c.id !== blockerId) : prev.blockedBy,
          blocks: blockerId === viewCardId ? prev.blocks.filter((c) => c.id !== cardId) : prev.blocks,
        })
      }
      return prev
    },
    onError: (_e, _v, prev) => {
      if (prev) qc.setQueryData(key, prev)
    },
    onSettled: (_d, _e, { otherBoardId }) => invalidate([viewBoardId, otherBoardId]),
  })
}

/** Escapes LIKE wildcards; PostgREST also reads `*` as `%`, so it becomes a one-character match. */
function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (ch) => `\\${ch}`).replace(/\*/g, '_')}%`
}

/**
 * Open cards of the workspace (card, list and board not archived) whose title
 * contains `query`, newest first, up to 20. `excludeIds`: the card itself and
 * the cards already linked to it.
 */
export function useSearchWorkspaceCards(workspaceId: string, query: string, excludeIds: string[]) {
  const text = query.trim()
  const exclude = [...excludeIds].sort()
  return useQuery({
    queryKey: ['ws', workspaceId, 'card-search', text, exclude.join(',')],
    enabled: !!workspaceId,
    staleTime: 15_000,
    queryFn: async (): Promise<BlockerCard[]> => {
      let q = sb()
        .from('cards')
        .select('id, title, board_id, due_done, archived_at, board:boards!inner(name, workspace_id, archived_at), list:lists!inner(is_done, archived_at)')
        .eq('board.workspace_id', workspaceId)
        .is('board.archived_at', null)
        .is('list.archived_at', null)
        .is('archived_at', null)
      if (text) q = q.ilike('title', likePattern(text))
      if (exclude.length) q = q.not('id', 'in', `(${exclude.join(',')})`)
      const rows = unwrap(await q.order('updated_at', { ascending: false }).limit(20)) as unknown as LinkedCardRow[]
      return rows.map(toBlockerCard)
    },
  })
}
