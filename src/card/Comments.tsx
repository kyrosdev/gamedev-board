import { useMemo, useState } from 'react'
import { MessageSquare } from 'lucide-react'
import { useActivity } from '../api/board'
import { useCommentMutations } from '../api/card'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { Confirm } from '../components/ui/Confirm'
import { textareaClass } from '../components/ui/fields'
import { useAuth } from '../hooks/auth-context'
import { useT } from '../i18n'
import { formatDateTime, formatRelative } from '../lib/dates'
import type { Activity, CardDetail, Comment, PersonRef } from '../lib/types'
import { activityText } from '../board/activityText'
import { MentionText, MentionTextarea } from '../components/notifications/Mentions'

type Entry = { kind: 'comment'; at: string; c: Comment } | { kind: 'activity'; at: string; a: Activity }

export function Comments({ card, people }: { card: CardDetail; people: Map<string, PersonRef> }) {
  const t = useT()
  const { profile, userId } = useAuth()
  const [showDetails, setShowDetails] = useState(false)
  const [draft, setDraft] = useState('')
  const [focused, setFocused] = useState(false)
  const { addComment, editComment, deleteComment } = useCommentMutations(card.board_id, card.id)
  const activity = useActivity(card.board_id, card.id, showDetails)
  // @mentions: the workspace members (same map as the avatars), without me.
  const mentionable = useMemo(() => [...people.values()].filter((p) => p.id !== userId), [people, userId])
  const usernames = useMemo(() => new Set([...people.values()].map((p) => p.username)), [people])

  const entries: Entry[] = [
    ...card.comments.map((c) => ({ kind: 'comment' as const, at: c.created_at, c })),
    ...(showDetails ? (activity.data ?? []) : [])
      .filter((a) => a.type !== 'comment_added')
      .map((a) => ({ kind: 'activity' as const, at: a.created_at, a })),
  ].sort((x, y) => y.at.localeCompare(x.at))

  const submit = () => {
    const body = draft.trim()
    if (!body || addComment.isPending) return
    addComment.mutate(body, { onSuccess: () => setDraft('') })
  }

  return (
    <section>
      <div className="mb-3 flex items-center gap-2">
        <MessageSquare size={18} className="text-muted" />
        <h3 className="flex-1 text-[15px] font-semibold">{t.comments.title}</h3>
        <Button size="sm" onClick={() => setShowDetails((v) => !v)} aria-pressed={showDetails}>
          {showDetails ? t.comments.hideDetails : t.comments.showDetails}
        </Button>
      </div>
      <div className="flex gap-2.5">
        <Avatar name={profile?.display_name} color={profile?.avatar_color} path={profile?.avatar_path} size={30} />
        <div className="flex-1">
          <MentionTextarea
            rows={focused || draft ? 3 : 1}
            className={textareaClass}
            placeholder={t.comments.placeholder}
            value={draft}
            maxLength={5000}
            people={mentionable}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onValueChange={setDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit()
            }}
          />
          {focused || draft ? (
            <Button size="sm" variant="primary" className="mt-2" disabled={!draft.trim() || addComment.isPending} onMouseDown={(e) => e.preventDefault()} onClick={submit}>
              {t.common.save}
            </Button>
          ) : null}
        </div>
      </div>
      <ul className="mt-4 space-y-4">
        {entries.map((e) =>
          e.kind === 'comment' ? (
            <CommentRow
              key={e.c.id}
              c={e.c}
              author={e.c.user_id ? people.get(e.c.user_id) : undefined}
              mine={e.c.user_id === userId}
              mentionable={mentionable}
              usernames={usernames}
              onEdit={(body) => editComment.mutate({ id: e.c.id, body })}
              onDelete={() => deleteComment.mutate(e.c.id)}
            />
          ) : (
            <li key={e.a.id} className="flex gap-2.5 text-sm">
              <Avatar name={people.get(e.a.user_id ?? '')?.display_name} color={people.get(e.a.user_id ?? '')?.avatar_color} path={people.get(e.a.user_id ?? '')?.avatar_path} size={30} />
              <p className="pt-1">
                <span className="font-semibold">{people.get(e.a.user_id ?? '')?.display_name ?? t.activity.someone}</span>{' '}
                <span className="text-muted">{activityText(e.a, true)}</span>
                <span className="block text-xs text-faint" title={formatDateTime(e.a.created_at)}>
                  {formatRelative(e.a.created_at)}
                </span>
              </p>
            </li>
          ),
        )}
      </ul>
    </section>
  )
}

function CommentRow({
  c,
  author,
  mine,
  mentionable,
  usernames,
  onEdit,
  onDelete,
}: {
  c: Comment
  author: PersonRef | undefined
  mine: boolean
  mentionable: PersonRef[]
  usernames: Set<string>
  onEdit: (body: string) => void
  onDelete: () => void
}) {
  const t = useT()
  const [editing, setEditing] = useState(false)
  const [body, setBody] = useState(c.body)
  return (
    <li className="flex gap-2.5">
      <Avatar name={author?.display_name} color={author?.avatar_color} path={author?.avatar_path} size={30} />
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <span className="font-semibold">{author?.display_name ?? t.common.formerMember}</span>{' '}
          <span className="text-xs text-faint" title={formatDateTime(c.created_at)}>
            {formatRelative(c.created_at)}
            {c.edited_at ? ` ${t.comments.edited}` : ''}
          </span>
        </p>
        {editing ? (
          <div className="mt-1">
            <MentionTextarea autoFocus rows={3} className={textareaClass} value={body} maxLength={5000} people={mentionable} onValueChange={setBody} />
            <div className="mt-2 flex gap-2">
              <Button
                size="sm"
                variant="primary"
                disabled={!body.trim()}
                onClick={() => {
                  if (body.trim() !== c.body) onEdit(body.trim())
                  setEditing(false)
                }}
              >
                {t.common.save}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setBody(c.body)
                  setEditing(false)
                }}
              >
                {t.common.cancel}
              </Button>
            </div>
          </div>
        ) : (
          <>
            <p className="mt-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm whitespace-pre-wrap break-words">
              <MentionText body={c.body} usernames={usernames} />
            </p>
            {mine ? (
              <div className="mt-1 flex gap-3 text-xs text-muted">
                <button
                  type="button"
                  className="hover:text-fg hover:underline"
                  onClick={() => {
                    setBody(c.body)
                    setEditing(true)
                  }}
                >
                  {t.comments.edit}
                </button>
                <Confirm
                  title={t.comments.deleteTitle}
                  description={t.comments.deleteText}
                  confirmLabel={t.common.delete}
                  onConfirm={onDelete}
                  trigger={
                    <button type="button" className="hover:text-fg hover:underline">
                      {t.common.delete}
                    </button>
                  }
                />
              </div>
            ) : null}
          </>
        )}
      </div>
    </li>
  )
}
