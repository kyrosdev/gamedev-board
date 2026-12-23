import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { Dialog } from 'radix-ui'
import {
  AlignLeft,
  Archive,
  ArrowRight,
  Briefcase,
  CheckSquare,
  CircleCheck,
  Clock,
  CreditCard,
  LayoutTemplate,
  Lock,
  Milestone,
  Paperclip,
  RotateCcw,
  Shapes,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { useDeleteCard, useUpdateCard } from '../api/board'
import { useAttachmentMutations, useCardDetail, useChecklistMutations, useSignedUrl } from '../api/card'
import { useReleases } from '../api/releases'
import { useAreas, useTeamFunctions } from '../api/teams'
import { ReleaseChip } from '../board/CardTile'
import { AreaChip } from '../components/teams/AreaChip'
import { AreaPicker } from '../components/teams/card/AreaPicker'
import { FunctionPicker } from '../components/teams/card/FunctionPicker'
import { FunctionChip } from '../components/teams/FunctionChip'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { Confirm } from '../components/ui/Confirm'
import { Pop } from '../components/ui/Pop'
import { EmptyState, ErrorState, Skeleton } from '../components/ui/States'
import { useCanEdit } from '../hooks/useCanEdit'
import { isTypingTarget } from '../hooks/useHotkeys'
import { useT } from '../i18n'
import { formatDateTime, formatShortDate } from '../lib/dates'
import { doneDueState, isCardDone } from '../lib/done'
import { labelCss, labelInkFor } from '../lib/palette'
import { keepOpenOnToast } from '../lib/toasts'
import type { CardDetail, Label, List, PersonRef, WorkspaceMember } from '../lib/types'
import { Attachments, type AttachmentsHandle } from './Attachments'
import { BlockerPicker, CardBlockers } from './CardBlockers'
import { SaveAsTemplate } from '../components/templates/SaveAsTemplate'
import { Checklists, NewChecklistForm } from './Checklists'
import { Comments } from './Comments'
import { DescriptionEditor } from './DescriptionEditor'
import { isEmptyDoc } from '../lib/doc'
import { CoverPicker, DatesPicker, LabelPicker, MemberPicker, MovePicker } from './pickers'
import { ReleasePicker } from './ReleasePicker'
import { requestCompleteCard } from './completeCard'

interface CardModalProps {
  boardId: string
  cardId: string
  workspaceId: string | undefined
  lists: List[]
  labels: Label[]
  members: WorkspaceMember[]
  people: Map<string, PersonRef>
}

export function CardModal(props: CardModalProps) {
  const t = useT()
  const { boardId, cardId } = props
  const navigate = useNavigate()
  const detail = useCardDetail(boardId, cardId)
  // Closing is two steps: the dialog plays its exit, then (once Radix unmounts
  // the content) the route goes back to the board. The ref keeps an unmount
  // caused by a route change (browser back, card moved) from navigating again.
  const [open, setOpen] = useState(true)
  const closing = useRef(false)
  const close = () => {
    closing.current = true
    setOpen(false)
  }

  // The card was moved to another board while open: follow it.
  const movedTo = detail.data && detail.data.board_id !== boardId ? detail.data.board_id : null
  useEffect(() => {
    if (movedTo) navigate(`/b/${movedTo}/c/${cardId}`, { replace: true })
  }, [movedTo, cardId, navigate])

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="anim-fade fixed inset-0 z-40 bg-scrim" />
        <Dialog.Content
          aria-describedby={undefined}
          // A toast's "Abrir" swaps the card route; it must not close the modal first.
          onInteractOutside={keepOpenOnToast}
          onCloseAutoFocus={(e) => {
            if (!closing.current) return
            // The card was opened by a route, not a trigger: send focus back to its tile.
            e.preventDefault()
            navigate(`/b/${boardId}`)
            requestAnimationFrame(() =>
              document.querySelector<HTMLElement>(`[data-card-id="${cardId}"] [role="button"]`)?.focus({ preventScroll: true }),
            )
          }}
          onEscapeKeyDown={(e) => {
            // First Escape leaves the field being edited; the next one closes.
            const el = document.activeElement
            if (isTypingTarget(el)) {
              e.preventDefault()
              setTimeout(() => (el as HTMLElement).blur())
            }
          }}
          className="anim-modal fixed inset-0 z-50 overflow-y-auto bg-surface outline-none sm:inset-auto sm:top-[5vh] sm:left-1/2 sm:max-h-[90vh] sm:w-[calc(100vw-2rem)] sm:max-w-[768px] sm:-translate-x-1/2 sm:rounded-xl sm:border sm:border-line sm:shadow-pop"
        >
          {detail.isPending ? (
            <ModalSkeleton />
          ) : detail.isError ? (
            <>
              <Dialog.Title className="sr-only">{t.card.error}</Dialog.Title>
              <CloseButton />
              <ErrorState error={detail.error} onRetry={() => detail.refetch()} />
            </>
          ) : !detail.data || movedTo ? (
            <>
              <Dialog.Title className="sr-only">{t.card.notFound}</Dialog.Title>
              <CloseButton />
              <EmptyState title={t.card.notFound} action={<Button onClick={close}>{t.card.backToBoard}</Button>}>
                {t.board.notFoundText}
              </EmptyState>
            </>
          ) : (
            // Keyed by card: moving to another card (a dependency link) resets drafts like the description editor.
            <CardBody key={detail.data.id} card={detail.data} {...props} onClose={close} />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function CloseButton() {
  const t = useT()
  return (
    <Dialog.Close
      className="absolute top-3 right-3 z-10 rounded-lg bg-surface/80 p-2 text-muted hover:bg-hover hover:text-fg"
      aria-label={t.common.close}
    >
      <X size={18} />
    </Dialog.Close>
  )
}

function ModalSkeleton() {
  const t = useT()
  return (
    <div className="space-y-4 p-6">
      <Dialog.Title className="sr-only">{t.card.loading}</Dialog.Title>
      <Skeleton className="h-7 w-2/3" />
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-24" />
      <Skeleton className="h-16" />
    </div>
  )
}

function CardBody({
  card,
  lists,
  labels,
  members,
  people,
  workspaceId,
  onClose,
}: CardModalProps & { card: CardDetail; onClose: () => void }) {
  const t = useT()
  // Viewers read and comment only: every edit control below is hidden or disabled.
  const canEdit = useCanEdit(workspaceId)
  const update = useUpdateCard(card.board_id)
  const del = useDeleteCard(card.board_id)
  const checklistMutations = useChecklistMutations(card.board_id, card.id)
  // Images pasted in the description are stored as card attachments.
  const { upload: uploadAttachment } = useAttachmentMutations(card.board_id, card.id, workspaceId)
  const attachmentsRef = useRef<AttachmentsHandle>(null)
  const [checklistOpen, setChecklistOpen] = useState(false)
  const [title, setTitle] = useState(card.title)
  const [lastTitle, setLastTitle] = useState(card.title)
  if (card.title !== lastTitle) {
    // Someone else renamed it: take the new title.
    setLastTitle(card.title)
    setTitle(card.title)
  }

  const list = lists.find((l) => l.id === card.list_id)
  const labelMap = new Map(labels.map((l) => [l.id, l]))
  const cardLabels = card.label_ids.map((id) => labelMap.get(id)).filter((l): l is Label => !!l)
  const cardMembers = card.member_ids.map((id) => people.get(id)).filter((p): p is PersonRef => !!p)
  const due = doneDueState(card, !!list?.is_done)
  const releases = useReleases(workspaceId)
  const release = card.release_id ? releases.data?.find((r) => r.id === card.release_id) : undefined
  const areas = useAreas()
  const area = card.area_id ? areas.data?.find((a) => a.id === card.area_id) : undefined
  // Who the card is for ("Para"); an unknown id (function just deleted) shows nothing.
  const functions = useTeamFunctions()
  const fnRow = card.function_id ? functions.data?.find((f) => f.id === card.function_id) : undefined
  const fn = fnRow ? { name: fnRow.name, area: areas.data?.find((a) => a.id === fnRow.area_id) ?? null } : undefined
  const coverAttachment = card.attachments.find((a) => a.id === card.cover_attachment_id)

  const saveTitle = () => {
    const t = title.trim().replace(/\s+/g, ' ')
    if (!t) setTitle(card.title)
    else if (t !== card.title) update.mutate({ cardId: card.id, patch: { title: t } })
  }

  const archived = !!card.archived_at

  return (
    <div>
      <CloseButton />
      {coverAttachment ? (
        <CoverBanner path={coverAttachment.storage_path} />
      ) : card.cover_color ? (
        <div className="h-24 sm:rounded-t-xl" style={{ background: labelCss(card.cover_color) }} />
      ) : null}
      {archived ? (
        <div className="flex flex-wrap items-center gap-3 border-b border-line bg-[oklch(0.86_0.14_85/0.18)] px-6 py-3 text-sm">
          <Archive size={16} className="text-muted" />
          <span className="flex-1">{t.card.archivedBanner}</span>
        </div>
      ) : null}

      <div className="px-5 pt-5 pb-6 sm:px-6">
        <div className="flex items-start gap-3 pr-10">
          <CreditCard size={20} className="mt-1.5 shrink-0 text-muted" />
          <div className="min-w-0 flex-1">
            <Dialog.Title className={canEdit ? 'sr-only' : 'text-xl leading-snug font-semibold break-words'}>{card.title}</Dialog.Title>
            {canEdit ? (
            <textarea
                value={title}
                rows={1}
                maxLength={500}
                aria-label={t.card.titleLabel}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={saveTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    ;(e.target as HTMLTextAreaElement).blur()
                  }
                }}
                className="field-sizing-content -mx-1.5 block w-full resize-none rounded-md bg-transparent px-1.5 py-0.5 text-xl leading-snug font-semibold outline-none focus:bg-surface focus:ring-2 focus:ring-accent"
              />
            ) : null}
            <p className="mt-0.5 text-[13px] text-muted">
              {t.card.inList} <span className="font-medium text-fg">{list?.name ?? ''}</span>
              {list?.is_done ? (
                <span title={t.releases.doneList} className="ml-1 inline-flex align-[-2px] text-success">
                  <CircleCheck size={14} aria-label={t.releases.doneList} />
                </span>
              ) : null}
            </p>
          </div>
        </div>

        <div className={`mt-6 grid gap-8 ${canEdit ? 'md:grid-cols-[1fr_180px]' : ''}`}>
          <div className="min-w-0 space-y-7">
            {cardMembers.length || cardLabels.length || release || area || fn || card.due_at || card.start_at ? (
              <div className="flex flex-wrap gap-x-6 gap-y-4 pl-8">
                {cardMembers.length ? (
                  <Meta title={t.card.members}>
                    <div className="flex flex-wrap gap-1">
                      {cardMembers.map((m) => (
                        <Avatar key={m.id} name={m.display_name} color={m.avatar_color} path={m.avatar_path} size={30} />
                      ))}
                    </div>
                  </Meta>
                ) : null}
                {cardLabels.length ? (
                  <Meta title={t.card.labels}>
                    <div className="flex flex-wrap gap-1">
                      {cardLabels.map((l) => (
                        <span
                          key={l.id}
                          className="h-7 min-w-10 rounded px-2.5 text-[13px] leading-7 font-medium"
                          style={{ background: labelCss(l.color), color: labelInkFor(l.color) }}
                        >
                          {l.name}
                        </span>
                      ))}
                    </div>
                  </Meta>
                ) : null}
                {release && workspaceId ? (
                  <Meta title={t.releases.update}>
                    {canEdit ? (
                    <ReleasePicker
                      card={card}
                      workspaceId={workspaceId}
                      trigger={
                        <button type="button" className="block max-w-56 rounded transition-[filter] duration-(--dur-fast) hover:brightness-95 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none">
                          <ReleaseChip release={release} full />
                        </button>
                      }
                    />
                    ) : (
                      <span className="block max-w-56">
                        <ReleaseChip release={release} full />
                      </span>
                    )}
                  </Meta>
                ) : null}
                {area ? (
                  <Meta title={t.teamsCard.label}>
                    {canEdit ? (
                      <AreaPicker
                        card={card}
                        trigger={
                          <button
                            type="button"
                            className="block max-w-56 rounded-full transition-[filter] duration-(--dur-fast) hover:brightness-95 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                          >
                            <AreaChip area={area} size="md" title={t.teamsCard.change} />
                          </button>
                        }
                      />
                    ) : (
                      <AreaChip area={area} size="md" />
                    )}
                  </Meta>
                ) : null}
                {fn ? (
                  <Meta title={t.teamsFor.label}>
                    {canEdit ? (
                      <FunctionPicker
                        card={card}
                        trigger={
                          <button
                            type="button"
                            title={t.teamsFor.change}
                            aria-label={`${t.teamsFor.change}: ${t.teamsFor.title(fn.name)}`}
                            className="block max-w-56 rounded-full transition-[filter] duration-(--dur-fast) hover:brightness-95 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                          >
                            <FunctionChip fn={fn} size="md" />
                          </button>
                        }
                      />
                    ) : (
                      <FunctionChip fn={fn} size="md" />
                    )}
                  </Meta>
                ) : null}
                {card.start_at ? <Meta title={t.card.start}>
                    <span className="inline-flex h-8 items-center rounded-lg bg-hover px-2.5 text-sm">{formatShortDate(card.start_at)}</span>
                  </Meta> : null}
                {card.due_at ? (
                  <Meta title={t.card.due}>
                    <div className="flex h-8 items-center gap-2 rounded-lg bg-hover pr-2.5 pl-2 text-sm">
                      <input
                        type="checkbox"
                        checked={card.due_done}
                        disabled={!canEdit}
                        onChange={(e) => update.mutate({ cardId: card.id, patch: { due_done: e.target.checked } })}
                        className="h-4 w-4 accent-[var(--accent)]"
                        aria-label={t.card.markDueDone}
                      />
                      <span>{formatDateTime(card.due_at)}</span>
                      {due === 'done' ? (
                        <DueTag className="bg-[oklch(0.72_0.14_150)] text-[oklch(0.2_0.04_150)]">{t.card.done}</DueTag>
                      ) : due === 'overdue' ? (
                        <DueTag className="bg-danger text-white">{t.card.overdue}</DueTag>
                      ) : due === 'soon' ? (
                        <DueTag className="bg-[oklch(0.86_0.14_85)] text-[oklch(0.25_0.04_80)]">{t.card.soon}</DueTag>
                      ) : null}
                    </div>
                  </Meta>
                ) : null}
              </div>
            ) : null}

            {canEdit || !isEmptyDoc(card.description) ? (
            <section>
              <div className="mb-2 flex items-center gap-2">
                <AlignLeft size={18} className="text-muted" />
                <h3 className="text-[15px] font-semibold">{t.card.description}</h3>
              </div>
              <div className="pl-8">
                <DescriptionEditor
                  value={card.description}
                  readOnly={!canEdit}
                  onSave={(doc) => update.mutate({ cardId: card.id, patch: { description: doc } })}
                  onUploadImage={workspaceId ? (file) => uploadAttachment.mutateAsync(file) : undefined}
                />
              </div>
            </section>
            ) : null}

            <Checklists card={card} mutations={checklistMutations} canEdit={canEdit} />
            {workspaceId ? <CardBlockers card={card} workspaceId={workspaceId} canEdit={canEdit} /> : null}
            <Attachments ref={attachmentsRef} card={card} workspaceId={workspaceId} canEdit={canEdit} />
            <Comments card={card} people={people} />
          </div>

          {canEdit ? (
          <aside className="space-y-4">
            <ActionGroup title={t.card.addToCard}>
              <MemberPicker card={card} members={members} trigger={<SideButton icon={<Users size={15} />}>{t.card.members}</SideButton>} />
              <LabelPicker card={card} labels={labels} trigger={<SideButton icon={<Tag size={15} />}>{t.card.labels}</SideButton>} />
              {workspaceId ? (
                <ReleasePicker card={card} workspaceId={workspaceId} trigger={<SideButton icon={<Milestone size={15} />}>{t.releases.update}</SideButton>} />
              ) : null}
              {areas.data?.length ? (
                <AreaPicker card={card} trigger={<SideButton icon={<Shapes size={15} />}>{t.teamsCard.label}</SideButton>} />
              ) : null}
              {functions.data?.length ? (
                <FunctionPicker card={card} trigger={<SideButton icon={<Briefcase size={15} />}>{t.teamsFor.label}</SideButton>} />
              ) : null}
              <Pop
                title={t.card.newChecklist}
                open={checklistOpen}
                onOpenChange={setChecklistOpen}
                trigger={<SideButton icon={<CheckSquare size={15} />}>{t.card.checklist}</SideButton>}
              >
                <NewChecklistForm card={card} mutations={checklistMutations} onDone={() => setChecklistOpen(false)} />
              </Pop>
              <DatesPicker card={card} trigger={<SideButton icon={<Clock size={15} />}>{t.card.dates}</SideButton>} />
              {workspaceId ? (
                <BlockerPicker card={card} workspaceId={workspaceId} trigger={<SideButton icon={<Lock size={15} />}>{t.blockers.blockedBy}</SideButton>} />
              ) : null}
              <SideButton icon={<Paperclip size={15} />} onClick={() => attachmentsRef.current?.pickFiles()}>
                {t.card.attachment}
              </SideButton>
              <CoverPicker card={card} workspaceId={workspaceId} trigger={<SideButton icon={<CreditCard size={15} />}>{t.card.cover}</SideButton>} />
            </ActionGroup>
            <ActionGroup title={t.card.actions}>
              {!archived && !isCardDone(card, list) ? (
                <SideButton icon={<CircleCheck size={15} />} onClick={() => void requestCompleteCard(card)}>
                  {t.complete.action}
                </SideButton>
              ) : null}
              {workspaceId ? (
                <SaveAsTemplate
                  card={card}
                  workspaceId={workspaceId}
                  trigger={<SideButton icon={<LayoutTemplate size={15} />}>{t.templates.saveAs}</SideButton>}
                />
              ) : null}
              {workspaceId ? (
                <MovePicker card={card} workspaceId={workspaceId} trigger={<SideButton icon={<ArrowRight size={15} />}>{t.card.move}</SideButton>} />
              ) : null}
              {archived ? (
                <>
                  <SideButton icon={<RotateCcw size={15} />} onClick={() => update.mutate({ cardId: card.id, patch: { archived_at: null } })}>
                    {t.card.restore}
                  </SideButton>
                  <Confirm
                    title={t.card.deleteTitle}
                    description={t.card.deleteText}
                    confirmLabel={t.card.deleteConfirm}
                    onConfirm={() => {
                      // Close at once: the mutation outlives the modal, and waiting for
                      // it could leave the dialog half closed if the card vanishes first.
                      del.mutate(card.id)
                      onClose()
                    }}
                    trigger={
                      <SideButton icon={<Trash2 size={15} />} danger>
                        {t.card.delete}
                      </SideButton>
                    }
                  />
                </>
              ) : (
                <SideButton
                  icon={<Archive size={15} />}
                  onClick={() => update.mutate({ cardId: card.id, patch: { archived_at: new Date().toISOString() } })}
                >
                  {t.card.archive}
                </SideButton>
              )}
            </ActionGroup>
          </aside>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function Meta({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-medium text-muted">{title}</p>
      {children}
    </div>
  )
}

function DueTag({ className, children }: { className: string; children: ReactNode }) {
  return <span className={`rounded px-1.5 py-px text-xs font-medium ${className}`}>{children}</span>
}

function ActionGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-medium text-muted">{title}</p>
      <div className="grid grid-cols-2 gap-1.5 md:grid-cols-1">{children}</div>
    </div>
  )
}

function SideButton({
  icon,
  children,
  danger,
  ...rest
}: { icon: ReactNode; children: ReactNode; danger?: boolean } & ComponentProps<'button'>) {
  return (
    <button
      type="button"
      {...rest}
      className={`flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm font-medium transition-colors ${danger ? 'bg-danger-soft text-danger hover:bg-danger hover:text-white' : 'bg-hover text-fg hover:bg-press'}`}
    >
      <span className={danger ? '' : 'text-muted'}>{icon}</span>
      {children}
    </button>
  )
}

function CoverBanner({ path }: { path: string }) {
  const url = useSignedUrl(path)
  return (
    <div className="flex h-40 items-center justify-center overflow-hidden bg-hover sm:rounded-t-xl">
      {url.data ? <img src={url.data} alt="" className="h-full w-full object-contain" /> : null}
    </div>
  )
}
