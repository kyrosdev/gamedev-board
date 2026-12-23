import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { tr } from '../i18n'
import { sb, unwrap } from '../lib/supabase'
import { qk } from '../lib/keys'
import { byPosition, keyAfterLast } from '../lib/position'
import type { Attachment, CardDetail, CardRow, Checklist, ChecklistItem, Comment } from '../lib/types'

export const MAX_FILE_BYTES = 10 * 1024 * 1024

const DETAIL_SELECT =
  '*, card_labels(label_id), card_members(user_id), checklists(*, checklist_items(*)), comments(*), ' +
  'attachments!attachments_card_id_fkey(*)'

interface DetailRow extends CardRow {
  card_labels: { label_id: string }[]
  card_members: { user_id: string }[]
  checklists: (Omit<Checklist, 'items'> & { checklist_items: ChecklistItem[] })[]
  comments: Comment[]
  attachments: Attachment[]
}

export function useCardDetail(boardId: string, cardId: string | undefined) {
  return useQuery({
    queryKey: qk.card(boardId, cardId ?? ''),
    enabled: !!cardId,
    queryFn: async (): Promise<CardDetail | null> => {
      const row = unwrap(await sb().from('cards').select(DETAIL_SELECT).eq('id', cardId!).maybeSingle()) as unknown as
        | DetailRow
        | null
      if (!row) return null
      const { card_labels, card_members, checklists, comments, attachments, ...rest } = row
      return {
        ...rest,
        label_ids: card_labels.map((l) => l.label_id),
        member_ids: card_members.map((m) => m.user_id),
        checklists: checklists
          .map(({ checklist_items, ...cl }) => ({ ...cl, items: [...checklist_items].sort(byPosition) }))
          .sort(byPosition),
        comments: [...comments].sort((a, b) => b.created_at.localeCompare(a.created_at)),
        attachments: [...attachments].sort((a, b) => b.created_at.localeCompare(a.created_at)),
      }
    },
  })
}

/** Shared invalidation for everything below: the card detail and the board badges. */
function useCardInvalidate(boardId: string, cardId: string) {
  const qc = useQueryClient()
  return () => {
    qc.invalidateQueries({ queryKey: qk.card(boardId, cardId) })
    qc.invalidateQueries({ queryKey: qk.cards(boardId) })
  }
}

/** Optimistic edit of the open card detail. Returns a rollback. */
function useDetailPatcher(boardId: string, cardId: string) {
  const qc = useQueryClient()
  return async (fn: (d: CardDetail) => CardDetail) => {
    const key = qk.card(boardId, cardId)
    await qc.cancelQueries({ queryKey: key })
    const prev = qc.getQueryData<CardDetail | null>(key)
    const optimistic = prev ? fn(prev) : null
    if (optimistic) qc.setQueryData<CardDetail>(key, optimistic)
    return () => {
      // Restore only if nothing else changed the card meanwhile; otherwise
      // keep the newer data and let the refetch settle it.
      if (prev && qc.getQueryData(key) === optimistic) qc.setQueryData(key, prev)
      else void qc.invalidateQueries({ queryKey: key })
    }
  }
}

// Checklists -------------------------------------------------------------------

export function useChecklistMutations(boardId: string, cardId: string) {
  const invalidate = useCardInvalidate(boardId, cardId)
  const patch = useDetailPatcher(boardId, cardId)

  const createChecklist = useMutation({
    mutationFn: async ({ title, after }: { title: string; after: Checklist[] }) =>
      unwrap(await sb().from('checklists').insert({ card_id: cardId, title, position: keyAfterLast(after) })),
    onSettled: invalidate,
  })

  const renameChecklist = useMutation({
    mutationFn: async ({ id, title }: { id: string; title: string }) =>
      unwrap(await sb().from('checklists').update({ title }).eq('id', id)),
    onSettled: invalidate,
  })

  const deleteChecklist = useMutation({
    mutationFn: async (id: string) => unwrap(await sb().from('checklists').delete().eq('id', id)),
    onMutate: (id) => patch((d) => ({ ...d, checklists: d.checklists.filter((c) => c.id !== id) })),
    onError: (_e, _v, rollback) => rollback?.(),
    onSettled: invalidate,
  })

  const addItem = useMutation({
    mutationFn: async ({ checklist, text }: { checklist: Checklist; text: string }) =>
      unwrap(
        await sb()
          .from('checklist_items')
          .insert({ checklist_id: checklist.id, text, position: keyAfterLast(checklist.items) }),
      ),
    onSettled: invalidate,
  })

  const updateItem = useMutation({
    mutationFn: async ({ item, patch: p }: { item: ChecklistItem; patch: Partial<Pick<ChecklistItem, 'text' | 'done' | 'position'>> }) =>
      unwrap(await sb().from('checklist_items').update(p).eq('id', item.id)),
    onMutate: ({ item, patch: p }) =>
      patch((d) => ({
        ...d,
        checklists: d.checklists.map((c) =>
          c.id !== item.checklist_id
            ? c
            : { ...c, items: c.items.map((i) => (i.id === item.id ? { ...i, ...p } : i)).sort(byPosition) },
        ),
      })),
    onError: (_e, _v, rollback) => rollback?.(),
    onSettled: invalidate,
  })

  const deleteItem = useMutation({
    mutationFn: async (item: ChecklistItem) => unwrap(await sb().from('checklist_items').delete().eq('id', item.id)),
    onMutate: (item) =>
      patch((d) => ({
        ...d,
        checklists: d.checklists.map((c) => ({ ...c, items: c.items.filter((i) => i.id !== item.id) })),
      })),
    onError: (_e, _v, rollback) => rollback?.(),
    onSettled: invalidate,
  })

  return { createChecklist, renameChecklist, deleteChecklist, addItem, updateItem, deleteItem }
}

// Comments ---------------------------------------------------------------------

export function useCommentMutations(boardId: string, cardId: string) {
  const invalidate = useCardInvalidate(boardId, cardId)
  const patch = useDetailPatcher(boardId, cardId)

  const addComment = useMutation({
    mutationFn: async (body: string) => unwrap(await sb().from('comments').insert({ card_id: cardId, body })),
    onSettled: invalidate,
  })

  const editComment = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: string }) =>
      unwrap(await sb().from('comments').update({ body, edited_at: new Date().toISOString() }).eq('id', id)),
    onMutate: ({ id, body }) =>
      patch((d) => ({ ...d, comments: d.comments.map((c) => (c.id === id ? { ...c, body, edited_at: new Date().toISOString() } : c)) })),
    onError: (_e, _v, rollback) => rollback?.(),
    onSettled: invalidate,
  })

  const deleteComment = useMutation({
    mutationFn: async (id: string) => unwrap(await sb().from('comments').delete().eq('id', id)),
    onMutate: (id) => patch((d) => ({ ...d, comments: d.comments.filter((c) => c.id !== id) })),
    onError: (_e, _v, rollback) => rollback?.(),
    onSettled: invalidate,
  })

  return { addComment, editComment, deleteComment }
}

// Attachments --------------------------------------------------------------------

function safeFileName(name: string): string {
  const cleaned = name.normalize('NFKD').replace(/[^\w.-]+/g, '_').replace(/_+/g, '_')
  return cleaned.slice(-80) || 'arquivo'
}

export function useAttachmentMutations(boardId: string, cardId: string, workspaceId: string | undefined) {
  const invalidate = useCardInvalidate(boardId, cardId)

  const upload = useMutation({
    /** Resolves to the new attachment id and its storage path. */
    mutationFn: async (file: File): Promise<{ id: string; path: string }> => {
      if (!workspaceId) throw new Error(tr().states.loadFailed)
      if (file.size > MAX_FILE_BYTES) throw new Error(tr().attachments.tooBig(file.name))
      const path = `${workspaceId}/${cardId}/${crypto.randomUUID()}-${safeFileName(file.name)}`
      const bucket = sb().storage.from('attachments')
      unwrap(await bucket.upload(path, file, { contentType: file.type || 'application/octet-stream' }))
      const res = await sb()
        .from('attachments')
        .insert({
          card_id: cardId,
          storage_path: path,
          file_name: file.name.slice(0, 200),
          mime_type: file.type || 'application/octet-stream',
          size_bytes: file.size,
        })
        .select('id')
        .single()
      if (res.error) {
        await bucket.remove([path])
        throw res.error
      }
      return { id: (res.data as { id: string }).id, path }
    },
    onSettled: invalidate,
  })

  const remove = useMutation({
    mutationFn: async (a: Attachment) => {
      unwrap(await sb().from('attachments').delete().eq('id', a.id))
      // Row first: if the file removal fails the card no longer shows it.
      await sb().storage.from('attachments').remove([a.storage_path])
    },
    onSettled: invalidate,
  })

  return { upload, remove }
}

export { useSignedUrl } from '../lib/images'

export async function downloadAttachment(a: Attachment): Promise<void> {
  const data = unwrap(await sb().storage.from('attachments').createSignedUrl(a.storage_path, 60, { download: a.file_name }))
  window.location.assign(data.signedUrl)
}
