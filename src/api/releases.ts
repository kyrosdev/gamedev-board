import { useMemo } from 'react'
import { mutationOptions, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { sb, unwrap } from '../lib/supabase'
import { qk } from '../lib/keys'
import { byPosition, keyAfterLast } from '../lib/position'
import { useAuth } from '../hooks/auth-context'
import { useLiveTopic, useLiveTopics } from '../hooks/useLiveTopic'
import { tr } from '../i18n'
import { isCardDone } from '../lib/done'
import { CARD_SELECT, patchCardCaches, toBoardCard, type CardQueryRow } from './board'
import { useMyWorkspaces } from './workspaces'
import { useProfileFunctions } from './teams'
import type { Label, List, MyTask, Release, ReleaseCard, ReleaseStatus } from '../lib/types'

// Game updates (releases), done lists, the update page and My tasks.
// Contract for the UI: docs/essentials-spec.md.

// Releases of a workspace ---------------------------------------------------------

/** Every update of the workspace (all statuses), sorted by position. */
export function useReleases(wsId: string | undefined) {
  return useQuery({
    queryKey: qk.releases(wsId ?? ''),
    enabled: !!wsId,
    queryFn: async () =>
      (unwrap(await sb().from('releases').select('*').eq('workspace_id', wsId!)) as Release[]).sort(byPosition),
  })
}

/** One update, read from useReleases. undefined while loading, null when missing. */
export function useRelease(wsId: string | undefined, releaseId: string | undefined): Release | null | undefined {
  const releases = useReleases(wsId)
  if (!releases.data) return releases.isError ? null : undefined
  return releases.data.find((r) => r.id === releaseId) ?? null
}

/** Live: refetches the workspace's updates when one changes. Call once per page. */
export function useReleasesLive(wsId: string | undefined): void {
  useLiveTopics(wsId ? [`workspace:${wsId}`] : [], [qk.releases(wsId ?? '')])
}

export interface ReleaseInput {
  name: string
  version?: string | null
  color?: string
  status?: ReleaseStatus
  /** "YYYY-MM-DD" or null. */
  target_date?: string | null
}

export type ReleasePatch = Partial<Pick<Release, 'name' | 'version' | 'color' | 'status' | 'target_date' | 'position'>>

/** Workspace owners/admins and site admins (enforced by RLS). Appends at the end. */
export function useCreateRelease(wsId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: ReleaseInput) => {
      const releases = qc.getQueryData<Release[]>(qk.releases(wsId)) ?? []
      return unwrap(
        await sb()
          .from('releases')
          .insert({ ...input, workspace_id: wsId, position: keyAfterLast(releases) })
          .select()
          .single(),
      ) as Release
    },
    onSuccess: (release) => {
      qc.setQueryData<Release[]>(qk.releases(wsId), (prev) =>
        prev && !prev.some((r) => r.id === release.id) ? [...prev, release].sort(byPosition) : prev,
      )
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.releases(wsId) }),
  })
}

/** Optimistic edit of one update in the workspace list; rolls back only its own fields. */
export function useUpdateRelease(wsId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: ReleasePatch }) =>
      unwrap(await sb().from('releases').update(patch).eq('id', id)),
    onMutate: async ({ id, patch }) => {
      const key = qk.releases(wsId)
      await qc.cancelQueries({ queryKey: key })
      const prev = qc.getQueryData<Release[]>(key)
      const before = prev?.find((r) => r.id === id)
      if (prev) qc.setQueryData<Release[]>(key, prev.map((r) => (r.id === id ? { ...r, ...patch } : r)).sort(byPosition))
      const old = before
        ? (Object.fromEntries(Object.keys(patch).map((k) => [k, before[k as keyof Release]])) as Partial<Release>)
        : null
      return { old }
    },
    onError: (_e, { id }, ctx) => {
      if (!ctx?.old) return
      qc.setQueryData<Release[]>(qk.releases(wsId), (cur) =>
        cur?.map((r) => (r.id === id ? { ...r, ...ctx.old } : r)).sort(byPosition),
      )
    },
    onSettled: (_d, _e, { id }) => {
      qc.invalidateQueries({ queryKey: qk.releases(wsId) })
      qc.invalidateQueries({ queryKey: qk.release(id) })
      qc.invalidateQueries({ queryKey: qk.myTasks })
    },
  })
}

/** Drag and drop: `position` from keyAtIndex (lib/position.ts) on the sorted list without the moved item. */
export function useReorderRelease(wsId: string) {
  const update = useUpdateRelease(wsId)
  return {
    mutate: (v: { id: string; position: string }) => update.mutate({ id: v.id, patch: { position: v.position } }),
    isPending: update.isPending,
  }
}

/** Deletes the update; its cards stay and lose the link (database: on delete set null). */
export function useDeleteRelease(wsId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      // RLS hides a row it will not delete: no error, zero rows.
      const gone = unwrap(await sb().from('releases').delete().eq('id', id).select('id')) as { id: string }[]
      if (!gone.length) throw new Error(tr().errors.forbidden)
    },
    onSuccess: (_d, id) => {
      qc.setQueryData<Release[]>(qk.releases(wsId), (cur) => cur?.filter((r) => r.id !== id))
      qc.removeQueries({ queryKey: qk.release(id) })
      // Cards on any open board lose their chip.
      qc.invalidateQueries({ queryKey: ['b'] })
      qc.invalidateQueries({ queryKey: qk.myTasks })
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.releases(wsId) }),
  })
}

// Card and list --------------------------------------------------------------------

/** Puts a card in an update (or null = no update). Any board member. */
export function useSetCardRelease(boardId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ cardId, releaseId }: { cardId: string; releaseId: string | null }) =>
      unwrap(await sb().from('cards').update({ release_id: releaseId }).eq('id', cardId)),
    onMutate: ({ cardId, releaseId }) => patchCardCaches(qc, boardId, cardId, { release_id: releaseId }),
    onError: (_e, _v, rollback) => rollback?.(),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.board(boardId) })
      qc.invalidateQueries({ queryKey: qk.allReleasePages })
      qc.invalidateQueries({ queryKey: qk.myTasks })
    },
  })
}

/** Marks a list as a done list (or not). Editors only (viewers get the forbidden error). */
export function useToggleListDone(boardId: string) {
  const qc = useQueryClient()
  return useMutation(toggleListDoneOptions(qc, boardId))
}

/**
 * Options of useToggleListDone, also run outside React by the Complete flow
 * (card/completeCard.tsx) through a MutationObserver, so its work survives an unmount.
 */
export function toggleListDoneOptions(qc: QueryClient, boardId: string) {
  return mutationOptions({
    mutationFn: async ({ listId, isDone }: { listId: string; isDone: boolean }) => {
      // RLS refuses a viewer's update with 0 rows and no error: treat that as forbidden.
      const rows = unwrap(await sb().from('lists').update({ is_done: isDone }).eq('id', listId).select('id'))
      if (!rows.length) throw new Error(tr().errors.forbidden)
    },
    onMutate: async ({ listId, isDone }) => {
      await qc.cancelQueries({ queryKey: qk.lists(boardId) })
      const prev = qc.getQueryData<List[]>(qk.lists(boardId))
      const was = prev?.find((l) => l.id === listId)?.is_done
      if (prev) qc.setQueryData<List[]>(qk.lists(boardId), prev.map((l) => (l.id === listId ? { ...l, is_done: isDone } : l)))
      return { was }
    },
    onError: (_e, { listId }, ctx) => {
      if (ctx?.was === undefined) return
      qc.setQueryData<List[]>(qk.lists(boardId), (cur) => cur?.map((l) => (l.id === listId ? { ...l, is_done: ctx.was! } : l)))
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.lists(boardId) })
      qc.invalidateQueries({ queryKey: qk.allReleasePages })
      qc.invalidateQueries({ queryKey: qk.myTasks })
    },
  })
}

// Update page ---------------------------------------------------------------------

const RELEASE_CARD_SELECT =
  CARD_SELECT +
  ', board:boards!inner(id, name, position, archived_at), list:lists!inner(id, name, position, is_done, archived_at)'

interface ReleaseCardRow extends CardQueryRow {
  board: ReleaseCard['board'] & { archived_at: string | null }
  list: ReleaseCard['list'] & { archived_at: string | null }
}

export interface ReleaseCardsData {
  /** Open cards of the update, from open lists of open boards. Sorted board > list > card position. */
  cards: ReleaseCard[]
  /** Labels of every board those cards are on (label ids are per board). */
  labels: Label[]
}

export function useReleaseCards(releaseId: string | undefined) {
  return useQuery({
    queryKey: qk.releaseCards(releaseId ?? ''),
    enabled: !!releaseId,
    queryFn: async (): Promise<ReleaseCardsData> => {
      const rows = unwrap(
        await sb()
          .from('cards')
          .select(RELEASE_CARD_SELECT)
          .eq('release_id', releaseId!)
          .is('archived_at', null)
          .is('board.archived_at', null)
          .is('list.archived_at', null),
      ) as unknown as ReleaseCardRow[]
      const cards: ReleaseCard[] = rows
        // Defensive: the mock server and old caches do not filter embeds.
        .filter((r) => r.board && r.list && !r.board.archived_at && !r.list.archived_at)
        .map((r) => ({
          ...toBoardCard(r),
          board: { id: r.board.id, name: r.board.name, position: r.board.position },
          list: { id: r.list.id, name: r.list.name, position: r.list.position, is_done: r.list.is_done },
        }))
        .sort((a, b) => byPosition(a.board, b.board) || byPosition(a.list, b.list) || byPosition(a, b))
      const boardIds = [...new Set(cards.map((c) => c.board_id))]
      const labels = boardIds.length
        ? (unwrap(await sb().from('labels').select('*').in('board_id', boardIds).order('created_at')) as Label[])
        : []
      return { cards, labels }
    },
  })
}

/**
 * Live for the update page. release:<id> (every card event) refetches only the
 * page; workspace:<ws> (update edits, board renames, profiles) also refetches
 * the workspace's updates and members.
 */
export function useReleasePageLive(wsId: string | undefined, releaseId: string | undefined): void {
  const ready = !!wsId && !!releaseId
  useLiveTopic(ready ? `release:${releaseId}` : null, [qk.release(releaseId ?? '')])
  useLiveTopic(ready ? `workspace:${wsId}` : null, [
    qk.release(releaseId ?? ''),
    qk.releases(wsId ?? ''),
    qk.members(wsId ?? ''),
  ])
}

/** My tasks shows done cards only from the last 7 days. */
export const MY_TASKS_DONE_DAYS = 7

// My tasks -------------------------------------------------------------------------

/** A card of My tasks with its board, list and update (no member filter). */
const TASK_SELECT =
  CARD_SELECT +
  ', board:boards!inner(id, name, workspace_id, archived_at, workspace:workspaces(id, name))' +
  ', list:lists!inner(id, name, is_done, archived_at)' +
  ', release:releases(id, name, version, color, status)'

const MY_TASK_SELECT = TASK_SELECT + ', mine:card_members!inner(user_id)'

interface MyTaskRow extends CardQueryRow {
  mine?: unknown
  board: MyTask['board'] & { archived_at: string | null }
  list: MyTask['list'] & { archived_at: string | null }
  release: MyTask['release']
}

/** Rows of open lists of open boards, as MyTask, sorted by due date (none last), then title. */
function toMyTasks(rows: MyTaskRow[]): MyTask[] {
  return (
    rows
      // Defensive: the mock server and old caches do not filter embeds.
      .filter((r) => r.board && r.list && !r.board.archived_at && !r.list.archived_at)
      .map((r) => {
        const card: MyTask & { mine?: unknown } = {
          ...toBoardCard(r),
          board: { id: r.board.id, name: r.board.name, workspace_id: r.board.workspace_id, workspace: r.board.workspace ?? null },
          list: { id: r.list.id, name: r.list.name, is_done: r.list.is_done },
          release: r.release ?? null,
        }
        delete card.mine
        return card
      })
      .sort((a, b) => {
        if (a.due_at !== b.due_at) {
          if (!a.due_at) return 1
          if (!b.due_at) return -1
          return a.due_at < b.due_at ? -1 : 1
        }
        return a.title.localeCompare(b.title)
      })
  )
}

/** Labels of every board the cards are on (label ids are per board). */
async function labelsOf(cards: MyTask[]): Promise<Label[]> {
  const boardIds = [...new Set(cards.map((c) => c.board_id))]
  return boardIds.length
    ? (unwrap(await sb().from('labels').select('*').in('board_id', boardIds).order('created_at')) as Label[])
    : []
}

export interface MyTasksData {
  /**
   * Open cards where I am a member, in open lists of open boards, every
   * workspace: not done, or done in the last MY_TASKS_DONE_DAYS days (done_at).
   * Sorted by due date (none last), then title.
   */
  cards: MyTask[]
  /** Labels of every board those cards are on. */
  labels: Label[]
}

export function useMyTasks() {
  const { userId } = useAuth()
  return useQuery({
    queryKey: qk.myTasks,
    enabled: !!userId,
    queryFn: async (): Promise<MyTasksData> => {
      const doneSince = new Date(Date.now() - MY_TASKS_DONE_DAYS * 86400_000).toISOString()
      const rows = unwrap(
        await sb()
          .from('cards')
          .select(MY_TASK_SELECT)
          .eq('mine.user_id', userId!)
          .is('archived_at', null)
          .is('board.archived_at', null)
          .is('list.archived_at', null)
          // Old done cards stay on the server (done_at is null while not done).
          .or(`done_at.is.null,done_at.gte."${doneSince}"`)
          .order('due_at', { ascending: true, nullsFirst: false })
          .order('id'),
      ) as unknown as MyTaskRow[]
      const cards = toMyTasks(rows)
      return { cards, labels: await labelsOf(cards) }
    },
  })
}

// "Para a sua função" ---------------------------------------------------------------

const NO_IDS: string[] = []

/** Ids of my team functions (stable empty array while loading or when none). */
export function useMyFunctionIds(): string[] {
  const { userId } = useAuth()
  const links = useProfileFunctions()
  return useMemo(() => {
    if (!userId || !links.data) return NO_IDS
    const ids = links.data.filter((l) => l.user_id === userId).map((l) => l.function_id)
    return ids.length ? ids.sort() : NO_IDS
  }, [userId, links.data])
}

/**
 * Open cards meant for one of my functions (cards.function_id) that nobody
 * has taken yet (no card members), in open lists of open boards of my
 * workspaces (RLS), not done. Same row shape and order as useMyTasks.
 * Disabled (no data) when I have no functions.
 */
export function useFunctionTasks() {
  const ids = useMyFunctionIds()
  return useQuery({
    queryKey: [...qk.functionTasks, ids.join(',')],
    enabled: ids.length > 0,
    queryFn: async (): Promise<MyTasksData> => {
      const rows = unwrap(
        await sb()
          .from('cards')
          .select(TASK_SELECT)
          .in('function_id', ids)
          .is('archived_at', null)
          .is('done_at', null)
          .is('board.archived_at', null)
          .is('list.archived_at', null)
          .order('due_at', { ascending: true, nullsFirst: false })
          .order('id'),
      ) as unknown as MyTaskRow[]
      // Nobody on it yet. Small set (open cards of my functions), filtered here.
      const cards = toMyTasks(rows).filter((c) => c.member_ids.length === 0 && !c.done_at)
      return { cards, labels: await labelsOf(cards) }
    },
  })
}

/**
 * Takes a card from "Para a sua função": adds me as a card member. Viewers are
 * refused by RLS (the error is toasted). Already a member counts as success.
 * The card leaves the section at once and shows in my tasks after the refetch.
 * Toast the success in the screen: t.teamsFor.taken(card.title).
 */
export function useTakeCard() {
  const qc = useQueryClient()
  const { userId } = useAuth()
  return useMutation({
    mutationFn: async (card: MyTask) => {
      const { error } = await sb().from('card_members').insert({ card_id: card.id, user_id: userId! })
      if (error && (error as { code?: string }).code !== '23505') throw error
    },
    onMutate: async (card) => {
      await qc.cancelQueries({ queryKey: qk.functionTasks })
      const saved = qc.getQueriesData<MyTasksData>({ queryKey: qk.functionTasks })
      qc.setQueriesData<MyTasksData>({ queryKey: qk.functionTasks }, (cur) =>
        cur ? { ...cur, cards: cur.cards.filter((c) => c.id !== card.id) } : cur,
      )
      return () => saved.forEach(([key, data]) => qc.setQueryData(key, data))
    },
    onError: (_e, _v, rollback) => rollback?.(),
    onSettled: (_d, _e, card) => {
      // qk.myTasks is the prefix of qk.functionTasks: both refetch.
      qc.invalidateQueries({ queryKey: qk.myTasks })
      qc.invalidateQueries({ queryKey: qk.board(card.board_id) })
      if (card.release_id) qc.invalidateQueries({ queryKey: qk.release(card.release_id) })
    },
  })
}

/**
 * Live for My tasks: my cards and the untaken cards meant for one of my
 * functions (tasks:<me>), plus boards, updates and function assignments of my
 * workspaces (workspace:<ws>). qk.myTasks is the prefix of qk.functionTasks,
 * so this refreshes "Para a sua função" too.
 */
export function useMyTasksLive(): void {
  const { userId } = useAuth()
  const workspaces = useMyWorkspaces()
  const topics = userId ? [`tasks:${userId}`, ...(workspaces.data ?? []).map((w) => `workspace:${w.id}`)] : []
  // profileFunctions: a function given to me (profiles event) changes the section.
  useLiveTopics(topics, [qk.myTasks, qk.profileFunctions])
}

/** Marks the due date of one of my cards done (or not), from My tasks. */
export function useSetMyTaskDueDone() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ card, done }: { card: MyTask; done: boolean }) => {
      // RLS refuses a viewer with 0 rows and no error: make that an error so the rollback runs.
      const rows = unwrap(await sb().from('cards').update({ due_done: done }).eq('id', card.id).select('id')) as unknown[]
      if (!rows.length) throw new Error(tr().errors.forbidden)
    },
    onMutate: async ({ card, done }) => {
      await qc.cancelQueries({ queryKey: qk.myTasks })
      // done_at mirrors the database trigger, so the card moves to (or out of)
      // "Done in last 7 days" right away instead of after the refetch.
      const patch = (d: boolean, doneAt: string | null) =>
        qc.setQueryData<MyTasksData>(qk.myTasks, (cur) =>
          cur ? { ...cur, cards: cur.cards.map((c) => (c.id === card.id ? { ...c, due_done: d, done_at: doneAt } : c)) } : cur,
        )
      patch(done, isCardDone({ due_done: done }, card.list) ? (card.done_at ?? new Date().toISOString()) : null)
      return () => patch(card.due_done, card.done_at)
    },
    onError: (_e, _v, rollback) => rollback?.(),
    onSettled: (_d, _e, { card }) => {
      qc.invalidateQueries({ queryKey: qk.myTasks })
      qc.invalidateQueries({ queryKey: qk.board(card.board_id) })
      if (card.release_id) qc.invalidateQueries({ queryKey: qk.release(card.release_id) })
    },
  })
}
