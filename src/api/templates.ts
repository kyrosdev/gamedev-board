import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { JSONContent } from '@tiptap/react'
import { sb, unwrap } from '../lib/supabase'
import { qk } from '../lib/keys'
import { byPosition, keyBetween } from '../lib/position'
import { errorMessage } from '../lib/errors'
import { tr, type Lang } from '../i18n'
import { pt } from '../i18n/pt'
import { en } from '../i18n/en'
import type { CardDetail } from '../lib/types'

// Card templates of a workspace (docs/dev-tools-spec.md section 2).
// The list lives under ['ws', wsId], so every workspace:<id> listener
// refreshes it when someone else changes a template.

export interface TemplateChecklist {
  title: string
  /** Item texts, in order. */
  items: string[]
}

export interface CardTemplate {
  id: string
  workspace_id: string
  name: string
  title: string
  description: JSONContent | null
  /** Palette key or #rrggbb. */
  cover_color: string | null
  area_id: string | null
  function_id: string | null
  checklists: TemplateChecklist[]
  position: string
  created_by: string | null
  created_at: string
  updated_at: string
}

/** What a template stores (everything the user chooses). */
export type TemplateInput = Pick<
  CardTemplate,
  'name' | 'title' | 'description' | 'cover_color' | 'area_id' | 'function_id' | 'checklists'
>

// Database limits (private.valid_template_checklists and the table checks).
const MAX_CHECKLISTS = 10
const MAX_ITEMS = 50

export function useCardTemplates(workspaceId: string | undefined) {
  return useQuery({
    queryKey: qk.templates(workspaceId ?? ''),
    enabled: !!workspaceId,
    queryFn: async () =>
      (unwrap(await sb().from('card_templates').select('*').eq('workspace_id', workspaceId!)) as CardTemplate[]).sort(
        byPosition,
      ),
  })
}

/** A template from a card: its content, checklist items unchecked, within the database limits. */
export function templateFromCard(card: CardDetail, name: string): TemplateInput {
  return {
    name: name.trim().slice(0, 80),
    title: card.title,
    description: card.description,
    cover_color: card.cover_color,
    area_id: card.area_id,
    function_id: card.function_id,
    checklists: [...card.checklists]
      .sort(byPosition)
      .slice(0, MAX_CHECKLISTS)
      .map((c) => ({
        title: c.title,
        items: [...c.items]
          .sort(byPosition)
          .map((i) => i.text.trim())
          .filter(Boolean)
          .slice(0, MAX_ITEMS),
      })),
  }
}

/** The game dev starters offered in settings, in the given language. */
export function SUGGESTED_TEMPLATES(lang: Lang): TemplateInput[] {
  const dict = lang === 'en' ? en : pt
  return dict.templates.suggested.map((s) => ({
    name: s.name,
    title: s.title,
    description: null,
    cover_color: null,
    area_id: null,
    function_id: null,
    checklists: s.checklists.map((c) => ({ title: c.title, items: [...c.items] })),
  }))
}

/** Number of checklist items in a template. */
export const templateItemCount = (tpl: Pick<CardTemplate, 'checklists'>) =>
  tpl.checklists.reduce((n, c) => n + c.items.length, 0)

/** Same name rule as "Adicionar modelos sugeridos": trimmed, case ignored. */
export const sameTemplateName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Text for errors of the template RPC and writes, in the current language. */
export function templateErrorMessage(err: unknown): string {
  const msg = ((err as { message?: string } | null)?.message ?? '').trim()
  const t = tr().templates.errors
  if (msg === 'template_not_found') return t.notFound
  if (msg === 'template_other_workspace') return t.otherWorkspace
  if (msg === 'template_list_not_found') return t.listNotFound
  return errorMessage(err)
}

/**
 * Position of the last template of the workspace, read from the database: the
 * cached list can be missing (card modal) or stale (another member added one).
 * The column uses the "C" collation, so this order matches byPosition.
 */
async function lastTemplatePosition(workspaceId: string): Promise<string | null> {
  const rows = unwrap(
    await sb()
      .from('card_templates')
      .select('position')
      .eq('workspace_id', workspaceId)
      .order('position', { ascending: false })
      .limit(1),
  ) as { position: string }[]
  return rows[0]?.position ?? null
}

/**
 * Insert (no id: appended at the end) or update (id: only the given fields).
 * Editors only; RLS refuses viewers.
 */
export function useSaveTemplate(workspaceId: string) {
  const qc = useQueryClient()
  const key = qk.templates(workspaceId)
  return useMutation({
    // The UI shows its own error toast with the mapped text.
    meta: { inlineErrors: true },
    mutationFn: async (v: { id?: string; patch: Partial<TemplateInput> }) => {
      if (v.id) {
        // RLS refuses a viewer's update with 0 rows and no error.
        const rows = unwrap(await sb().from('card_templates').update(v.patch).eq('id', v.id).select('id')) as unknown[]
        if (!rows.length) throw new Error(tr().errors.forbidden)
        return null
      }
      const position = keyBetween(await lastTemplatePosition(workspaceId), null)
      return unwrap(
        await sb()
          .from('card_templates')
          .insert({ ...v.patch, workspace_id: workspaceId, position })
          .select()
          .single(),
      ) as CardTemplate
    },
    onMutate: async (v) => {
      if (!v.id) return null
      await qc.cancelQueries({ queryKey: key })
      const before = qc.getQueryData<CardTemplate[]>(key)?.find((tpl) => tpl.id === v.id)
      qc.setQueryData<CardTemplate[]>(key, (cur) => cur?.map((tpl) => (tpl.id === v.id ? { ...tpl, ...v.patch } : tpl)))
      // Per-entity rollback: only the fields this save changed.
      const old = before
        ? (Object.fromEntries(Object.keys(v.patch).map((k) => [k, before[k as keyof CardTemplate]])) as Partial<CardTemplate>)
        : null
      return old
    },
    onError: (_e, v, old) => {
      if (!v.id || !old) return
      qc.setQueryData<CardTemplate[]>(key, (cur) => cur?.map((tpl) => (tpl.id === v.id ? { ...tpl, ...old } : tpl)))
    },
    onSuccess: (created) => {
      if (!created) return
      qc.setQueryData<CardTemplate[]>(key, (cur) =>
        cur && !cur.some((tpl) => tpl.id === created.id) ? [...cur, created].sort(byPosition) : cur,
      )
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
}

/** Adds several templates at the end, in order (settings: suggested templates). */
export function useAddTemplates(workspaceId: string) {
  const qc = useQueryClient()
  const key = qk.templates(workspaceId)
  return useMutation({
    // The UI shows its own error toast with the mapped text.
    meta: { inlineErrors: true },
    mutationFn: async (inputs: TemplateInput[]) => {
      if (!inputs.length) return
      let last = await lastTemplatePosition(workspaceId)
      const rows = inputs.map((input) => {
        last = keyBetween(last, null)
        return { ...input, workspace_id: workspaceId, position: last }
      })
      unwrap(await sb().from('card_templates').insert(rows))
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
}

export function useDeleteTemplate(workspaceId: string) {
  const qc = useQueryClient()
  const key = qk.templates(workspaceId)
  return useMutation({
    // The UI shows its own error toast with the mapped text.
    meta: { inlineErrors: true },
    mutationFn: async (id: string) => {
      // RLS hides a row it will not delete: no error, zero rows.
      const gone = unwrap(await sb().from('card_templates').delete().eq('id', id).select('id')) as unknown[]
      if (!gone.length) throw new Error(tr().errors.forbidden)
    },
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: key })
      const before = qc.getQueryData<CardTemplate[]>(key)?.find((tpl) => tpl.id === id)
      qc.setQueryData<CardTemplate[]>(key, (cur) => cur?.filter((tpl) => tpl.id !== id))
      return before
    },
    onError: (_e, _id, before) => {
      if (!before) return
      qc.setQueryData<CardTemplate[]>(key, (cur) =>
        cur && !cur.some((tpl) => tpl.id === before.id) ? [...cur, before].sort(byPosition) : cur,
      )
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
}

/**
 * Creates a card from a template at `position` of `listId` (with its
 * checklists) and returns the new card id. `title` empty = the template's.
 * `releaseId`: the focused update (lib/focus.ts releaseForNewCard) or null.
 */
export function useCreateCardFromTemplate(boardId: string) {
  const qc = useQueryClient()
  return useMutation({
    // The UI shows its own error toast with the mapped text.
    meta: { inlineErrors: true },
    mutationFn: async (v: { templateId: string; listId: string; position: string; title?: string; releaseId?: string | null }) =>
      unwrap(
        await sb().rpc('create_card_from_template', {
          p_template: v.templateId,
          p_list: v.listId,
          p_position: v.position,
          p_title: v.title?.trim() || null,
          p_release: v.releaseId ?? null,
        }),
      ) as string,
    onSettled: (_d, _e, v) => {
      qc.invalidateQueries({ queryKey: qk.board(boardId) })
      if (v.releaseId) qc.invalidateQueries({ queryKey: qk.release(v.releaseId) })
      // A template with a "Para" function shows up in "Para a sua função".
      qc.invalidateQueries({ queryKey: qk.myTasks })
    },
  })
}
