import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { unwrap } from './client.mjs'
import { markdownToDoc } from './doc.mjs'
import { FORBIDDEN, UserError, errorText } from './errors.mjs'
import { byPosition, keyBetween, keysAfter } from './position.mjs'
import { isDone } from './read.mjs'
import {
  isUuid,
  labelName,
  openLists,
  pickOne,
  resolveArea,
  resolveBoard,
  resolveCard,
  resolveFunction,
  resolveLabel,
  resolveList,
  resolveListAndBoard,
  resolvePerson,
  resolveTemplate,
} from './resolve.mjs'

// Every write mirrors what the site's mutation sends (src/api/*.ts,
// src/card/completeCard.tsx). Activity rows, done_at and notifications come
// from database triggers, so nothing here writes them.

const cardArg = z.string().describe('Card id, or its exact title (searched in my workspaces; a partial or ambiguous title returns the candidates).')
const positionArg = z.enum(['top', 'bottom']).optional().describe('Where in the list (default bottom).')
const dateArg = (what, dayTime) =>
  z
    .string()
    .nullable()
    .optional()
    .describe(`${what}: ISO date-time, or YYYY-MM-DD (local ${dayTime}, like the site picker). null clears it.`)

/** Cards update with RLS check: a refused update returns 0 rows and no error. */
async function updateCard(sb, cardId, patch) {
  const rows = unwrap(await sb.from('cards').update(patch).eq('id', cardId).select('id'))
  if (!rows.length) throw new UserError(FORBIDDEN)
}

/** Key for the top or the bottom of a list's open cards. */
async function edgePosition(sb, listId, where = 'bottom') {
  const rows = unwrap(
    await sb
      .from('cards')
      .select('position')
      .eq('list_id', listId)
      .is('archived_at', null)
      .order('position', { ascending: where === 'top' })
      .limit(1),
  )
  const edge = rows[0]?.position ?? null
  return where === 'top' ? keyBetween(null, edge) : keyBetween(edge, null)
}

/**
 * A due/start value as the site stores it (ISO), null to clear. A bare day
 * gets `hour` local time, like the site's DatesPicker: the due date defaults
 * to 12:00, the start date is the start of the day (00:00).
 */
function parseDate(value, what, hour) {
  if (value === null) return null
  const v = String(value).trim()
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
  const d = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]), hour, 0) : new Date(v)
  // Date rolls 2026-02-30 over to March: refuse instead.
  const rolled = day && (d.getFullYear() !== Number(day[1]) || d.getMonth() !== Number(day[2]) - 1 || d.getDate() !== Number(day[3]))
  if (Number.isNaN(d.getTime()) || rolled) throw new UserError(`${what} "${value}" is not a valid date.`)
  return d.toISOString()
}

function cleanTitle(title) {
  const t = String(title ?? '').trim()
  if (!t) throw new UserError('The title cannot be empty.')
  if (t.length > 500) throw new UserError('The title is too long (500 characters max).')
  return t
}

function cleanText(text, max, what) {
  const t = String(text ?? '').trim()
  if (!t) throw new UserError(`${what} cannot be empty.`)
  if (t.length > max) throw new UserError(`${what} is too long (${max} characters max).`)
  return t
}

/** Short reference to a card in tool outputs. */
async function cardRef(sb, cardId) {
  const c = unwrap(await sb.from('cards').select('id, title, board_id, list_id, due_done, archived_at').eq('id', cardId).maybeSingle())
  if (!c) return { id: cardId }
  const [board, list] = await Promise.all([
    sb.from('boards').select('name').eq('id', c.board_id).maybeSingle(),
    sb.from('lists').select('name, is_done').eq('id', c.list_id).maybeSingle(),
  ])
  const l = unwrap(list)
  const out = { id: c.id, title: c.title, board: unwrap(board)?.name, list: l?.name, done: isDone(c, l) }
  if (c.archived_at) out.archived = true
  return out
}

async function cardLabelIds(sb, cardId) {
  return unwrap(await sb.from('card_labels').select('label_id').eq('card_id', cardId)).map((r) => r.label_id)
}

async function cardMemberIds(sb, cardId) {
  return unwrap(await sb.from('card_members').select('user_id').eq('card_id', cardId)).map((r) => r.user_id)
}

/** A checklist by id, or by title within the card. */
async function resolveChecklist(sb, ref, cardRefArg) {
  if (isUuid(ref)) {
    const cl = unwrap(await sb.from('checklists').select('id, title, card_id, position').eq('id', ref.trim()).maybeSingle())
    if (!cl) throw new UserError(`No checklist with id ${ref} (or it is not visible to this account).`)
    return cl
  }
  if (!cardRefArg) throw new UserError('Give the card too when the checklist is a title (or pass the checklist id).')
  const card = await resolveCard(sb, cardRefArg)
  const lists = unwrap(await sb.from('checklists').select('id, title, card_id, position').eq('card_id', card.id)).sort(byPosition)
  return pickOne('checklist', ref, lists, (c) => [c.title], (c) => ({ id: c.id, title: c.title }))
}

/** A checklist item by id, or by its text within the card's checklists. */
async function resolveItem(sb, ref, cardRefArg) {
  if (isUuid(ref)) {
    const item = unwrap(await sb.from('checklist_items').select('id, checklist_id, text, done, position').eq('id', ref.trim()).maybeSingle())
    if (!item) throw new UserError(`No checklist item with id ${ref} (or it is not visible to this account).`)
    return item
  }
  if (!cardRefArg) throw new UserError('Give the card too when the item is a text (or pass the item id).')
  const card = await resolveCard(sb, cardRefArg)
  const lists = unwrap(await sb.from('checklists').select('id, title, checklist_items(id, checklist_id, text, done, position)').eq('card_id', card.id))
  const items = lists.flatMap((c) => (c.checklist_items ?? []).map((i) => ({ ...i, checklist: c.title })))
  return pickOne('checklist item', ref, items, (i) => [i.text], (i) => ({ id: i.id, text: i.text, checklist: i.checklist, done: i.done }))
}

const cleanItems = (texts) => (texts ?? []).map((t) => cleanText(t, 500, 'A checklist item'))

/** Appends already cleaned item texts (see cleanItems) to a checklist. */
async function insertItems(sb, checklistId, clean) {
  if (!clean.length) return 0
  const last = unwrap(
    await sb.from('checklist_items').select('position').eq('checklist_id', checklistId).order('position', { ascending: false }).limit(1),
  )
  const keys = keysAfter(last[0]?.position ?? null, clean.length)
  unwrap(await sb.from('checklist_items').insert(clean.map((text, i) => ({ checklist_id: checklistId, text, position: keys[i] }))))
  return clean.length
}

/** Lists as candidates in an error message. */
const listNames = (lists) => lists.map((l) => `"${l.name}" (${l.id})`).join(', ')

export function registerWriteTools(tool) {
  tool(
    'create_card',
    'Create a card in a list (as the site\'s "Adicionar cartao"), optionally with description (plain text or Markdown), labels, members, due date, area and team function.',
    {
      list: z.string().describe('List id, or list name (then board is required).'),
      board: z.string().optional().describe('Board id or name (required when list is a name).'),
      title: z.string().describe('Card title (1 to 500 characters).'),
      description: z.string().optional().describe('Plain text or Markdown (paragraphs, ## headings, - lists, 1. lists, **bold**, *italic*, `code`, ``` blocks, [links](https://...)).'),
      position: positionArg,
      labels: z.array(z.string()).optional().describe('Existing label names or ids of the board.'),
      members: z.array(z.string()).optional().describe('Usernames, display names or ids of workspace members ("me" = this account).'),
      due: dateArg('Due date', '12:00'),
      area: z.string().optional().describe('Area name or id.'),
      function: z.string().optional().describe('Team function name or id the card is meant for ("Para"). Sets the area too when no area is given.'),
    },
    async ({ sb, profile }, args) => {
      const title = cleanTitle(args.title)
      const { board, list } = await resolveListAndBoard(sb, args.list, args.board)
      // Resolve everything first so a bad name fails before anything is written.
      const labels = []
      for (const l of args.labels ?? []) labels.push(await resolveLabel(sb, l, board.id))
      const members = []
      for (const m of args.members ?? []) members.push(await resolvePerson(sb, m, board.workspace_id, profile))
      const fn = args.function ? await resolveFunction(sb, args.function) : null
      const area = args.area ? await resolveArea(sb, args.area) : null
      const patch = {}
      if (args.description !== undefined) patch.description = markdownToDoc(args.description)
      if (args.due !== undefined && args.due !== null) patch.due_at = parseDate(args.due, 'Due date', 12)
      if (area) patch.area_id = area.id
      if (fn) {
        patch.function_id = fn.id
        if (!area) patch.area_id = fn.area_id
      }

      // Same insert as useCreateCard: the client picks the id and the position.
      const id = randomUUID()
      const position = await edgePosition(sb, list.id, args.position)
      unwrap(await sb.from('cards').insert({ id, board_id: board.id, list_id: list.id, title, position, release_id: null }))
      // Then the edits the card modal would make. The card exists from here on:
      // a failure must say so, or a retry would create a duplicate.
      // Members go in before function_id: the notify_function_task trigger only
      // sends "Para a sua funcao" when the card has no members yet.
      const unique = (rows) => [...new Map(rows.map((r) => [r.id, r])).values()]
      try {
        for (const l of unique(labels)) unwrap(await sb.from('card_labels').insert({ card_id: id, label_id: l.id }))
        for (const m of unique(members)) unwrap(await sb.from('card_members').insert({ card_id: id, user_id: m.id }))
        if (Object.keys(patch).length) await updateCard(sb, id, patch)
      } catch (err) {
        throw new UserError(
          `The card was created (id ${id}) but a later step failed: ${errorText(err)} Do not create it again: finish it with update_card, add_label or assign_member.`,
        )
      }
      return { ok: true, card: await cardRef(sb, id) }
    },
  )

  tool(
    'create_card_from_template',
    'Create a card from a workspace card template (with its description, area, function and checklists), like the site\'s template picker.',
    {
      template: z.string().describe('Template id or name (same workspace as the list).'),
      list: z.string().describe('List id, or list name (then board is required).'),
      board: z.string().optional().describe('Board id or name (required when list is a name).'),
      title: z.string().optional().describe("Card title; omit to use the template's."),
      position: positionArg,
    },
    async ({ sb }, args) => {
      const { board, list } = await resolveListAndBoard(sb, args.list, args.board)
      const tpl = await resolveTemplate(sb, args.template, board.workspace_id)
      const position = await edgePosition(sb, list.id, args.position)
      const id = unwrap(
        await sb.rpc('create_card_from_template', {
          p_template: tpl.id,
          p_list: list.id,
          p_position: position,
          p_title: args.title?.trim() || null,
          p_release: null,
        }),
      )
      return { ok: true, template: tpl.name, card: await cardRef(sb, id) }
    },
  )

  tool(
    'update_card',
    'Change a card title, description (plain text or Markdown; empty string clears it), due date or start date.',
    {
      card: cardArg,
      title: z.string().optional(),
      description: z.string().nullable().optional().describe('Plain text or Markdown; replaces the whole description. "" or null clears it. get_card shows images as ![name](attachment:...) lines: keep those lines unchanged to keep the images.'),
      due: dateArg('Due date', '12:00'),
      start: dateArg('Start date', '00:00'),
    },
    async ({ sb }, args) => {
      const card = await resolveCard(sb, args.card)
      const patch = {}
      if (args.title !== undefined) patch.title = cleanTitle(args.title)
      if (args.description !== undefined) patch.description = args.description === null ? null : markdownToDoc(args.description)
      if (args.start !== undefined) patch.start_at = parseDate(args.start, 'Start date', 0)
      if (args.due !== undefined) {
        patch.due_at = parseDate(args.due, 'Due date', 12)
        // Same as the date picker: no due date means no "due done".
        if (patch.due_at === null) patch.due_done = false
      }
      if (!Object.keys(patch).length) throw new UserError('Nothing to change: give title, description, due or start.')
      await updateCard(sb, card.id, patch)
      return { ok: true, changed: Object.keys(patch), card: await cardRef(sb, card.id) }
    },
  )

  tool(
    'move_card',
    "Move a card to another list (top or bottom), optionally on another board of the same workspace. Moving to another board drops the old board's labels (database rule).",
    {
      card: cardArg,
      list: z.string().describe('Target list id or name.'),
      board: z.string().optional().describe("Target board id or name (default: the card's board)."),
      position: positionArg,
    },
    async ({ sb }, args) => {
      const card = await resolveCard(sb, args.card)
      const from = await resolveBoard(sb, card.board_id)
      let board = from
      let list
      if (args.board) {
        board = await resolveBoard(sb, args.board, from.workspace_id)
        if (board.workspace_id !== from.workspace_id) throw new UserError('A card can only move to boards of the same workspace.')
        list = await resolveList(sb, args.list, board.id)
      } else if (isUuid(args.list)) {
        ;({ board, list } = await resolveListAndBoard(sb, args.list))
        if (board.workspace_id !== from.workspace_id) throw new UserError('A card can only move to boards of the same workspace.')
      } else {
        list = await resolveList(sb, args.list, from.id)
      }
      const labelsBefore = board.id !== from.id ? (await cardLabelIds(sb, card.id)).length : 0
      const position = await edgePosition(sb, list.id, args.position)
      await updateCard(sb, card.id, { board_id: board.id, list_id: list.id, position })
      const out = { ok: true, card: await cardRef(sb, card.id) }
      if (labelsBefore) out.note = `${labelsBefore} label(s) of the old board were removed (labels belong to a board).`
      return out
    },
  )

  tool(
    'complete_card',
    'Mark a card done the way the site\'s "Concluir" does: move it to the bottom of its board\'s done list. If the board has no done list yet, pass done_list to choose which list becomes the done list (the site asks the same question).',
    {
      card: cardArg,
      done_list: z.string().optional().describe('Only when the board has no done list: the list (id or name) that becomes the done list.'),
    },
    async ({ sb }, args) => {
      const card = await resolveCard(sb, args.card)
      if (card.archived_at) throw new UserError('The card is archived. Restore it first.')
      const board = await resolveBoard(sb, card.board_id)
      const lists = await openLists(sb, board.id)
      if (!lists.length) throw new UserError('The board has no open lists.')
      const current = lists.find((l) => l.id === card.list_id)
      if (current?.is_done) return { ok: true, already_done: true, card: await cardRef(sb, card.id) }

      let doneList = lists.find((l) => l.is_done)
      let marked = null
      const notes = []
      if (!doneList) {
        if (!args.done_list) {
          throw new UserError(
            `Board "${board.name}" has no done list yet. Call again with done_list set to the list that becomes the done list. Lists: ${listNames(lists)}`,
          )
        }
        marked = pickOne('list', args.done_list, lists, (l) => [l.name], (l) => ({ id: l.id, name: l.name }))
        // Same write as useToggleListDone.
        const rows = unwrap(await sb.from('lists').update({ is_done: true }).eq('id', marked.id).select('id'))
        if (!rows.length) throw new UserError(FORBIDDEN)
        doneList = marked
      } else if (args.done_list) {
        notes.push(`The board already has a done list ("${doneList.name}"); done_list was ignored.`)
      }

      if (doneList.id !== card.list_id) {
        try {
          const position = await edgePosition(sb, doneList.id, 'bottom')
          await updateCard(sb, card.id, { list_id: doneList.id, position })
        } catch (err) {
          // The card could not move: the list does not stay a done list on its own.
          if (marked) await sb.from('lists').update({ is_done: false }).eq('id', marked.id)
          throw err
        }
      }
      const out = { ok: true, done_list: doneList.name, card: await cardRef(sb, card.id) }
      if (marked) out.marked_as_done_list = marked.name
      if (notes.length) out.note = notes.join(' ')
      return out
    },
  )

  tool(
    'reopen_card',
    'Undo "done" on a card: unchecks its due date and, when it sits in a done list, moves it to the bottom of the given open list.',
    {
      card: cardArg,
      list: z.string().optional().describe('Required when the card is in a done list: the (not done) list id or name to move it back to.'),
    },
    async ({ sb }, args) => {
      const card = await resolveCard(sb, args.card)
      const lists = await openLists(sb, card.board_id)
      const current = lists.find((l) => l.id === card.list_id)
      const patch = {}
      if (card.due_done) patch.due_done = false
      if (current?.is_done) {
        const open = lists.filter((l) => !l.is_done)
        if (!args.list) {
          throw new UserError(`The card is in the done list "${current.name}". Say which list it goes back to: ${listNames(open)}`)
        }
        const target = pickOne('open list', args.list, open, (l) => [l.name], (l) => ({ id: l.id, name: l.name }))
        patch.list_id = target.id
        patch.position = await edgePosition(sb, target.id, 'bottom')
      }
      if (!Object.keys(patch).length) return { ok: true, already_open: true, card: await cardRef(sb, card.id) }
      await updateCard(sb, card.id, patch)
      return { ok: true, card: await cardRef(sb, card.id) }
    },
  )

  tool(
    'archive_card',
    'Archive a card (it leaves the board; restore_card brings it back). There is no delete.',
    { card: cardArg },
    async ({ sb }, args) => {
      const card = await resolveCard(sb, args.card)
      if (card.archived_at) return { ok: true, already_archived: true, card: await cardRef(sb, card.id) }
      await updateCard(sb, card.id, { archived_at: new Date().toISOString() })
      return { ok: true, card: await cardRef(sb, card.id) }
    },
  )

  tool(
    'restore_card',
    'Restore an archived card to its list.',
    { card: z.string().describe('Card id, or title of an archived card.') },
    async ({ sb }, args) => {
      const card = await resolveCard(sb, args.card, { archived: true })
      if (!card.archived_at) return { ok: true, not_archived: true, card: await cardRef(sb, card.id) }
      await updateCard(sb, card.id, { archived_at: null })
      return { ok: true, card: await cardRef(sb, card.id) }
    },
  )

  tool(
    'add_comment',
    'Comment on a card as this account. Plain text, up to 5000 characters; @username mentions notify that person (same as the site).',
    { card: cardArg, text: z.string() },
    async ({ sb }, args) => {
      const body = cleanText(args.text, 5000, 'The comment')
      const card = await resolveCard(sb, args.card)
      unwrap(await sb.from('comments').insert({ card_id: card.id, body }))
      return { ok: true, card: await cardRef(sb, card.id) }
    },
  )

  tool(
    'add_checklist',
    'Add a checklist at the end of a card, optionally with items.',
    { card: cardArg, title: z.string(), items: z.array(z.string()).optional().describe('Item texts, in order (1 to 500 characters each).') },
    async ({ sb }, args) => {
      const title = cleanText(args.title, 200, 'The checklist title')
      // Check the items before anything is written: a bad item must not leave
      // an empty checklist behind (a retry would duplicate it).
      const items = cleanItems(args.items)
      const card = await resolveCard(sb, args.card)
      const last = unwrap(await sb.from('checklists').select('position').eq('card_id', card.id).order('position', { ascending: false }).limit(1))
      const cl = unwrap(
        await sb.from('checklists').insert({ card_id: card.id, title, position: keyBetween(last[0]?.position ?? null, null) }).select('id').single(),
      )
      const added = await insertItems(sb, cl.id, items)
      return { ok: true, checklist: { id: cl.id, title }, items_added: added, card: await cardRef(sb, card.id) }
    },
  )

  tool(
    'add_checklist_items',
    'Add items at the end of a checklist.',
    {
      checklist: z.string().describe('Checklist id, or its title (then card is required).'),
      card: z.string().optional().describe('Card id or title (needed when checklist is a title).'),
      items: z.array(z.string()).min(1),
    },
    async ({ sb }, args) => {
      const items = cleanItems(args.items)
      const cl = await resolveChecklist(sb, args.checklist, args.card)
      const added = await insertItems(sb, cl.id, items)
      return { ok: true, checklist: { id: cl.id, title: cl.title }, items_added: added }
    },
  )

  tool(
    'set_checklist_item',
    'Check or uncheck a checklist item.',
    {
      item: z.string().describe('Item id, or its text (then card is required).'),
      card: z.string().optional().describe('Card id or title (needed when item is a text).'),
      done: z.boolean(),
    },
    async ({ sb }, args) => {
      const item = await resolveItem(sb, args.item, args.card)
      const rows = unwrap(await sb.from('checklist_items').update({ done: args.done }).eq('id', item.id).select('id'))
      if (!rows.length) throw new UserError(FORBIDDEN)
      return { ok: true, item: { id: item.id, text: item.text, done: args.done } }
    },
  )

  tool(
    'rename_checklist_item',
    'Change the text of a checklist item.',
    {
      item: z.string().describe('Item id, or its current text (then card is required).'),
      card: z.string().optional().describe('Card id or title (needed when item is a text).'),
      text: z.string(),
    },
    async ({ sb }, args) => {
      const text = cleanText(args.text, 500, 'The item text')
      const item = await resolveItem(sb, args.item, args.card)
      const rows = unwrap(await sb.from('checklist_items').update({ text }).eq('id', item.id).select('id'))
      if (!rows.length) throw new UserError(FORBIDDEN)
      return { ok: true, item: { id: item.id, text } }
    },
  )

  tool(
    'delete_checklist_item',
    'Delete one checklist item.',
    {
      item: z.string().describe('Item id, or its text (then card is required).'),
      card: z.string().optional().describe('Card id or title (needed when item is a text).'),
    },
    async ({ sb }, args) => {
      const item = await resolveItem(sb, args.item, args.card)
      const rows = unwrap(await sb.from('checklist_items').delete().eq('id', item.id).select('id'))
      if (!rows.length) throw new UserError(FORBIDDEN)
      return { ok: true, deleted: { id: item.id, text: item.text } }
    },
  )

  tool(
    'add_label',
    "Put an existing label of the card's board on the card.",
    { card: cardArg, label: z.string().describe('Label name or id (a label without a name answers to its color).') },
    async ({ sb }, args) => {
      const card = await resolveCard(sb, args.card)
      const label = await resolveLabel(sb, args.label, card.board_id)
      if ((await cardLabelIds(sb, card.id)).includes(label.id)) return { ok: true, already: true, label: labelName(label) }
      unwrap(await sb.from('card_labels').insert({ card_id: card.id, label_id: label.id }))
      return { ok: true, label: labelName(label), card: await cardRef(sb, card.id) }
    },
  )

  tool(
    'remove_label',
    'Take a label off a card.',
    { card: cardArg, label: z.string().describe('Label name or id.') },
    async ({ sb }, args) => {
      const card = await resolveCard(sb, args.card)
      const label = await resolveLabel(sb, args.label, card.board_id)
      if (!(await cardLabelIds(sb, card.id)).includes(label.id)) return { ok: true, not_on_card: true, label: labelName(label) }
      const rows = unwrap(await sb.from('card_labels').delete().eq('card_id', card.id).eq('label_id', label.id).select('card_id'))
      if (!rows.length) throw new UserError(FORBIDDEN)
      return { ok: true, label: labelName(label), card: await cardRef(sb, card.id) }
    },
  )

  tool(
    'assign_member',
    'Add a workspace member to a card (they get an "assigned" notification, like on the site).',
    { card: cardArg, person: z.string().describe('Username, display name or id ("me" = this account).') },
    async ({ sb, profile }, args) => {
      const card = await resolveCard(sb, args.card)
      const board = await resolveBoard(sb, card.board_id)
      const person = await resolvePerson(sb, args.person, board.workspace_id, profile)
      if ((await cardMemberIds(sb, card.id)).includes(person.id)) return { ok: true, already: true, person: person.username }
      unwrap(await sb.from('card_members').insert({ card_id: card.id, user_id: person.id }))
      return { ok: true, person: person.username, card: await cardRef(sb, card.id) }
    },
  )

  tool(
    'unassign_member',
    'Remove a member from a card.',
    { card: cardArg, person: z.string().describe('Username, display name or id ("me" = this account).') },
    async ({ sb, profile }, args) => {
      const card = await resolveCard(sb, args.card)
      const board = await resolveBoard(sb, card.board_id)
      const person = await resolvePerson(sb, args.person, board.workspace_id, profile)
      if (!(await cardMemberIds(sb, card.id)).includes(person.id)) return { ok: true, not_on_card: true, person: person.username }
      const rows = unwrap(await sb.from('card_members').delete().eq('card_id', card.id).eq('user_id', person.id).select('card_id'))
      if (!rows.length) throw new UserError(FORBIDDEN)
      return { ok: true, person: person.username, card: await cardRef(sb, card.id) }
    },
  )

  tool(
    'set_card_area',
    'Set or clear the area ("Ramo") of a card.',
    { card: cardArg, area: z.string().nullable().describe('Area name or id; null clears it.') },
    async ({ sb }, args) => {
      const card = await resolveCard(sb, args.card)
      const area = args.area === null ? null : await resolveArea(sb, args.area)
      if ((area?.id ?? null) === card.area_id) return { ok: true, unchanged: true, area: area?.name ?? null }
      await updateCard(sb, card.id, { area_id: area?.id ?? null })
      return { ok: true, area: area?.name ?? null, card: await cardRef(sb, card.id) }
    },
  )

  tool(
    'set_card_function',
    'Set or clear the team function a card is meant for ("Para"). Like the site, a card without an area also gets the function\'s area.',
    { card: cardArg, function: z.string().nullable().describe('Team function name or id; null clears it.') },
    async ({ sb }, args) => {
      const card = await resolveCard(sb, args.card)
      const fn = args.function === null ? null : await resolveFunction(sb, args.function)
      if ((fn?.id ?? null) === card.function_id) return { ok: true, unchanged: true, function: fn?.name ?? null }
      const patch = { function_id: fn?.id ?? null }
      if (fn && !card.area_id) patch.area_id = fn.area_id
      await updateCard(sb, card.id, patch)
      return { ok: true, function: fn?.name ?? null, area_set: patch.area_id ? fn.area?.name : undefined, card: await cardRef(sb, card.id) }
    },
  )

  tool(
    'add_blocker',
    '"Bloqueado por": card waits for blocker (another card of the same workspace).',
    { card: cardArg, blocker: z.string().describe('The card it waits for (id or title).') },
    async ({ sb }, args) => {
      const card = await resolveCard(sb, args.card)
      const blocker = await resolveCard(sb, args.blocker)
      if (card.id === blocker.id) throw new UserError('A card cannot wait for itself.')
      unwrap(await sb.from('card_blockers').insert({ card_id: card.id, blocker_id: blocker.id }))
      return { ok: true, card: await cardRef(sb, card.id), waits_for: await cardRef(sb, blocker.id) }
    },
  )

  tool(
    'remove_blocker',
    'Remove a "Bloqueado por" link: card no longer waits for blocker.',
    { card: cardArg, blocker: z.string().describe('The card it waited for (id or title).') },
    async ({ sb }, args) => {
      const card = await resolveCard(sb, args.card)
      const blocker = await resolveCard(sb, args.blocker)
      const rows = unwrap(await sb.from('card_blockers').delete().eq('card_id', card.id).eq('blocker_id', blocker.id).select('card_id'))
      if (!rows.length) {
        const exists = unwrap(await sb.from('card_blockers').select('card_id').eq('card_id', card.id).eq('blocker_id', blocker.id))
        if (!exists.length) return { ok: true, no_such_link: true }
        throw new UserError(FORBIDDEN)
      }
      return { ok: true, card: await cardRef(sb, card.id), no_longer_waits_for: await cardRef(sb, blocker.id) }
    },
  )

  tool(
    'mark_notifications_read',
    'Mark my notifications as read: the given ids, or all unread ones.',
    {
      ids: z.array(z.string()).optional().describe('Notification ids.'),
      all: z.boolean().optional().describe('Mark every unread notification as read.'),
    },
    async ({ sb, userId }, args) => {
      const at = new Date().toISOString()
      if (args.all) {
        // The hosted database rejects an UPDATE without WHERE: read_at is null is the filter.
        const rows = unwrap(await sb.from('notifications').update({ read_at: at }).eq('user_id', userId).is('read_at', null).select('id'))
        return { ok: true, marked: rows.length }
      }
      if (!args.ids?.length) throw new UserError('Give ids, or all=true.')
      let marked = 0
      for (const id of args.ids) {
        if (!isUuid(id)) throw new UserError(`"${id}" is not a notification id.`)
        // Already read matches nothing; that is fine, not an error.
        const rows = unwrap(await sb.from('notifications').update({ read_at: at }).eq('id', id.trim()).is('read_at', null).select('id'))
        marked += rows.length
      }
      return { ok: true, marked }
    },
  )

  tool(
    'set_my_avatar',
    "Set this account's own profile photo from a local image file (PNG, JPG, WebP or GIF, at most 2 MB; square works best, the site shows it round at up to 256 px). Only this account's photo, never someone else's.",
    { file: z.string().describe('Absolute path of the image file on this computer.') },
    async ({ sb, userId }, { file }) => {
      const types = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' }
      const ext = path.extname(file).toLowerCase()
      const type = types[ext]
      if (!type) throw new UserError('Use a PNG, JPG, WebP or GIF image.')
      let data
      try {
        data = await readFile(file)
      } catch {
        throw new UserError(`Could not read "${file}".`)
      }
      if (data.length > 2 * 1024 * 1024) throw new UserError('The image is over 2 MB.')
      // The bytes must match the extension (the bucket only takes these image types).
      const magic = data.subarray(0, 12)
      const ok =
        (type === 'image/png' && magic.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) ||
        (type === 'image/jpeg' && magic[0] === 0xff && magic[1] === 0xd8) ||
        (type === 'image/webp' && magic.toString('latin1', 0, 4) === 'RIFF' && magic.toString('latin1', 8, 12) === 'WEBP') ||
        (type === 'image/gif' && magic.toString('latin1', 0, 4) === 'GIF8')
      if (!ok) throw new UserError('The file is not a valid image of that type.')
      const before = unwrap(await sb.from('profiles').select('avatar_path').eq('id', userId).single())
      // Same layout as the site's profile page: avatars/<user_id>/<uuid>.<ext>.
      const stored = `${userId}/${randomUUID()}.${ext === '.jpeg' ? 'jpg' : ext.slice(1)}`
      const bucket = sb.storage.from('avatars')
      unwrap(await bucket.upload(stored, data, { contentType: type, cacheControl: '31536000' }))
      const res = await sb.from('profiles').update({ avatar_path: stored }).eq('id', userId).select('id')
      if (res.error || !res.data?.length) {
        await bucket.remove([stored])
        throw res.error ?? new UserError(FORBIDDEN)
      }
      // Best effort, like the site: an old file left behind only costs space.
      if (before?.avatar_path) await bucket.remove([before.avatar_path]).catch(() => undefined)
      return { ok: true, avatar_path: stored }
    },
  )
}
