import { myWorkspaces, unwrap } from './client.mjs'
import { UserError } from './errors.mjs'
import { byPosition } from './position.mjs'

// Name-or-id lookups. Every lookup reads through RLS, so "not found" also
// covers "not visible to this account".

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (s) => typeof s === 'string' && UUID_RE.test(s.trim())

/** Columns of a card used by the write tools. */
export const CARD_ROW =
  'id, title, board_id, list_id, position, start_at, due_at, due_done, done_at, archived_at, area_id, function_id, release_id'

function listCandidates(items, describe, max = 25) {
  const shown = items.slice(0, max).map((i) => JSON.stringify(describe(i)))
  const more = items.length > max ? ` (+${items.length - max} more)` : ''
  return shown.join('\n') + more
}

/**
 * One item by id or exact name (case ignored). A partial name never picks an
 * item on its own: it only lists the close matches, so a write cannot land on
 * a different item ("Bug" must not pick "Debug").
 * `namesOf` gives the names an item answers to; `describe` the candidate line.
 */
export function pickOne(kind, ref, items, namesOf, describe) {
  const r = String(ref ?? '').trim()
  if (!r) throw new UserError(`Give a ${kind} (id or name).`)
  if (isUuid(r)) {
    const hit = items.find((i) => i.id === r.toLowerCase())
    if (hit) return hit
    throw new UserError(`No ${kind} with id ${r} (or it is not visible to this account).`)
  }
  const low = r.toLowerCase()
  const names = (i) => namesOf(i).filter(Boolean).map((n) => String(n).toLowerCase())
  const exact = items.filter((i) => names(i).includes(low))
  if (exact.length === 1) return exact[0]
  if (exact.length > 1) {
    throw new UserError(`"${r}" matches more than one ${kind}. Use the id:\n${listCandidates(exact, describe)}`)
  }
  const partial = items.filter((i) => names(i).some((n) => n.includes(low)))
  if (partial.length) {
    throw new UserError(`No ${kind} is named exactly "${r}". Close matches (use the id or the exact name):\n${listCandidates(partial, describe)}`)
  }
  throw new UserError(
    items.length
      ? `No ${kind} matches "${r}". Available:\n${listCandidates(items, describe)}`
      : `No ${kind} matches "${r}" (none available).`,
  )
}

// Workspaces ------------------------------------------------------------------------

const wsLine = (w) => ({ id: w.id, name: w.name })

/** A workspace of mine; omitted = my only workspace. */
export async function resolveWorkspace(ref) {
  const all = await myWorkspaces()
  if (ref == null || String(ref).trim() === '') {
    if (all.length === 1) return all[0]
    throw new UserError(`This account is in ${all.length} workspaces. Say which one:\n${listCandidates(all, wsLine)}`)
  }
  return pickOne('workspace', ref, all, (w) => [w.name], wsLine)
}

/** The given workspace, or all of mine. */
export async function workspacesFor(ref) {
  return ref ? [await resolveWorkspace(ref)] : myWorkspaces()
}

// Boards and lists -----------------------------------------------------------------------

const boardLine = (b) => ({ id: b.id, name: b.name, workspace: b.workspace_name })

export async function boardsOf(sb, workspaces) {
  const out = []
  for (const w of workspaces) {
    const rows = unwrap(await sb.from('boards').select('*').eq('workspace_id', w.id))
    out.push(...rows.sort(byPosition).map((b) => ({ ...b, workspace_name: w.name })))
  }
  return out
}

/** A board by id (archived ones too) or by name among open boards of my workspaces. */
export async function resolveBoard(sb, ref, workspaceRef) {
  if (isUuid(ref)) {
    const board = unwrap(await sb.from('boards').select('*').eq('id', ref.trim()).maybeSingle())
    if (!board) throw new UserError(`No board with id ${ref} (or it is not visible to this account).`)
    const ws = (await myWorkspaces()).find((w) => w.id === board.workspace_id)
    return { ...board, workspace_name: ws?.name ?? null }
  }
  const boards = (await boardsOf(sb, await workspacesFor(workspaceRef))).filter((b) => !b.archived_at)
  return pickOne('board', ref, boards, (b) => [b.name], boardLine)
}

/** Open lists of a board, in board order. */
export async function openLists(sb, boardId) {
  const rows = unwrap(await sb.from('lists').select('*').eq('board_id', boardId).is('archived_at', null))
  return rows.sort(byPosition)
}

const listLine = (l) => ({ id: l.id, name: l.name, done_list: l.is_done })

export async function resolveList(sb, ref, boardId) {
  return pickOne('list', ref, await openLists(sb, boardId), (l) => [l.name], listLine)
}

/** A list (and its board): by id alone, or by name within `boardRef`. */
export async function resolveListAndBoard(sb, listRef, boardRef) {
  if (boardRef) {
    const board = await resolveBoard(sb, boardRef)
    return { board, list: await resolveList(sb, listRef, board.id) }
  }
  if (!isUuid(listRef)) throw new UserError('Give the board too when the list is a name (or pass the list id).')
  const list = unwrap(await sb.from('lists').select('*').eq('id', listRef.trim()).maybeSingle())
  if (!list) throw new UserError(`No list with id ${listRef} (or it is not visible to this account).`)
  if (list.archived_at) throw new UserError(`The list "${list.name}" is archived.`)
  return { board: await resolveBoard(sb, list.board_id), list }
}

// Cards ------------------------------------------------------------------------------------

/**
 * Escapes LIKE wildcards; PostgREST also reads `*` as `%` (same as src/api/blockers.ts).
 * `exact`: the whole title (case ignored) instead of "contains".
 */
export function likePattern(text, exact = false) {
  const body = text.replace(/[\\%_]/g, (ch) => `\\${ch}`).replace(/\*/g, '_')
  return exact ? body : `%${body}%`
}

const SEARCH_FIELDS =
  'id, title, board_id, list_id, due_done, archived_at, updated_at, ' +
  'board:boards!inner(name, workspace_id, archived_at), list:lists!inner(name, is_done, archived_at)'

/**
 * Cards of one workspace whose title contains `text` (newest first), in open
 * lists of open boards. Same query as useSearchWorkspaceCards on the site.
 */
export async function searchWorkspaceCards(sb, workspaceId, text, { boardId, limit = 20, archived = false, exact = false } = {}) {
  let q = sb
    .from('cards')
    .select(SEARCH_FIELDS)
    .eq('board.workspace_id', workspaceId)
    .is('board.archived_at', null)
    .is('list.archived_at', null)
  q = archived ? q.not('archived_at', 'is', null) : q.is('archived_at', null)
  if (boardId) q = q.eq('board_id', boardId)
  const t = (text ?? '').trim()
  if (t) q = q.ilike('title', likePattern(t, exact))
  return unwrap(await q.order('updated_at', { ascending: false }).limit(limit))
}

const cardLine = (c) => ({ id: c.id, title: c.title, board: c.board?.name, list: c.list?.name })

/**
 * A card by id, or by exact title (case ignored) in the given board or in my
 * workspaces; a partial title only returns the close matches as an error.
 * `archived`: look among archived cards (restore).
 * Returns the CARD_ROW columns.
 */
export async function resolveCard(sb, ref, { board: boardRef, archived = false } = {}) {
  const r = String(ref ?? '').trim()
  if (!r) throw new UserError('Give a card (id or title).')
  if (isUuid(r)) {
    const card = unwrap(await sb.from('cards').select(CARD_ROW).eq('id', r).maybeSingle())
    if (!card) throw new UserError(`No card with id ${r} (or it is not visible to this account).`)
    return card
  }
  let scopes
  if (boardRef) {
    const board = await resolveBoard(sb, boardRef)
    scopes = [{ workspaceId: board.workspace_id, boardId: board.id }]
  } else {
    scopes = (await myWorkspaces()).map((w) => ({ workspaceId: w.id }))
  }
  const search = async (exact) => {
    const out = []
    for (const s of scopes) out.push(...(await searchWorkspaceCards(sb, s.workspaceId, r, { boardId: s.boardId, limit: 50, archived, exact })))
    return out
  }
  // Exact title first (not capped by the partial search below), then "contains"
  // so the error can list the close matches.
  let found = await search(true)
  if (!found.length) found = await search(false)
  const hit = pickOne(archived ? 'archived card' : 'card', r, found, (c) => [c.title], cardLine)
  return unwrap(await sb.from('cards').select(CARD_ROW).eq('id', hit.id).single())
}

// People --------------------------------------------------------------------------------------

/** Workspace members with their public profile. */
export async function membersOf(sb, workspaceId) {
  const rows = unwrap(
    await sb
      .from('workspace_members')
      .select('workspace_id, user_id, role, joined_at, profiles(id, username, display_name, avatar_color, avatar_path)')
      .eq('workspace_id', workspaceId),
  )
  return rows
    .filter((m) => m.profiles)
    .map((m) => ({ id: m.user_id, username: m.profiles.username, display_name: m.profiles.display_name, role: m.role }))
}

const personLine = (p) => ({ id: p.id, username: p.username, name: p.display_name })

/** A workspace member by id, username, display name or "me". */
export async function resolvePerson(sb, ref, workspaceId, me) {
  const r = String(ref ?? '').trim().replace(/^@/, '')
  if (r.toLowerCase() === 'me') return { id: me.id, username: me.username, display_name: me.display_name }
  const people = await membersOf(sb, workspaceId)
  return pickOne('workspace member', r, people, (p) => [p.username, p.display_name], personLine)
}

// Labels, areas, functions, templates ------------------------------------------------------

export async function boardLabels(sb, boardId) {
  return unwrap(await sb.from('labels').select('*').eq('board_id', boardId).order('created_at'))
}

export const labelName = (l) => l.name || `(${l.color})`

export async function resolveLabel(sb, ref, boardId) {
  const labels = await boardLabels(sb, boardId)
  return pickOne('label of this board', ref, labels, (l) => [l.name, l.name ? null : l.color], (l) => ({ id: l.id, name: labelName(l), color: l.color }))
}

/** Site-wide areas and team functions, sorted (functions carry their area). */
export async function teams(sb) {
  const areas = unwrap(await sb.from('areas').select('*')).sort(byPosition)
  const areaById = new Map(areas.map((a) => [a.id, a]))
  const rank = new Map(areas.map((a, i) => [a.id, i]))
  const functions = unwrap(await sb.from('team_functions').select('*'))
    .map((f) => ({ ...f, area: areaById.get(f.area_id) ?? null }))
    .sort((a, b) => (rank.get(a.area_id) ?? 1e9) - (rank.get(b.area_id) ?? 1e9) || byPosition(a, b))
  return { areas, functions, areaById, functionById: new Map(functions.map((f) => [f.id, f])) }
}

export async function resolveArea(sb, ref) {
  const { areas } = await teams(sb)
  return pickOne('area', ref, areas, (a) => [a.name], (a) => ({ id: a.id, name: a.name }))
}

export async function resolveFunction(sb, ref) {
  const { functions } = await teams(sb)
  return pickOne('team function', ref, functions, (f) => [f.name], (f) => ({ id: f.id, name: f.name, area: f.area?.name }))
}

export async function templatesOf(sb, workspaceId) {
  return unwrap(await sb.from('card_templates').select('*').eq('workspace_id', workspaceId)).sort(byPosition)
}

export async function resolveTemplate(sb, ref, workspaceId) {
  return pickOne('template', ref, await templatesOf(sb, workspaceId), (t) => [t.name], (t) => ({ id: t.id, name: t.name }))
}
