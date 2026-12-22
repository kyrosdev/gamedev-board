import type { JSONContent } from '@tiptap/react'

export type Role = 'owner' | 'admin' | 'member' | 'viewer'

export interface Profile {
  id: string
  username: string
  display_name: string
  /** Palette key or #rrggbb. */
  avatar_color: string
  /** Photo in the "avatars" bucket, or null for initials on color. */
  avatar_path: string | null
  is_admin: boolean
  discord_id: string | null
  disabled: boolean
}

/** The public part of a profile, as shown next to members. */
export type PersonRef = Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_color' | 'avatar_path'>

export interface Workspace {
  id: string
  name: string
  /** Icon background: palette key or #rrggbb. */
  icon_color: string
  icon_path: string | null
  banner_path: string | null
  created_by: string | null
  created_at: string
}

export interface WorkspaceMember {
  workspace_id: string
  user_id: string
  role: Role
  joined_at: string
  profiles: PersonRef | null
}

export interface Board {
  id: string
  workspace_id: string
  name: string
  /** Palette key, preset id (see lib/backgrounds.ts) or #rrggbb. */
  background: string
  /** Uploaded image in the "backgrounds" bucket; wins over `background`. */
  background_path: string | null
  background_thumb_path: string | null
  position: string
  archived_at: string | null
  created_at: string
}

export interface List {
  id: string
  board_id: string
  name: string
  position: string
  archived_at: string | null
  /** Done list: cards in it count as done (see lib/done.ts). */
  is_done: boolean
}

export interface Label {
  id: string
  board_id: string
  name: string
  /** Palette key or #rrggbb. */
  color: string
}

export interface CardRow {
  id: string
  board_id: string
  list_id: string
  title: string
  description: JSONContent | null
  position: string
  start_at: string | null
  due_at: string | null
  due_done: boolean
  /**
   * When the card became done (due done or moved into a done list), null while
   * not done. Kept by the database, never sent by the client.
   */
  done_at: string | null
  /** Palette key or #rrggbb. */
  cover_color: string | null
  cover_attachment_id: string | null
  cover_size: 'normal' | 'full'
  /** Game update (release) of the card, same workspace, or null (backlog). */
  release_id: string | null
  /** Area ("ramo") of the card, or null. Site-wide, see Area. */
  area_id: string | null
  /** Team function the card is meant for ("Para": Scripter...), or null. Site-wide, see TeamFunction. */
  function_id: string | null
  archived_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

/** Site-wide work area ("Ramo"): Programação, Interface... */
export interface Area {
  id: string
  name: string
  /** Palette key or #rrggbb. */
  color: string
  position: string
  created_at: string
}

/** Site-wide team function ("Função"): Scripter, UI Designer... Shown in its area's color. */
export interface TeamFunction {
  id: string
  area_id: string
  name: string
  position: string
  created_at: string
}

/** One person has one function (a person can have several). */
export interface ProfileFunction {
  user_id: string
  function_id: string
}

/** A card as shown on the board, with counts for its badges. */
export interface BoardCard extends CardRow {
  label_ids: string[]
  member_ids: string[]
  checklist_done: number
  checklist_total: number
  comment_count: number
  attachment_count: number
  cover_path: string | null
  /** Open cards this card waits for ("Bloqueado por"): not archived and not done. */
  blocked_count: number
}

/** A card on the other side of a "Bloqueado por" link, as the card modal lists it. */
export interface BlockerCard {
  id: string
  title: string
  board_id: string
  board_name: string
  done: boolean
  archived: boolean
}

/** Both sides of a card's links: cards it waits for and cards waiting for it. */
export interface CardBlockers {
  blockedBy: BlockerCard[]
  blocks: BlockerCard[]
}

export interface ChecklistItem {
  id: string
  checklist_id: string
  text: string
  done: boolean
  position: string
}

export interface Checklist {
  id: string
  card_id: string
  title: string
  position: string
  items: ChecklistItem[]
}

export interface Comment {
  id: string
  card_id: string
  user_id: string | null
  body: string
  created_at: string
  edited_at: string | null
}

export interface Attachment {
  id: string
  card_id: string
  storage_path: string
  file_name: string
  mime_type: string
  size_bytes: number
  uploaded_by: string | null
  created_at: string
}

/** Full card for the detail modal. */
export interface CardDetail extends CardRow {
  label_ids: string[]
  member_ids: string[]
  checklists: Checklist[]
  comments: Comment[]
  attachments: Attachment[]
}

export interface Activity {
  id: string
  board_id: string
  card_id: string | null
  user_id: string | null
  type: string
  data: Record<string, unknown>
  created_at: string
}

export type ReleaseStatus = 'planning' | 'in_progress' | 'testing' | 'released' | 'archived'

/** A game update (release) of a workspace, e.g. "Natal" v1.4. */
export interface Release {
  id: string
  workspace_id: string
  name: string
  version: string | null
  /** Palette key or #rrggbb. */
  color: string
  status: ReleaseStatus
  /** Calendar date "YYYY-MM-DD" (no time zone), or null. */
  target_date: string | null
  position: string
  /** Set by the database when status becomes 'released'. */
  released_at: string | null
  created_by: string | null
  created_at: string
}

/** A card on the update page: board card plus where it lives. */
export interface ReleaseCard extends BoardCard {
  board: Pick<Board, 'id' | 'name' | 'position'>
  list: Pick<List, 'id' | 'name' | 'position' | 'is_done'>
}

export type NotificationType = 'mention' | 'comment' | 'assigned' | 'function_task' | 'due_soon' | 'overdue'

/** One row of my inbox (docs/notificacoes-spec.md), with what the bell panel shows. */
export interface AppNotification {
  id: string
  type: NotificationType
  card_id: string
  read_at: string | null
  created_at: string
  /** The deadline that caused a due_soon or overdue notification. */
  due_at: string | null
  /** Null for the deadline job and for deleted profiles. */
  actor: Pick<PersonRef, 'id' | 'display_name' | 'avatar_color' | 'avatar_path'> | null
  card: Pick<CardRow, 'id' | 'title' | 'board_id'> & { board: Pick<Board, 'name'> | null }
  comment: Pick<Comment, 'body'> | null
  fn: Pick<TeamFunction, 'name'> | null
}

/** A card in My tasks (any workspace). `release` is null for backlog cards. */
export interface MyTask extends BoardCard {
  board: Pick<Board, 'id' | 'name' | 'workspace_id'> & { workspace: Pick<Workspace, 'id' | 'name'> | null }
  list: Pick<List, 'id' | 'name' | 'is_done'>
  release: Pick<Release, 'id' | 'name' | 'version' | 'color' | 'status'> | null
}
