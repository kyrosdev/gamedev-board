import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { sb, unwrap } from '../lib/supabase'
import { qk } from '../lib/keys'
import { byPosition, keyAfterLast } from '../lib/position'
import { useAuth } from '../hooks/auth-context'
import { tr } from '../i18n'
import { isCardDone } from '../lib/done'
import type { Activity, Board, BoardCard, CardDetail, CardRow, Label, List } from '../lib/types'

// Queries ------------------------------------------------------------------

export function useBoardRow(boardId: string) {
  return useQuery({
    queryKey: qk.boardRow(boardId),
    queryFn: async () => unwrap(await sb().from('boards').select('*').eq('id', boardId).maybeSingle()) as Board | null,
  })
}

export function useLists(boardId: string) {
  return useQuery({
    queryKey: qk.lists(boardId),
    queryFn: async () =>
      (unwrap(await sb().from('lists').select('*').eq('board_id', boardId).is('archived_at', null)) as List[]).sort(
        byPosition,
      ),
  })
}

export function useArchivedLists(boardId: string, enabled: boolean) {
  return useQuery({
    queryKey: qk.archivedLists(boardId),
    enabled,
    queryFn: async () =>
      unwrap(
        await sb()
          .from('lists')
          .select('*')
          .eq('board_id', boardId)
          .not('archived_at', 'is', null)
          .order('archived_at', { ascending: false }),
      ) as List[],
  })
}

// One request for the whole board, with what the card badges need. Also used
// by the update page and My tasks (api/releases.ts).
export const CARD_SELECT =
  '*, card_labels(label_id), card_members(user_id), checklists(checklist_items(done)), comments(count), ' +
  'attachments!attachments_card_id_fkey(count), cover:attachments!cards_cover_attachment_fk(storage_path), ' +
  'blockers:card_blockers!card_blockers_card_id_fkey(blocker:cards!card_blockers_blocker_id_fkey(' +
  'id, due_done, archived_at, list:lists(is_done, archived_at), board:boards(archived_at)))'

export interface CardQueryRow extends CardRow {
  card_labels: { label_id: string }[]
  card_members: { user_id: string }[]
  checklists: { checklist_items: { done: boolean }[] }[]
  comments: { count: number }[]
  attachments: { count: number }[]
  cover: { storage_path: string } | null
  blockers: {
    blocker: {
      id: string
      due_done: boolean
      archived_at: string | null
      list: { is_done: boolean; archived_at: string | null } | null
      board: { archived_at: string | null } | null
    } | null
  }[]
}

export function toBoardCard(row: CardQueryRow): BoardCard {
  const { card_labels, card_members, checklists, comments, attachments, cover, blockers, ...rest } = row
  const items = checklists.flatMap((c) => c.checklist_items)
  return {
    ...rest,
    label_ids: card_labels.map((l) => l.label_id),
    member_ids: card_members.map((m) => m.user_id),
    checklist_total: items.length,
    checklist_done: items.filter((i) => i.done).length,
    comment_count: comments[0]?.count ?? 0,
    attachment_count: attachments[0]?.count ?? 0,
    cover_path: cover?.storage_path ?? null,
    // Open blockers only: a done card, or one archived with its list or board, no longer blocks.
    blocked_count: (blockers ?? []).filter(
      ({ blocker: c }) =>
        c && !c.archived_at && !c.list?.archived_at && !c.board?.archived_at && !isCardDone(c, c.list),
    ).length,
  }
}

export function useCards(boardId: string) {
  return useQuery({
    queryKey: qk.cards(boardId),
    queryFn: async () => {
      const rows = unwrap(
        await sb().from('cards').select(CARD_SELECT).eq('board_id', boardId).is('archived_at', null),
      ) as unknown as CardQueryRow[]
      return rows.map(toBoardCard).sort(byPosition)
    },
  })
}

export function useArchivedCards(boardId: string, enabled: boolean) {
  return useQuery({
    queryKey: qk.archivedCards(boardId),
    enabled,
    queryFn: async () =>
      unwrap(
        await sb()
          .from('cards')
          .select('id, title, list_id, archived_at')
          .eq('board_id', boardId)
          .not('archived_at', 'is', null)
          .order('archived_at', { ascending: false }),
      ) as Pick<CardRow, 'id' | 'title' | 'list_id' | 'archived_at'>[],
  })
}

export function useLabels(boardId: string) {
  return useQuery({
    queryKey: qk.labels(boardId),
    queryFn: async () =>
      unwrap(await sb().from('labels').select('*').eq('board_id', boardId).order('created_at')) as Label[],
  })
}

export function useActivity(boardId: string, cardId?: string, enabled = true) {
  return useQuery({
    queryKey: cardId ? [...qk.card(boardId, cardId), 'activity'] : qk.activity(boardId),
    enabled,
    queryFn: async () => {
      let q = sb().from('activity').select('*').order('created_at', { ascending: false }).limit(cardId ? 30 : 60)
      q = cardId ? q.eq('card_id', cardId) : q.eq('board_id', boardId)
      return unwrap(await q) as Activity[]
    },
  })
}

// Optimistic helpers ---------------------------------------------------------

type CardPatch = Partial<CardRow & Pick<BoardCard, 'label_ids' | 'member_ids'>>

/** Applies a patch to the card in the board list and in the open card detail. Returns a rollback. */
export async function patchCardCaches(qc: QueryClient, boardId: string, cardId: string, patch: CardPatch) {
  await qc.cancelQueries({ queryKey: qk.board(boardId) })
  const cardsKey = qk.cards(boardId)
  const detailKey = qk.card(boardId, cardId)
  const prevCards = qc.getQueryData<BoardCard[]>(cardsKey)
  const prevDetail = qc.getQueryData<CardDetail | null>(detailKey)
  if (prevCards) {
    qc.setQueryData<BoardCard[]>(
      cardsKey,
      prevCards
        .map((c) => (c.id === cardId ? { ...c, ...patch } : c))
        .filter((c) => !c.archived_at && c.board_id === boardId)
        .sort(byPosition),
    )
  }
  if (prevDetail) qc.setQueryData<CardDetail>(detailKey, { ...prevDetail, ...patch })

  // Per-entity rollback: put back only the fields this mutation changed on this
  // card, so other changes that landed meanwhile (live updates, other
  // mutations) survive. The refetch in onSettled stays as the safety net.
  const before = prevCards?.find((c) => c.id === cardId)
  const keys = Object.keys(patch) as (keyof CardPatch)[]
  const pick = <T extends object>(row: T) => Object.fromEntries(keys.map((k) => [k, row[k as keyof T]])) as Partial<T>
  const oldCardFields = before ? pick(before) : null
  const oldDetailFields = prevDetail ? pick(prevDetail) : null
  return () => {
    if (before && oldCardFields) {
      qc.setQueryData<BoardCard[]>(cardsKey, (cur) => {
        if (!cur) return cur
        const exists = cur.some((c) => c.id === cardId)
        const next = exists
          ? cur.map((c) => (c.id === cardId ? { ...c, ...oldCardFields } : c))
          : [...cur, { ...before }]
        return next.sort(byPosition)
      })
    }
    if (oldDetailFields) {
      qc.setQueryData<CardDetail | null>(detailKey, (cur) => (cur ? { ...cur, ...oldDetailFields } : cur))
    }
  }
}

// Cards ----------------------------------------------------------------------

export function useCreateCard(boardId: string) {
  const qc = useQueryClient()
  const { userId } = useAuth()
  return useMutation({
    /** `releaseId`: the focused update (lib/focus.ts releaseForNewCard), or null/omitted. */
    mutationFn: async (card: { id: string; listId: string; title: string; position: string; releaseId?: string | null }) =>
      unwrap(
        await sb().from('cards').insert({
          id: card.id,
          board_id: boardId,
          list_id: card.listId,
          title: card.title,
          position: card.position,
          release_id: card.releaseId ?? null,
        }),
      ),
    onMutate: async (card) => {
      await qc.cancelQueries({ queryKey: qk.cards(boardId) })
      const prev = qc.getQueryData<BoardCard[]>(qk.cards(boardId))
      const now = new Date().toISOString()
      const optimistic: BoardCard = {
        id: card.id,
        board_id: boardId,
        list_id: card.listId,
        title: card.title,
        description: null,
        position: card.position,
        start_at: null,
        due_at: null,
        due_done: false,
        done_at: null,
        cover_color: null,
        cover_attachment_id: null,
        cover_size: 'normal',
        release_id: card.releaseId ?? null,
        area_id: null,
        function_id: null,
        archived_at: null,
        created_by: userId,
        created_at: now,
        updated_at: now,
        label_ids: [],
        member_ids: [],
        checklist_done: 0,
        checklist_total: 0,
        comment_count: 0,
        attachment_count: 0,
        cover_path: null,
        blocked_count: 0,
      }
      qc.setQueryData<BoardCard[]>(qk.cards(boardId), [...(prev ?? []), optimistic].sort(byPosition))
    },
    // Remove only the optimistic card; anything else that arrived stays.
    onError: (_e, card) => {
      qc.setQueryData<BoardCard[]>(qk.cards(boardId), (cur) => cur?.filter((c) => c.id !== card.id))
    },
    onSettled: (_d, _e, card) => {
      qc.invalidateQueries({ queryKey: qk.board(boardId) })
      if (card.releaseId) qc.invalidateQueries({ queryKey: qk.release(card.releaseId) })
    },
  })
}

/** Key for a new card at the bottom of a list. */
export function nextCardPosition(qc: QueryClient, boardId: string, listId: string): string {
  const cards = (qc.getQueryData<BoardCard[]>(qk.cards(boardId)) ?? []).filter((c) => c.list_id === listId)
  return keyAfterLast(cards)
}

export function useUpdateCard(boardId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ cardId, patch }: { cardId: string; patch: Partial<CardRow> }) => {
      // RLS refuses a viewer with 0 rows and no error: make that an error so the rollback runs.
      const rows = unwrap(await sb().from('cards').update(patch).eq('id', cardId).select('id')) as unknown[]
      if (!rows.length) throw new Error(tr().errors.forbidden)
    },
    onMutate: ({ cardId, patch }) => patchCardCaches(qc, boardId, cardId, patch),
    onError: (_e, _v, rollback) => rollback?.(),
    onSettled: (_d, _e, { patch }) => {
      qc.invalidateQueries({ queryKey: qk.board(boardId) })
      if (patch.board_id && patch.board_id !== boardId) qc.invalidateQueries({ queryKey: qk.board(patch.board_id) })
      // The same card can be on screen in an update page or My tasks (card menu
      // there); only the queries on screen refetch, so this is cheap elsewhere.
      qc.invalidateQueries({ queryKey: qk.allReleasePages })
      qc.invalidateQueries({ queryKey: qk.myTasks })
    },
  })
}

export function useDeleteCard(boardId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (cardId: string) => {
      // List the stored files, delete the card (attachment rows go with it by
      // cascade), then remove the files best effort.
      const files = unwrap(await sb().from('attachments').select('storage_path').eq('card_id', cardId)) as {
        storage_path: string
      }[]
      unwrap(await sb().from('cards').delete().eq('id', cardId))
      if (files.length) await sb().storage.from('attachments').remove(files.map((f) => f.storage_path))
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.board(boardId) }),
  })
}

export function useToggleCardLabel(boardId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ cardId, labelId, on }: { cardId: string; labelId: string; on: boolean; current: string[] }) => {
      if (on) unwrap(await sb().from('card_labels').insert({ card_id: cardId, label_id: labelId }))
      else unwrap(await sb().from('card_labels').delete().eq('card_id', cardId).eq('label_id', labelId))
    },
    onMutate: ({ cardId, labelId, on, current }) =>
      patchCardCaches(qc, boardId, cardId, {
        label_ids: on ? [...current, labelId] : current.filter((id) => id !== labelId),
      }),
    onError: (_e, _v, rollback) => rollback?.(),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.board(boardId) }),
  })
}

export function useToggleCardMember(boardId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ cardId, userId, on }: { cardId: string; userId: string; on: boolean; current: string[] }) => {
      if (on) unwrap(await sb().from('card_members').insert({ card_id: cardId, user_id: userId }))
      else unwrap(await sb().from('card_members').delete().eq('card_id', cardId).eq('user_id', userId))
    },
    onMutate: ({ cardId, userId, on, current }) =>
      patchCardCaches(qc, boardId, cardId, {
        member_ids: on ? [...current, userId] : current.filter((id) => id !== userId),
      }),
    onError: (_e, _v, rollback) => rollback?.(),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.board(boardId) }),
  })
}

// Lists ----------------------------------------------------------------------

export function useCreateList(boardId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (name: string) => {
      const lists = qc.getQueryData<List[]>(qk.lists(boardId)) ?? []
      return unwrap(
        await sb().from('lists').insert({ board_id: boardId, name, position: keyAfterLast(lists) }).select().single(),
      ) as List
    },
    onSuccess: (list) => {
      qc.setQueryData<List[]>(qk.lists(boardId), (prev) => [...(prev ?? []), list].sort(byPosition))
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.lists(boardId) }),
  })
}

export function useUpdateList(boardId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ listId, patch }: { listId: string; patch: Partial<Pick<List, 'name' | 'position' | 'archived_at'>> }) =>
      unwrap(await sb().from('lists').update(patch).eq('id', listId)),
    onMutate: async ({ listId, patch }) => {
      await qc.cancelQueries({ queryKey: qk.lists(boardId) })
      const prev = qc.getQueryData<List[]>(qk.lists(boardId))
      if (prev) {
        qc.setQueryData<List[]>(
          qk.lists(boardId),
          prev
            .map((l) => (l.id === listId ? { ...l, ...patch } : l))
            .filter((l) => !l.archived_at)
            .sort(byPosition),
        )
      }
      const before = prev?.find((l) => l.id === listId)
      return { before, keys: Object.keys(patch) as (keyof typeof patch)[] }
    },
    // Per-entity rollback: only this list's changed fields.
    onError: (_e, { listId }, ctx) => {
      const before = ctx?.before
      if (!before) return
      const old = Object.fromEntries(ctx.keys.map((k) => [k, before[k]])) as Partial<List>
      qc.setQueryData<List[]>(qk.lists(boardId), (cur) => {
        if (!cur) return cur
        const next = cur.some((l) => l.id === listId)
          ? cur.map((l) => (l.id === listId ? { ...l, ...old } : l))
          : [...cur, before]
        return next.filter((l) => !l.archived_at).sort(byPosition)
      })
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.board(boardId) }),
  })
}

// Labels ---------------------------------------------------------------------

export function useSaveLabel(boardId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, name, color }: { id?: string; name: string; color: string }) => {
      if (id) return unwrap(await sb().from('labels').update({ name, color }).eq('id', id).select().single()) as Label
      return unwrap(await sb().from('labels').insert({ board_id: boardId, name, color }).select().single()) as Label
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.board(boardId) }),
  })
}

export function useDeleteLabel(boardId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => unwrap(await sb().from('labels').delete().eq('id', id)),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.board(boardId) }),
  })
}
