import { useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Check, ChevronLeft, ImagePlus, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { useDeleteLabel, useLists, useSaveLabel, useToggleCardLabel, useToggleCardMember, useUpdateCard } from '../api/board'
import { useBoards } from '../api/workspaces'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { ColorPicker } from '../components/ui/ColorPicker'
import { useAttachmentMutations } from '../api/card'
import { errorMessage } from '../lib/errors'
import { IMAGE_TYPES } from '../lib/images'
import { Pop } from '../components/ui/Pop'
import { inputClass, labelClass } from '../components/ui/fields'
import { getLang, useT } from '../i18n'
import { colorName, LABEL_SWATCHES, labelCss, labelInkFor } from '../lib/palette'
import { sb, unwrap } from '../lib/supabase'
import { keyBetween } from '../lib/position'
import type { Attachment, CardDetail, Label, WorkspaceMember } from '../lib/types'

interface PickerProps {
  card: CardDetail
  trigger: ReactNode
}

function CheckBox({ on }: { on: boolean }) {
  return (
    <span
      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${on ? 'border-accent bg-accent text-white' : 'border-line-strong'}`}
    >
      {on ? <Check size={12} strokeWidth={3} /> : null}
    </span>
  )
}

// Labels -----------------------------------------------------------------------

export function LabelPicker({ card, trigger, labels }: PickerProps & { labels: Label[] }) {
  const t = useT()
  const toggle = useToggleCardLabel(card.board_id)
  const [editing, setEditing] = useState<Label | 'new' | null>(null)
  const [search, setSearch] = useState('')
  const lang = getLang()
  const q = search.trim().toLocaleLowerCase(lang)
  const shown = labels.filter(
    (l) => !q || l.name.toLocaleLowerCase(lang).includes(q) || colorName(l.color, t.labelColors).toLocaleLowerCase(lang).includes(q),
  )

  return (
    <Pop title={editing ? (editing === 'new' ? t.pickers.createLabel : t.pickers.editLabel) : t.pickers.labels} trigger={trigger} onOpenChange={() => setEditing(null)}>
      {editing ? (
        <LabelEditor boardId={card.board_id} label={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
      ) : (
        <>
          <input className={inputClass} placeholder={t.pickers.searchLabels} value={search} onChange={(e) => setSearch(e.target.value)} />
          <ul className="mt-2 space-y-1">
            {shown.map((l) => {
              const on = card.label_ids.includes(l.id)
              return (
                <li key={l.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle.mutate({ cardId: card.id, labelId: l.id, on: !on, current: card.label_ids })}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-md p-1 hover:bg-hover"
                  >
                    <CheckBox on={on} />
                    <span
                      className="h-7 min-w-0 flex-1 truncate rounded px-2 text-left text-[13px] leading-7 font-medium"
                      style={{ background: labelCss(l.color), color: labelInkFor(l.color) }}
                    >
                      {l.name}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={t.pickers.editLabel}
                    onClick={() => setEditing(l)}
                    className="rounded-md p-1.5 text-muted hover:bg-hover hover:text-fg"
                  >
                    <Pencil size={14} />
                  </button>
                </li>
              )
            })}
          </ul>
          <Button className="mt-2 w-full" onClick={() => setEditing('new')}>
            {t.pickers.createLabel}
          </Button>
        </>
      )}
    </Pop>
  )
}

function LabelEditor({ boardId, label, onDone }: { boardId: string; label: Label | null; onDone: () => void }) {
  const t = useT()
  const [name, setName] = useState(label?.name ?? '')
  const [color, setColor] = useState<string>(label?.color ?? 'green')
  const save = useSaveLabel(boardId)
  const del = useDeleteLabel(boardId)
  const [confirmDelete, setConfirmDelete] = useState(false)

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate({ id: label?.id, name: name.trim(), color }, { onSuccess: onDone })
      }}
    >
      <button type="button" onClick={onDone} className="mb-2 inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg">
        <ChevronLeft size={14} /> {t.pickers.back}
      </button>
      <div className="mb-3 flex h-10 items-center justify-center rounded-lg bg-hover">
        <span className="max-w-[90%] truncate rounded px-3 text-[13px] leading-7 font-medium" style={{ background: labelCss(color), color: labelInkFor(color) }}>
          {name.trim() || '\u00a0'}
        </span>
      </div>
      <label className={labelClass} htmlFor="label-name">
        {t.pickers.labelName}
      </label>
      <input id="label-name" autoFocus className={inputClass} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      <p className={`${labelClass} mt-3`}>{t.pickers.color}</p>
      <ColorPicker value={color} onChange={(c) => c && setColor(c)} swatches={labelSwatches(t.labelColors)} />
      <div className="mt-4 flex justify-between gap-2">
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {label ? t.common.save : t.pickers.create}
        </Button>
        {label ? (
          confirmDelete ? (
            <Button variant="danger" onClick={() => del.mutate(label.id, { onSuccess: onDone })}>
              {t.pickers.confirmDelete}
            </Button>
          ) : (
            <Button variant="ghost" className="text-danger" onClick={() => setConfirmDelete(true)}>
              {t.common.delete}
            </Button>
          )
        ) : null}
      </div>
    </form>
  )
}

// Members ----------------------------------------------------------------------

export function MemberPicker({ card, trigger, members }: PickerProps & { members: WorkspaceMember[] }) {
  const t = useT()
  const toggle = useToggleCardMember(card.board_id)
  return (
    <Pop title={t.pickers.members} trigger={trigger}>
      {members.length === 0 ? <p className="px-1 text-sm text-muted">{t.pickers.noMembers}</p> : null}
      <ul className="space-y-0.5">
        {members.map((m) => {
          const on = card.member_ids.includes(m.user_id)
          return (
            <li key={m.user_id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => toggle.mutate({ cardId: card.id, userId: m.user_id, on: !on, current: card.member_ids })}
                className="flex w-full items-center gap-2 rounded-md p-1.5 text-left text-sm hover:bg-hover"
              >
                <Avatar name={m.profiles?.display_name} color={m.profiles?.avatar_color} path={m.profiles?.avatar_path} size={26} />
                <span className="min-w-0 flex-1 truncate">{m.profiles?.display_name ?? t.common.formerMember}</span>
                {on ? <Check size={16} className="text-accent-text" /> : null}
              </button>
            </li>
          )
        })}
      </ul>
    </Pop>
  )
}

// Dates ------------------------------------------------------------------------

export { DatesPicker } from './DatesPicker'

// Cover ------------------------------------------------------------------------

export function CoverPicker({ card, trigger, workspaceId }: PickerProps & { workspaceId: string | undefined }) {
  const t = useT()
  const update = useUpdateCard(card.board_id)
  const { upload } = useAttachmentMutations(card.board_id, card.id, workspaceId)
  const fileInput = useRef<HTMLInputElement>(null)
  const images = card.attachments.filter((a) => a.mime_type.startsWith('image/'))
  const hasCover = !!card.cover_color || !!card.cover_attachment_id
  const setCover = (patch: Partial<Pick<CardDetail, 'cover_color' | 'cover_attachment_id' | 'cover_size'>>) =>
    update.mutate({ cardId: card.id, patch })

  return (
    <Pop title={t.pickers.cover} trigger={trigger}>
      {hasCover ? (
        <>
          <p className={labelClass}>{t.pickers.coverSize}</p>
          <div className="mb-3 grid grid-cols-2 gap-2">
            {(['normal', 'full'] as const).map((size) => (
              <button
                key={size}
                type="button"
                aria-pressed={card.cover_size === size}
                onClick={() => setCover({ cover_size: size })}
                className={`flex flex-col gap-1 rounded-lg border p-1.5 text-xs transition-[border-color,background-color] duration-(--dur-fast) ${card.cover_size === size ? 'border-accent bg-accent-soft text-accent-text' : 'border-line text-muted hover:border-line-strong'}`}
              >
                <span className="flex h-10 flex-col overflow-hidden rounded bg-tile shadow-tile">
                  <span className={size === 'full' ? 'flex-1' : 'h-4'} style={{ background: card.cover_color ? labelCss(card.cover_color) : 'var(--line-strong)' }} />
                  {size === 'normal' ? <span className="m-1 h-1.5 w-3/4 rounded-full bg-line-strong" /> : null}
                </span>
                {size === 'normal' ? t.pickers.coverNormal : t.pickers.coverFull}
              </button>
            ))}
          </div>
        </>
      ) : null}
      <p className={labelClass}>{t.pickers.color}</p>
      <ColorPicker
        value={card.cover_color}
        allowNone
        swatches={labelSwatches(t.labelColors)}
        onChange={(c) => setCover({ cover_color: c, cover_attachment_id: null })}
      />
      <p className={`${labelClass} mt-3`}>{t.pickers.coverImages}</p>
      {images.length ? (
        <ul className="mb-2 space-y-1">
          {images.map((a) => (
            <CoverImageOption key={a.id} attachment={a} active={card.cover_attachment_id === a.id} onPick={() => setCover({ cover_attachment_id: a.id, cover_color: null })} />
          ))}
        </ul>
      ) : null}
      <Button className="w-full" disabled={upload.isPending || !workspaceId} onClick={() => fileInput.current?.click()}>
        <ImagePlus size={16} /> {upload.isPending ? t.pickers.uploadingCover : t.pickers.uploadCover}
      </Button>
      <input
        ref={fileInput}
        type="file"
        accept={IMAGE_TYPES.join(',')}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          upload.mutate(file, {
            onSuccess: ({ id }) => setCover({ cover_attachment_id: id, cover_color: null }),
            onError: (err) => toast.error(errorMessage(err)),
          })
        }}
      />
      {hasCover ? (
        <Button variant="ghost" className="mt-2 w-full" onClick={() => setCover({ cover_color: null, cover_attachment_id: null })}>
          {t.pickers.removeCover}
        </Button>
      ) : null}
    </Pop>
  )
}

function CoverImageOption({ attachment, active, onPick }: { attachment: Attachment; active: boolean; onPick: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onPick}
        aria-pressed={active}
        className={`flex w-full items-center gap-2 rounded-md p-1.5 text-left text-sm hover:bg-hover ${active ? 'bg-accent-soft' : ''}`}
      >
        <span className="min-w-0 flex-1 truncate">{attachment.file_name}</span>
        {active ? <Check size={16} className="text-accent-text" /> : null}
      </button>
    </li>
  )
}

// Move -------------------------------------------------------------------------

export function MovePicker({ card, trigger, workspaceId }: PickerProps & { workspaceId: string }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [boardId, setBoardId] = useState(card.board_id)
  const [listId, setListId] = useState(card.list_id)
  const boards = useBoards(open ? workspaceId : undefined)
  const lists = useLists(boardId)
  const update = useUpdateCard(card.board_id)
  const navigate = useNavigate()

  const openBoards = (boards.data ?? []).filter((b) => !b.archived_at)
  const listOptions = lists.data ?? []
  const effectiveList = listOptions.some((l) => l.id === listId) ? listId : (listOptions[0]?.id ?? '')

  // Position at the bottom of the target list, read from the server so it is
  // right even for boards that are not loaded.
  const lastPos = useQuery({
    queryKey: ['last-pos', effectiveList],
    enabled: open && !!effectiveList,
    // Never reuse a cached value: other people may have added cards since.
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      const rows = unwrap(
        await sb().from('cards').select('position').eq('list_id', effectiveList).order('position', { ascending: false }).limit(1),
      ) as { position: string }[]
      return rows[0]?.position ?? null
    },
  })


  const submit = () => {
    if (!effectiveList) return
    if (effectiveList === card.list_id && boardId === card.board_id) {
      setOpen(false)
      return
    }
    const position = keyBetween(lastPos.data ?? null, null)
    update.mutate(
      { cardId: card.id, patch: { board_id: boardId, list_id: effectiveList, position } },
      {
        onSuccess: () => {
          if (boardId !== card.board_id) navigate(`/b/${boardId}/c/${card.id}`, { replace: true })
        },
      },
    )
    setOpen(false)
  }

  return (
    <Pop
      title={t.pickers.moveTitle}
      trigger={trigger}
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setBoardId(card.board_id)
          setListId(card.list_id)
        }
        setOpen(next)
      }}
    >
      <label className={labelClass} htmlFor="move-board">
        {t.pickers.board}
      </label>
      <select id="move-board" className={inputClass} value={boardId} onChange={(e) => {
          setBoardId(e.target.value)
          setListId('')
        }}>
        {openBoards.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
            {b.id === card.board_id ? ` ${t.pickers.current}` : ''}
          </option>
        ))}
      </select>
      <label className={`${labelClass} mt-3`} htmlFor="move-list">
        {t.pickers.list}
      </label>
      <select id="move-list" className={inputClass} value={effectiveList} onChange={(e) => setListId(e.target.value)} disabled={!listOptions.length}>
        {listOptions.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
            {l.id === card.list_id ? ` ${t.pickers.current}` : ''}
          </option>
        ))}
      </select>
      {boardId !== card.board_id ? (
        <p className="mt-2 text-xs text-muted">{t.pickers.labelsNote}</p>
      ) : null}
      <Button variant="primary" className="mt-4 w-full" onClick={submit} disabled={!effectiveList || lastPos.isPending}>
        {t.pickers.move}
      </Button>
    </Pop>
  )
}

function labelSwatches(names: Record<string, string>) {
  return LABEL_SWATCHES.map((s) => ({ ...s, name: names[s.key] ?? s.key }))
}
