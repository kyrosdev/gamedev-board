import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { sb, unwrap } from '../lib/supabase'
import { qk } from '../lib/keys'
import { byPosition, keyAfterLast } from '../lib/position'
import { tr } from '../i18n'
import type { Area, ProfileFunction, TeamFunction } from '../lib/types'

// Areas ("Ramos"), team functions ("Funções") and the functions of each
// person. Site-wide and small: every active user reads all of it, only site
// admins write (RLS). Contract for the UI: docs/funcoes-spec.md.
//
// A card's area is a card column: set it with useUpdateCard(boardId) from
// api/board.ts, patch { area_id: id | null }.

// Queries ---------------------------------------------------------------------------

/** Every area, sorted by position. */
export function useAreas() {
  return useQuery({
    queryKey: qk.areas,
    queryFn: async () => (unwrap(await sb().from('areas').select('*')) as Area[]).sort(byPosition),
  })
}

/** Every team function, sorted by position. */
export function useTeamFunctions() {
  return useQuery({
    queryKey: qk.teamFunctions,
    queryFn: async () => (unwrap(await sb().from('team_functions').select('*')) as TeamFunction[]).sort(byPosition),
  })
}

/** Every user to function link (site-wide). */
export function useProfileFunctions() {
  return useQuery({
    queryKey: qk.profileFunctions,
    queryFn: async () => unwrap(await sb().from('profile_functions').select('user_id, function_id')) as ProfileFunction[],
  })
}

/** A team function with its area (null when the area is not loaded). */
export type TeamFunctionWithArea = TeamFunction & { area: Area | null }

export interface TeamIndex {
  /** Areas sorted by position. */
  areas: Area[]
  /** Functions sorted by their area's position, then their own. */
  functions: TeamFunctionWithArea[]
  areaById: Map<string, Area>
  functionById: Map<string, TeamFunctionWithArea>
  /** Functions of one person, sorted like `functions`. Empty array when none. */
  functionsOf: (userId: string) => TeamFunctionWithArea[]
  isLoading: boolean
  isError: boolean
  /** First error of the three queries, or null. */
  error: Error | null
}

const NONE: TeamFunctionWithArea[] = []

/** Pure helper behind useTeamIndex (also handy in tests). */
export function buildTeamIndex(areas: Area[], functions: TeamFunction[], links: ProfileFunction[]) {
  const areaById = new Map(areas.map((a) => [a.id, a]))
  const areaRank = new Map(areas.map((a, i) => [a.id, i]))
  const withArea = functions
    .map((f) => ({ ...f, area: areaById.get(f.area_id) ?? null }))
    .sort((a, b) => (areaRank.get(a.area_id) ?? 1e9) - (areaRank.get(b.area_id) ?? 1e9) || byPosition(a, b))
  const functionById = new Map(withArea.map((f) => [f.id, f]))
  const rank = new Map(withArea.map((f, i) => [f.id, i]))
  const byUser = new Map<string, TeamFunctionWithArea[]>()
  for (const l of links) {
    const f = functionById.get(l.function_id)
    if (!f) continue
    const list = byUser.get(l.user_id)
    if (list) list.push(f)
    else byUser.set(l.user_id, [f])
  }
  byUser.forEach((list) => list.sort((a, b) => rank.get(a.id)! - rank.get(b.id)!))
  return {
    areas,
    functions: withArea,
    areaById,
    functionById,
    functionsOf: (userId: string) => byUser.get(userId) ?? NONE,
  }
}

/** Areas, functions and links in one memoized lookup. */
export function useTeamIndex(): TeamIndex {
  const areas = useAreas()
  const functions = useTeamFunctions()
  const links = useProfileFunctions()
  const index = useMemo(
    () => buildTeamIndex(areas.data ?? [], functions.data ?? [], links.data ?? []),
    [areas.data, functions.data, links.data],
  )
  return {
    ...index,
    isLoading: areas.isLoading || functions.isLoading || links.isLoading,
    isError: areas.isError || functions.isError || links.isError,
    error: areas.error ?? functions.error ?? links.error,
  }
}

// Mutations (site admins) ----------------------------------------------------------

/** Card areas and function chips are shown everywhere: refresh what is on screen. */
function invalidateAll(qc: QueryClient, cards = false) {
  qc.invalidateQueries({ queryKey: qk.teams })
  if (cards) {
    qc.invalidateQueries({ queryKey: ['b'] })
    qc.invalidateQueries({ queryKey: qk.allReleasePages })
    qc.invalidateQueries({ queryKey: qk.myTasks })
  }
}

/** Optimistic patch of one row in a sorted cache. Returns a rollback. */
async function patchRow<T extends { id: string; position: string }>(qc: QueryClient, key: readonly unknown[], id: string, patch: Partial<T>) {
  await qc.cancelQueries({ queryKey: key })
  const prev = qc.getQueryData<T[]>(key)
  if (prev) qc.setQueryData<T[]>(key, prev.map((r) => (r.id === id ? { ...r, ...patch } : r)).sort(byPosition))
  return () => qc.setQueryData(key, prev)
}

export type AreaInput = Pick<Area, 'name' | 'color'>
export type AreaPatch = Partial<Pick<Area, 'name' | 'color' | 'position'>>

/** Appends a new area at the end. `inlineErrors`: the caller shows errors itself. */
export function useCreateArea(inlineErrors = false) {
  const qc = useQueryClient()
  return useMutation({
    meta: { inlineErrors },
    mutationFn: async (input: AreaInput) => {
      const areas = qc.getQueryData<Area[]>(qk.areas) ?? []
      return unwrap(
        await sb()
          .from('areas')
          .insert({ name: input.name.trim(), color: input.color, position: keyAfterLast(areas) })
          .select()
          .single(),
      ) as Area
    },
    onSuccess: (area) =>
      qc.setQueryData<Area[]>(qk.areas, (prev) =>
        prev && !prev.some((a) => a.id === area.id) ? [...prev, area].sort(byPosition) : prev,
      ),
    onSettled: () => invalidateAll(qc),
  })
}

/** Rename, recolor or move (position from keyAtIndex) one area. Optimistic. */
export function useUpdateArea(inlineErrors = false) {
  const qc = useQueryClient()
  return useMutation({
    meta: { inlineErrors },
    mutationFn: async ({ id, patch }: { id: string; patch: AreaPatch }) => {
      const body = patch.name !== undefined ? { ...patch, name: patch.name.trim() } : patch
      const rows = unwrap(await sb().from('areas').update(body).eq('id', id).select('id')) as unknown[]
      if (!rows.length) throw new Error(tr().errors.forbidden)
    },
    onMutate: ({ id, patch }) => patchRow<Area>(qc, qk.areas, id, patch),
    onError: (_e, _v, rollback) => rollback?.(),
    onSettled: () => invalidateAll(qc),
  })
}

/** Deletes the area, its functions (and who had them) and clears it from cards (database cascades). */
export function useDeleteArea() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const gone = unwrap(await sb().from('areas').delete().eq('id', id).select('id')) as unknown[]
      if (!gone.length) throw new Error(tr().errors.forbidden)
    },
    onSuccess: (_d, id) => {
      // Mirror the cascade so no function chip renders without its area until the refetch.
      const fns = qc.getQueryData<TeamFunction[]>(qk.teamFunctions) ?? []
      const goneFns = new Set(fns.filter((f) => f.area_id === id).map((f) => f.id))
      qc.setQueryData<Area[]>(qk.areas, (cur) => cur?.filter((a) => a.id !== id))
      qc.setQueryData<TeamFunction[]>(qk.teamFunctions, (cur) => cur?.filter((f) => f.area_id !== id))
      qc.setQueryData<ProfileFunction[]>(qk.profileFunctions, (cur) => cur?.filter((l) => !goneFns.has(l.function_id)))
    },
    onSettled: () => invalidateAll(qc, true),
  })
}

export type TeamFunctionInput = Pick<TeamFunction, 'area_id' | 'name'>
export type TeamFunctionPatch = Partial<Pick<TeamFunction, 'area_id' | 'name' | 'position'>>

/** Appends a new function at the end. */
export function useCreateTeamFunction(inlineErrors = false) {
  const qc = useQueryClient()
  return useMutation({
    meta: { inlineErrors },
    mutationFn: async (input: TeamFunctionInput) => {
      const functions = qc.getQueryData<TeamFunction[]>(qk.teamFunctions) ?? []
      return unwrap(
        await sb()
          .from('team_functions')
          .insert({ area_id: input.area_id, name: input.name.trim(), position: keyAfterLast(functions) })
          .select()
          .single(),
      ) as TeamFunction
    },
    onSuccess: (fn) =>
      qc.setQueryData<TeamFunction[]>(qk.teamFunctions, (prev) =>
        prev && !prev.some((f) => f.id === fn.id) ? [...prev, fn].sort(byPosition) : prev,
      ),
    onSettled: () => invalidateAll(qc),
  })
}

/** Rename, move to another area or reorder one function. Optimistic. */
export function useUpdateTeamFunction(inlineErrors = false) {
  const qc = useQueryClient()
  return useMutation({
    meta: { inlineErrors },
    mutationFn: async ({ id, patch }: { id: string; patch: TeamFunctionPatch }) => {
      const body = patch.name !== undefined ? { ...patch, name: patch.name.trim() } : patch
      const rows = unwrap(await sb().from('team_functions').update(body).eq('id', id).select('id')) as unknown[]
      if (!rows.length) throw new Error(tr().errors.forbidden)
    },
    onMutate: ({ id, patch }) => patchRow<TeamFunction>(qc, qk.teamFunctions, id, patch),
    onError: (_e, _v, rollback) => rollback?.(),
    onSettled: () => invalidateAll(qc),
  })
}

/** Deletes the function; people who had it lose it (database cascade). */
export function useDeleteTeamFunction() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const gone = unwrap(await sb().from('team_functions').delete().eq('id', id).select('id')) as unknown[]
      if (!gone.length) throw new Error(tr().errors.forbidden)
    },
    onSuccess: (_d, id) => {
      qc.setQueryData<TeamFunction[]>(qk.teamFunctions, (cur) => cur?.filter((f) => f.id !== id))
      qc.setQueryData<ProfileFunction[]>(qk.profileFunctions, (cur) => cur?.filter((l) => l.function_id !== id))
    },
    onSettled: () => invalidateAll(qc),
  })
}

/** Replaces the whole set of functions of one person. Optimistic. */
export function useSetUserFunctions() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ userId, functionIds }: { userId: string; functionIds: string[] }) => {
      const current = (
        unwrap(await sb().from('profile_functions').select('function_id').eq('user_id', userId)) as { function_id: string }[]
      ).map((l) => l.function_id)
      const wanted = new Set(functionIds)
      const toRemove = current.filter((id) => !wanted.has(id))
      const toAdd = [...wanted].filter((id) => !current.includes(id))
      if (toRemove.length) {
        // RLS hides rows it will not delete: no error, zero rows. Zero rows can also mean
        // another admin removed them first, so only fail when the links are still there.
        const gone = unwrap(
          await sb().from('profile_functions').delete().eq('user_id', userId).in('function_id', toRemove).select('function_id'),
        ) as unknown[]
        if (!gone.length) {
          const left = unwrap(
            await sb().from('profile_functions').select('function_id').eq('user_id', userId).in('function_id', toRemove),
          ) as unknown[]
          if (left.length) throw new Error(tr().errors.forbidden)
        }
      }
      if (toAdd.length) {
        unwrap(
          await sb()
            .from('profile_functions')
            .upsert(
              toAdd.map((function_id) => ({ user_id: userId, function_id })),
              { onConflict: 'user_id,function_id', ignoreDuplicates: true },
            ),
        )
      }
    },
    onMutate: async ({ userId, functionIds }) => {
      await qc.cancelQueries({ queryKey: qk.profileFunctions })
      const prev = qc.getQueryData<ProfileFunction[]>(qk.profileFunctions)
      if (prev) {
        qc.setQueryData<ProfileFunction[]>(qk.profileFunctions, [
          ...prev.filter((l) => l.user_id !== userId),
          ...functionIds.map((function_id) => ({ user_id: userId, function_id })),
        ])
      }
      return () => qc.setQueryData(qk.profileFunctions, prev)
    },
    onError: (_e, _v, rollback) => rollback?.(),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.profileFunctions }),
  })
}
