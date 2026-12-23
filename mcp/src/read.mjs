import { z } from 'zod'
import { myWorkspaces, unwrap } from './client.mjs'
import { docToMarkdown } from './doc.mjs'
import { UserError } from './errors.mjs'
import { byPosition } from './position.mjs'
import {
  boardLabels,
  boardsOf,
  labelName,
  membersOf,
  openLists,
  pickOne,
  resolveBoard,
  resolveCard,
  resolveWorkspace,
  searchWorkspaceCards,
  teams,
  templatesOf,
  workspacesFor,
} from './resolve.mjs'

// Same selects as the site (src/api/board.ts, card.ts, blockers.ts,
// releases.ts, notifications.ts), so the server sees the same queries.

export const CARD_SELECT =
  '*, card_labels(label_id), card_members(user_id), checklists(checklist_items(done)), comments(count), ' +
  'attachments!attachments_card_id_fkey(count), cover:attachments!cards_cover_attachment_fk(storage_path), ' +
  'blockers:card_blockers!card_blockers_card_id_fkey(blocker:cards!card_blockers_blocker_id_fkey(' +
  'id, due_done, archived_at, list:lists(is_done, archived_at), board:boards(archived_at)))'

const DETAIL_SELECT =
  '*, card_labels(label_id), card_members(user_id), checklists(*, checklist_items(*)), comments(*), ' +
  'attachments!attachments_card_id_fkey(*)'

const BLOCKER_FIELDS =
  'id, title, board_id, due_done, archived_at, board:boards(name, archived_at), list:lists(is_done, archived_at)'

const TASK_SELECT =
  CARD_SELECT +
  ', board:boards!inner(id, name, workspace_id, archived_at, workspace:workspaces(id, name))' +
  ', list:lists!inner(id, name, is_done, archived_at)' +
  ', release:releases(id, name, version, color, status)'

const NOTIFICATION_SELECT =
  'id, type, card_id, read_at, created_at, due_at, ' +
  'actor:profiles!notifications_actor_id_fkey(id, display_name, avatar_color, avatar_path), ' +
  'card:cards(id, title, board_id, board:boards(name)), comment:comments(body), fn:team_functions(name)'

/** Done rule of the site (src/lib/done.ts): due date done OR card in a done list. */
export const isDone = (card, list) => !!card.due_done || !!list?.is_done

/** Open blockers only: a done card, or one archived with its list or board, no longer blocks. */
function openBlockerCount(row) {
  return (row.blockers ?? []).filter(
    ({ blocker: c }) => c && !c.archived_at && !c.list?.archived_at && !c.board?.archived_at && !isDone(c, c.list),
  ).length
}

const releaseName = (r) => (r ? (r.version ? `${r.name} ${r.version}` : r.name) : null)

/** Drops null, undefined, false, 0 and empty arrays to keep outputs short. */
function compact(obj) {
  return Object.fromEntries(
    Object.entries(obj).filter(([, v]) => v !== null && v !== undefined && v !== false && v !== 0 && !(Array.isArray(v) && !v.length)),
  )
}

/** Lookups shared by the card summaries of one workspace. */
async function workspaceIndex(sb, workspaceId) {
  const [people, team, releases] = await Promise.all([
    membersOf(sb, workspaceId),
    teams(sb),
    sb.from('releases').select('*').eq('workspace_id', workspaceId),
  ])
  return {
    people: new Map(people.map((p) => [p.id, p])),
    team,
    releases: new Map(unwrap(releases).map((r) => [r.id, r])),
  }
}

const personName = (index, id) => index.people.get(id)?.username ?? id

/** One board card (CARD_SELECT row) as a compact summary. */
function summarizeCard(row, list, index, labels) {
  const items = (row.checklists ?? []).flatMap((c) => c.checklist_items ?? [])
  const done = items.filter((i) => i.done).length
  const fn = row.function_id ? index.team.functionById.get(row.function_id) : null
  return compact({
    id: row.id,
    title: row.title,
    labels: (row.card_labels ?? []).map((l) => {
      const label = labels.get(l.label_id)
      return label ? labelName(label) : l.label_id
    }),
    members: (row.card_members ?? []).map((m) => personName(index, m.user_id)),
    due: row.due_at,
    due_done: row.due_at ? row.due_done : null,
    done: isDone(row, list),
    blocked_by_open: openBlockerCount(row),
    checklist: items.length ? `${done}/${items.length}` : null,
    comments: row.comments?.[0]?.count ?? 0,
    attachments: row.attachments?.[0]?.count ?? 0,
    area: row.area_id ? (index.team.areaById.get(row.area_id)?.name ?? row.area_id) : null,
    for_function: fn ? fn.name : null,
    update: row.release_id ? (releaseName(index.releases.get(row.release_id)) ?? row.release_id) : null,
  })
}

/** Rows with their board and list embedded (My tasks), as compact tasks. */
function summarizeTasks(rows) {
  return rows
    .filter((r) => r.board && r.list && !r.board.archived_at && !r.list.archived_at)
    .sort((a, b) => {
      if (a.due_at !== b.due_at) {
        if (!a.due_at) return 1
        if (!b.due_at) return -1
        return a.due_at < b.due_at ? -1 : 1
      }
      return a.title.localeCompare(b.title)
    })
    .map((r) => {
      const items = (r.checklists ?? []).flatMap((c) => c.checklist_items ?? [])
      return compact({
        id: r.id,
        title: r.title,
        workspace: r.board.workspace?.name,
        board: r.board.name,
        board_id: r.board.id,
        list: r.list.name,
        due: r.due_at,
        done: isDone(r, r.list),
        done_at: r.done_at,
        blocked_by_open: openBlockerCount(r),
        checklist: items.length ? `${items.filter((i) => i.done).length}/${items.length}` : null,
        update: releaseName(r.release),
        members: (r.card_members ?? []).length,
      })
    })
}

export function registerReadTools(tool) {
  tool(
    'whoami',
    'Who this MCP is signed in as on the Gamedev Board, and its workspaces with role.',
    {},
    async ({ profile }) => {
      const workspaces = (await myWorkspaces()).map((w) => ({ id: w.id, name: w.name, role: w.role }))
      return {
        user: { id: profile.id, username: profile.username, display_name: profile.display_name, site_admin: profile.is_admin },
        workspaces,
        ...(workspaces.length ? {} : { note: 'Not a member of any workspace yet: a workspace owner or admin adds it in Workspace > Members.' }),
      }
    },
  )

  tool('list_workspaces', 'Workspaces this account belongs to, with its role in each.', {}, async () =>
    (await myWorkspaces()).map((w) => ({ id: w.id, name: w.name, role: w.role })),
  )

  tool(
    'list_boards',
    'Boards of a workspace (or of all my workspaces), in board order.',
    {
      workspace: z.string().optional().describe('Workspace id or name. Omit for all.'),
      include_archived: z.boolean().optional().describe('Also list archived boards.'),
    },
    async ({ sb }, { workspace, include_archived }) => {
      const boards = await boardsOf(sb, await workspacesFor(workspace))
      return boards
        .filter((b) => include_archived || !b.archived_at)
        .map((b) => compact({ id: b.id, name: b.name, workspace: b.workspace_name, workspace_id: b.workspace_id, archived: !!b.archived_at }))
    },
  )

  tool(
    'get_board',
    'A board with its open lists in order and the open cards of each list (labels, members, due, done, open blockers, checklist progress). Also the board labels.',
    {
      board: z.string().describe('Board id or name.'),
      workspace: z.string().optional().describe('Workspace id or name, to tell boards with the same name apart.'),
    },
    async ({ sb }, { board: boardRef, workspace }) => {
      const board = await resolveBoard(sb, boardRef, workspace)
      const [lists, rows, labels, index] = await Promise.all([
        openLists(sb, board.id),
        sb.from('cards').select(CARD_SELECT).eq('board_id', board.id).is('archived_at', null),
        boardLabels(sb, board.id),
        workspaceIndex(sb, board.workspace_id),
      ])
      const labelById = new Map(labels.map((l) => [l.id, l]))
      const cards = unwrap(rows).sort(byPosition)
      return {
        board: compact({ id: board.id, name: board.name, workspace: board.workspace_name, workspace_id: board.workspace_id, archived: !!board.archived_at }),
        labels: labels.map((l) => ({ id: l.id, name: labelName(l), color: l.color })),
        lists: lists.map((l) =>
          compact({
            id: l.id,
            name: l.name,
            done_list: l.is_done,
            cards: cards.filter((c) => c.list_id === l.id).map((c) => summarizeCard(c, l, index, labelById)),
          }),
        ),
      }
    },
  )

  tool(
    'get_card',
    'Full detail of one card: description (Markdown), list, labels, members, area, function, due, done, checklists with item ids, latest comments, blockers both ways, attachment names.',
    {
      card: z.string().describe('Card id, or title (searched in my workspaces).'),
      board: z.string().optional().describe('Board id or name, to narrow a title search.'),
      comments: z.number().int().min(0).max(100).optional().describe('How many latest comments to include (default 10).'),
    },
    async ({ sb }, { card: cardRef, board: boardRef, comments: commentLimit = 10 }) => {
      const found = await resolveCard(sb, cardRef, { board: boardRef })
      const row = unwrap(await sb.from('cards').select(DETAIL_SELECT).eq('id', found.id).maybeSingle())
      if (!row) throw new UserError('Card not found (or not visible to this account).')
      const board = await resolveBoard(sb, row.board_id)
      const [list, labels, index, links] = await Promise.all([
        sb.from('lists').select('*').eq('id', row.list_id).maybeSingle(),
        boardLabels(sb, row.board_id),
        workspaceIndex(sb, board.workspace_id),
        sb
          .from('card_blockers')
          .select(
            `card_id, blocker_id, blocker:cards!card_blockers_blocker_id_fkey(${BLOCKER_FIELDS}), ` +
              `card:cards!card_blockers_card_id_fkey(${BLOCKER_FIELDS})`,
          )
          .or(`card_id.eq.${row.id},blocker_id.eq.${row.id}`)
          .order('created_at'),
      ])
      const listRow = unwrap(list)
      const labelById = new Map(labels.map((l) => [l.id, l]))
      const linked = (c) =>
        compact({
          id: c.id,
          title: c.title,
          board: c.board?.name,
          done: isDone(c, c.list),
          archived: !!(c.archived_at || c.list?.archived_at || c.board?.archived_at),
        })
      const blockedBy = []
      const blocks = []
      for (const l of unwrap(links)) {
        if (l.card_id === row.id && l.blocker) blockedBy.push(linked(l.blocker))
        else if (l.blocker_id === row.id && l.card) blocks.push(linked(l.card))
      }
      const fn = row.function_id ? index.team.functionById.get(row.function_id) : null
      const comments = [...(row.comments ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))
      return compact({
        id: row.id,
        title: row.title,
        board: { id: board.id, name: board.name },
        workspace: board.workspace_name,
        list: listRow ? compact({ id: listRow.id, name: listRow.name, done_list: listRow.is_done }) : row.list_id,
        archived: !!row.archived_at,
        done: isDone(row, listRow),
        done_at: row.done_at,
        start: row.start_at,
        due: row.due_at,
        due_done: row.due_at ? row.due_done : null,
        labels: (row.card_labels ?? []).map((l) => {
          const label = labelById.get(l.label_id)
          return label ? { id: label.id, name: labelName(label) } : { id: l.label_id }
        }),
        members: (row.card_members ?? []).map((m) => {
          const p = index.people.get(m.user_id)
          return p ? { id: p.id, username: p.username, name: p.display_name } : { id: m.user_id }
        }),
        area: row.area_id ? (index.team.areaById.get(row.area_id)?.name ?? row.area_id) : null,
        for_function: fn ? fn.name : null,
        update: row.release_id ? (releaseName(index.releases.get(row.release_id)) ?? row.release_id) : null,
        description: docToMarkdown(row.description) || null,
        checklists: [...(row.checklists ?? [])].sort(byPosition).map((c) => ({
          id: c.id,
          title: c.title,
          items: [...(c.checklist_items ?? [])].sort(byPosition).map((i) => ({ id: i.id, text: i.text, done: i.done })),
        })),
        blocked_by: blockedBy,
        blocks,
        comments_total: comments.length,
        comments: comments.slice(0, commentLimit).map((c) =>
          compact({ id: c.id, author: c.user_id ? personName(index, c.user_id) : null, at: c.created_at, edited: !!c.edited_at, body: c.body }),
        ),
        attachments: (row.attachments ?? []).map((a) => ({ name: a.file_name, bytes: a.size_bytes, at: a.created_at })),
        created_by: row.created_by ? personName(index, row.created_by) : null,
        created_at: row.created_at,
        updated_at: row.updated_at,
      })
    },
  )

  tool(
    'search_cards',
    'Search open cards by title (case ignored) in my workspaces, newest first. Archived cards, lists and boards are left out unless archived=true (then only archived cards).',
    {
      query: z.string().describe('Text contained in the card title. Empty = latest updated cards.'),
      workspace: z.string().optional().describe('Workspace id or name.'),
      board: z.string().optional().describe('Board id or name.'),
      archived: z.boolean().optional().describe('Search archived cards instead.'),
      limit: z.number().int().min(1).max(50).optional().describe('Max results per workspace (default 20).'),
    },
    async ({ sb }, { query, workspace, board: boardRef, archived = false, limit = 20 }) => {
      let targets
      let boardId
      if (boardRef) {
        const board = await resolveBoard(sb, boardRef, workspace)
        boardId = board.id
        targets = [{ id: board.workspace_id, name: board.workspace_name }]
      } else {
        targets = await workspacesFor(workspace)
      }
      const out = []
      for (const w of targets) {
        const rows = await searchWorkspaceCards(sb, w.id, query, { boardId, limit, archived })
        out.push(
          ...rows.map((c) =>
            compact({ id: c.id, title: c.title, workspace: w.name, board: c.board?.name, board_id: c.board_id, list: c.list?.name, done: isDone(c, c.list), archived: !!c.archived_at }),
          ),
        )
      }
      return out
    },
  )

  tool(
    'my_tasks',
    'Cards a person is a member of (default: this account), in open lists of open boards of every workspace: open ones plus those done in the last 7 days, sorted by due date. Same as the site "Minhas tarefas". With include_function_tasks, also the untaken open cards meant for my team functions ("Para a sua funcao").',
    {
      person: z.string().optional().describe('Username, display name or id of a workspace member. Omit for me.'),
      include_function_tasks: z.boolean().optional().describe('Only for me: add cards for my functions that nobody took yet.'),
    },
    async ({ sb, profile }, { person, include_function_tasks }) => {
      let who = { id: profile.id, username: profile.username }
      if (person && person.trim().replace(/^@/, '').toLowerCase() !== 'me') {
        const all = new Map()
        for (const w of await myWorkspaces()) for (const p of await membersOf(sb, w.id)) all.set(p.id, p)
        who = pickOne('workspace member', person.trim().replace(/^@/, ''), [...all.values()], (p) => [p.username, p.display_name], (p) => ({ id: p.id, username: p.username, name: p.display_name }))
      }
      const doneSince = new Date(Date.now() - 7 * 86400_000).toISOString()
      const rows = unwrap(
        await sb
          .from('cards')
          .select(TASK_SELECT + ', mine:card_members!inner(user_id)')
          .eq('mine.user_id', who.id)
          .is('archived_at', null)
          .is('board.archived_at', null)
          .is('list.archived_at', null)
          .or(`done_at.is.null,done_at.gte."${doneSince}"`)
          .order('due_at', { ascending: true, nullsFirst: false })
          .order('id'),
      )
      const result = { person: who.username, tasks: summarizeTasks(rows) }
      if (include_function_tasks && who.id === profile.id) {
        const fnIds = unwrap(await sb.from('profile_functions').select('function_id').eq('user_id', profile.id)).map((l) => l.function_id)
        result.function_tasks = []
        if (fnIds.length) {
          const fnRows = unwrap(
            await sb
              .from('cards')
              .select(TASK_SELECT)
              .in('function_id', fnIds)
              .is('archived_at', null)
              .is('done_at', null)
              .is('board.archived_at', null)
              .is('list.archived_at', null)
              .order('due_at', { ascending: true, nullsFirst: false })
              .order('id'),
          )
          // Nobody on it yet (same filter as useFunctionTasks).
          result.function_tasks = summarizeTasks(fnRows.filter((r) => !(r.card_members ?? []).length && !r.done_at))
        }
      }
      return result
    },
  )

  tool(
    'list_notifications',
    'My inbox (newest first): mentions, comments, cards given to me, cards for my function, due dates. Also the unread count.',
    {
      unread_only: z.boolean().optional().describe('Only unread ones.'),
      limit: z.number().int().min(1).max(50).optional().describe('Max rows (default 30).'),
    },
    async ({ sb, userId }, { unread_only = false, limit = 30 }) => {
      let q = sb.from('notifications').select(NOTIFICATION_SELECT).eq('user_id', userId)
      if (unread_only) q = q.is('read_at', null)
      const rows = unwrap(await q.order('created_at', { ascending: false }).limit(limit))
      const { count, error } = await sb
        .from('notifications')
        .select('id, card:cards!inner(id)', { count: 'exact', head: true })
        .eq('user_id', userId)
        .is('read_at', null)
      if (error) throw error
      return {
        unread: count ?? 0,
        notifications: rows
          // Rows whose card I cannot see are left out (same as the site).
          .filter((n) => n.card)
          .map((n) =>
            compact({
              id: n.id,
              type: n.type,
              read: !!n.read_at,
              at: n.created_at,
              actor: n.actor?.display_name,
              card: { id: n.card.id, title: n.card.title, board: n.card.board?.name },
              comment: n.comment?.body,
              function: n.fn?.name,
              due: n.due_at,
            }),
          ),
      }
    },
  )

  tool(
    'list_templates',
    'Card templates of a workspace (name, card title, checklists).',
    { workspace: z.string().optional().describe('Workspace id or name. Omit if the account has only one.') },
    async ({ sb }, { workspace }) => {
      const ws = await resolveWorkspace(workspace)
      const team = await teams(sb)
      return (await templatesOf(sb, ws.id)).map((t) =>
        compact({
          id: t.id,
          name: t.name,
          title: t.title,
          area: t.area_id ? team.areaById.get(t.area_id)?.name : null,
          for_function: t.function_id ? team.functionById.get(t.function_id)?.name : null,
          checklists: (t.checklists ?? []).map((c) => ({ title: c.title, items: c.items.length })),
          has_description: !!t.description,
        }),
      )
    },
  )

  tool(
    'list_members',
    'Members of a workspace with role and team functions.',
    { workspace: z.string().optional().describe('Workspace id or name. Omit if the account has only one.') },
    async ({ sb }, { workspace }) => {
      const ws = await resolveWorkspace(workspace)
      const [people, team, links] = await Promise.all([
        membersOf(sb, ws.id),
        teams(sb),
        sb.from('profile_functions').select('user_id, function_id'),
      ])
      const order = { owner: 0, admin: 1, member: 2, viewer: 3 }
      const fnsOf = new Map()
      for (const l of unwrap(links)) {
        const f = team.functionById.get(l.function_id)
        if (f) fnsOf.set(l.user_id, [...(fnsOf.get(l.user_id) ?? []), f.name])
      }
      return people
        .sort((a, b) => (order[a.role] ?? 9) - (order[b.role] ?? 9) || a.display_name.localeCompare(b.display_name, 'pt-BR'))
        .map((p) => compact({ id: p.id, username: p.username, name: p.display_name, role: p.role, functions: fnsOf.get(p.id) }))
    },
  )

  tool('list_areas_and_functions', 'Site-wide areas ("Ramos") and team functions ("Funcoes") usable on cards.', {}, async ({ sb }) => {
    const { areas, functions } = await teams(sb)
    return areas.map((a) => ({
      id: a.id,
      name: a.name,
      functions: functions.filter((f) => f.area_id === a.id).map((f) => ({ id: f.id, name: f.name })),
    }))
  })
}
