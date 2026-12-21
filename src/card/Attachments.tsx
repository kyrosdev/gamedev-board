import { forwardRef, useImperativeHandle, useRef } from 'react'
import { Download, FileText, ImageOff, Paperclip, Trash2 } from 'lucide-react'
import { downloadAttachment, MAX_FILE_BYTES, useAttachmentMutations, useSignedUrl } from '../api/card'
import { useUpdateCard } from '../api/board'
import { Button, IconButton } from '../components/ui/Button'
import { Confirm } from '../components/ui/Confirm'
import { getLang, useT } from '../i18n'
import { formatRelative } from '../lib/dates'
import { toastError } from '../lib/errors'
import type { Attachment, CardDetail } from '../lib/types'

export interface AttachmentsHandle {
  pickFiles: () => void
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', getLang() === 'en' ? '.' : ',')} MB`
}

/** `canEdit` false (viewers): download only, no upload, cover or delete. */
export const Attachments = forwardRef<
  AttachmentsHandle,
  { card: CardDetail; workspaceId: string | undefined; canEdit: boolean }
>(function Attachments(
  { card, workspaceId, canEdit },
  ref,
) {
  const t = useT()
  const inputRef = useRef<HTMLInputElement>(null)
  const { upload, remove } = useAttachmentMutations(card.board_id, card.id, workspaceId)
  const update = useUpdateCard(card.board_id)

  useImperativeHandle(ref, () => ({ pickFiles: () => inputRef.current?.click() }), [])

  const onFiles = (files: FileList | null) => {
    if (!files) return
    for (const file of Array.from(files)) {
      if (file.size > MAX_FILE_BYTES) {
        toastError(new Error(t.attachments.tooBig(file.name)))
        continue
      }
      upload.mutate(file)
    }
    if (inputRef.current) inputRef.current.value = ''
  }

  return (
    <>
      {canEdit ? <input ref={inputRef} type="file" multiple hidden onChange={(e) => onFiles(e.target.files)} /> : null}
      {card.attachments.length || upload.isPending ? (
        <section>
          <div className="mb-2 flex items-center gap-2">
            <Paperclip size={18} className="text-muted" />
            <h3 className="flex-1 text-[15px] font-semibold">{t.attachments.title}</h3>
            {canEdit ? (
              <Button size="sm" onClick={() => inputRef.current?.click()}>
                {t.attachments.add}
              </Button>
            ) : null}
          </div>
          <ul className="space-y-2">
            {card.attachments.map((a) => (
              <AttachmentRow
                key={a.id}
                a={a}
                isCover={card.cover_attachment_id === a.id}
                canEdit={canEdit}
                onCover={(on) => update.mutate({ cardId: card.id, patch: { cover_attachment_id: on ? a.id : null, cover_color: null } })}
                onDelete={() => remove.mutate(a)}
              />
            ))}
            {upload.isPending ? <li className="h-14 rounded-lg bg-hover" aria-label={t.attachments.uploading} /> : null}
          </ul>
        </section>
      ) : null}
    </>
  )
})

function AttachmentRow({
  a,
  isCover,
  canEdit,
  onCover,
  onDelete,
}: {
  a: Attachment
  isCover: boolean
  canEdit: boolean
  onCover: (on: boolean) => void
  onDelete: () => void
}) {
  const t = useT()
  const isImage = a.mime_type.startsWith('image/')
  const url = useSignedUrl(isImage ? a.storage_path : null)
  return (
    <li className="flex items-center gap-3 rounded-lg p-1 hover:bg-hover/60">
      <a
        href={url.data}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => {
          if (!url.data) {
            e.preventDefault()
            downloadAttachment(a).catch(toastError)
          }
        }}
        className="flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-md bg-hover text-muted"
        aria-label={t.attachments.open(a.file_name)}
      >
        {isImage ? (
          url.data ? (
            <img src={url.data} alt="" className="h-full w-full object-cover" />
          ) : url.isError ? (
            <ImageOff size={18} />
          ) : null
        ) : (
          <FileText size={20} />
        )}
      </a>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{a.file_name}</p>
        <p className="text-xs text-faint">
          {formatSize(a.size_bytes)} · {formatRelative(a.created_at)}
          {isCover ? ` · ${t.attachments.cover}` : ''}
        </p>
        {isImage && canEdit ? (
          <button type="button" className="text-xs text-muted underline-offset-2 hover:text-fg hover:underline" onClick={() => onCover(!isCover)}>
            {isCover ? t.attachments.removeCover : t.attachments.useAsCover}
          </button>
        ) : null}
      </div>
      <IconButton label={t.attachments.download} onClick={() => downloadAttachment(a).catch(toastError)}>
        <Download size={15} />
      </IconButton>
      {canEdit ? (
        <Confirm
          title={t.attachments.deleteTitle}
          description={t.attachments.deleteText(a.file_name)}
          confirmLabel={t.attachments.deleteConfirm}
          onConfirm={onDelete}
          trigger={
            <IconButton label={t.attachments.deleteLabel}>
              <Trash2 size={15} />
            </IconButton>
          }
        />
      ) : null}
    </li>
  )
}
