import { Fragment, useId, useMemo, useRef, useState, type KeyboardEvent, type TextareaHTMLAttributes } from 'react'
import { Popover } from 'radix-ui'
import { useT } from '../../i18n'
import type { PersonRef } from '../../lib/types'
import { Avatar } from '../ui/Avatar'
import { matchPeople, mentionAt, splitMentions } from './mentionRules'

interface MentionTextareaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> {
  value: string
  onValueChange: (value: string) => void
  /** Who can be mentioned (the workspace members, without me). */
  people: PersonRef[]
}

/**
 * Textarea that suggests people after "@". Arrows move, Enter or Tab picks,
 * Esc closes only the list (it is the top layer, so the card stays open).
 * Picking inserts "@username ".
 */
export function MentionTextarea({ value, onValueChange, people, onKeyDown, ...rest }: MentionTextareaProps) {
  const t = useT()
  const ref = useRef<HTMLTextAreaElement>(null)
  const listId = useId()
  const [token, setToken] = useState<{ start: number; query: string } | null>(null)
  const [active, setActive] = useState(0)
  // "@" position whose list was closed with Esc or an outside click.
  const [dismissed, setDismissed] = useState<number | null>(null)
  // Last value typed or picked here. A different `value` came from the parent
  // (e.g. the draft cleared after posting): the old "@" token no longer applies.
  const [emitted, setEmitted] = useState(value)
  if (value !== emitted) {
    setEmitted(value)
    setToken(null)
    setDismissed(null)
  }
  const emit = (next: string) => {
    setEmitted(next)
    onValueChange(next)
  }

  const matches = token ? matchPeople(people, token.query) : []
  const open = !!token && token.start !== dismissed && matches.length > 0
  const activeIndex = Math.min(active, matches.length - 1)

  const sync = (el: HTMLTextAreaElement) => {
    const next = el.selectionStart === el.selectionEnd ? mentionAt(el.value, el.selectionStart) : null
    if (next?.start === token?.start && next?.query === token?.query) return
    setToken(next)
    setActive(0)
    if (!next) setDismissed(null)
  }

  const pick = (p: PersonRef) => {
    const el = ref.current
    if (!el || !token || token.start > value.length) return
    const insert = `@${p.username} `
    const caret = token.start + insert.length
    emit(value.slice(0, token.start) + insert + value.slice(el.selectionStart))
    setToken(null)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(caret, caret)
    })
  }

  const keyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter or Tab that commits an IME composition is not a pick.
    const composing = e.nativeEvent.isComposing || e.keyCode === 229
    if (open && !composing && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const step = e.key === 'ArrowDown' ? 1 : -1
        setActive((activeIndex + step + matches.length) % matches.length)
      } else if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
        e.preventDefault()
        pick(matches[activeIndex])
      }
    }
    if (!e.defaultPrevented) onKeyDown?.(e)
  }

  return (
    <Popover.Root open={open} onOpenChange={(o) => !o && token && setDismissed(token.start)}>
      <Popover.Anchor asChild>
        <textarea
          ref={ref}
          {...rest}
          value={value}
          onChange={(e) => {
            emit(e.target.value)
            sync(e.target)
          }}
          onSelect={(e) => sync(e.currentTarget)}
          onKeyDown={keyDown}
          aria-autocomplete="list"
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open ? `${listId}-${activeIndex}` : undefined}
        />
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="start"
          sideOffset={4}
          collisionPadding={8}
          // Typing stays in the textarea.
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => {
            if (e.target === ref.current) e.preventDefault()
          }}
          className="anim-pop z-50 w-64 max-w-[calc(100vw-1rem)] rounded-xl border border-line bg-surface p-1 shadow-pop outline-none"
        >
          <ul id={listId} role="listbox" aria-label={t.notifications.mentionList}>
            {matches.map((p, i) => (
              <li
                key={p.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === activeIndex}
                // Keep focus (and the caret) in the textarea.
                onMouseDown={(e) => e.preventDefault()}
                onMouseMove={() => i !== activeIndex && setActive(i)}
                onClick={() => pick(p)}
                className={`flex h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-sm select-none ${i === activeIndex ? 'bg-hover' : ''}`}
              >
                <Avatar name={p.display_name} color={p.avatar_color} path={p.avatar_path} size={22} />
                <span className="min-w-0 truncate">{p.display_name}</span>
                <span className="ml-auto shrink-0 text-xs text-faint">@{p.username}</span>
              </li>
            ))}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** Comment text with the @username of known people highlighted (plain spans, no HTML). */
export function MentionText({ body, usernames }: { body: string; usernames: Set<string> }) {
  const parts = useMemo(() => splitMentions(body, usernames), [body, usernames])
  return (
    <>
      {parts.map((p, i) =>
        p.mention ? (
          <span key={i} className="font-medium text-accent-text">
            {p.text}
          </span>
        ) : (
          <Fragment key={i}>{p.text}</Fragment>
        ),
      )}
    </>
  )
}
