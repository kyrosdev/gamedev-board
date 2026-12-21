import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useNavigate } from 'react-router'
import { useMutation } from '@tanstack/react-query'
import { ImageUp, LoaderCircle, X } from 'lucide-react'
import { toast } from 'sonner'
import { useCreateBoard } from '../../api/workspaces'
import { MAX_RAW_BYTES } from '../../board/BackgroundPicker'
import { useT } from '../../i18n'
import { BOARD_BACKGROUND_KEYS } from '../../lib/palette'
import { BOARD_PRESETS, backgroundStyle } from '../../lib/backgrounds'
import { fitBackground, IMAGE_TYPES, removeImages, resizeImage, uploadImage } from '../../lib/images'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'
import { inputClass, labelClass } from '../ui/fields'

export function CreateBoardDialog({ wsId, open, onOpenChange }: { wsId: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useT()
  const tp = t.backgroundPicker
  const [name, setName] = useState('')
  const [bg, setBg] = useState<string>('p-night')
  // An image from the computer wins over the preset/color, like on the board.
  const [file, preview, setFile] = useLocalImage()
  const inputRef = useRef<HTMLInputElement>(null)
  const create = useCreateBoard(wsId)
  const navigate = useNavigate()

  const submit = useMutation({
    mutationFn: async () => {
      // create shows its own error toast (mutation cache): swallow it here so it
      // is not shown twice; upload errors still reach this mutation's toast.
      const insert = (extra?: { background_path: string; background_thumb_path: string }) =>
        create.mutateAsync({ name: name.trim(), background: bg, ...extra }).catch(() => null)
      if (!file) return insert()
      // Must match `<workspace uuid>/boards/<file>`; a trigger checks the workspace.
      const folder = `${wsId}/boards`
      const path = await uploadImage('backgrounds', folder, await fitBackground(file))
      let thumbPath: string
      try {
        thumbPath = await uploadImage('backgrounds', folder, await resizeImage(file, { max: 400 }), '-thumb')
      } catch (e) {
        await removeImages('backgrounds', [path])
        throw e
      }
      const board = await insert({ background_path: path, background_thumb_path: thumbPath })
      // Nothing points at the files when the insert failed.
      if (!board) await removeImages('backgrounds', [path, thumbPath])
      return board
    },
    onSuccess: (board) => {
      if (!board) return
      onOpenChange(false)
      setName('')
      setFile(null)
      navigate(`/b/${board.id}`)
    },
  })

  const pickPreset = (id: string) => {
    setBg(id)
    setFile(null)
  }

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0]
    e.target.value = ''
    if (!picked) return
    if (!IMAGE_TYPES.includes(picked.type)) return void toast.error(tp.badType)
    if (picked.size > MAX_RAW_BYTES) return void toast.error(tp.tooLarge)
    setFile(picked)
  }

  const busy = submit.isPending

  return (
    <Modal
      open={open}
      onOpenChange={(o) => {
        // A cancelled pick should not come back next time.
        if (!o && !busy) setFile(null)
        onOpenChange(o)
      }}
      title={t.createBoard.title}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim() || busy) return
          submit.mutate()
        }}
      >
        <div className="mb-4 overflow-hidden rounded-xl border border-line">
          <div className="relative h-28 transition-[background-color] duration-(--dur-base)" style={backgroundStyle(bg).style}>
            {preview ? <img src={preview} alt="" className="anim-fade-img absolute inset-0 h-full w-full object-cover" draggable={false} /> : null}
          </div>
          <div className="flex h-10 items-center px-3 text-sm font-medium">
            <span className="truncate">{name.trim() || t.createBoard.namePlaceholder}</span>
          </div>
        </div>
        <p className={labelClass}>{t.createBoard.background}</p>
        <div className="grid grid-cols-5 gap-2">
          {BOARD_PRESETS.map((p) => (
            <Swatch key={p.id} id={p.id} label={t.backgrounds[p.id as keyof typeof t.backgrounds]} active={!file && bg === p.id} onPick={pickPreset} tall />
          ))}
        </div>
        <div className="mt-2 grid grid-cols-8 gap-2">
          {BOARD_BACKGROUND_KEYS.map((k) => (
            <Swatch key={k} id={k} label={t.backgrounds[k]} active={!file && bg === k} onPick={pickPreset} />
          ))}
        </div>
        <input ref={inputRef} type="file" accept={IMAGE_TYPES.join(',')} className="sr-only" tabIndex={-1} onChange={onPick} />
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className={`flex h-9 min-w-0 flex-1 items-center justify-center gap-2 rounded-md border border-dashed px-3 text-sm transition-[background-color,color,border-color] duration-(--dur-fast) ${
              file ? 'border-accent bg-accent-soft text-accent-text' : 'border-line-strong text-muted hover:border-accent hover:bg-accent-soft hover:text-accent-text'
            }`}
          >
            <ImageUp size={16} className="shrink-0" />
            <span className="truncate">{file ? file.name : t.createBoard.uploadImage}</span>
          </button>
          {file ? (
            <button
              type="button"
              aria-label={t.createBoard.removeImage}
              title={t.createBoard.removeImage}
              onClick={() => setFile(null)}
              disabled={busy}
              className="grid size-9 shrink-0 place-items-center rounded-md text-muted transition-[background-color,color] duration-(--dur-fast) hover:bg-hover hover:text-fg"
            >
              <X size={16} />
            </button>
          ) : null}
        </div>
        <p className="mt-1 text-xs text-faint">{tp.hint}</p>
        <label className={`${labelClass} mt-4`} htmlFor="board-name">
          {t.createBoard.name}
        </label>
        <input id="board-name" autoFocus className={inputClass} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t.common.cancel}
          </Button>
          <Button type="submit" variant="primary" disabled={!name.trim() || busy}>
            {busy && file ? <LoaderCircle size={16} className="animate-spin" /> : null}
            {busy && file ? tp.uploading : t.createBoard.submit}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

/** A picked local file plus a preview URL, revoked when replaced, removed or unmounted. */
function useLocalImage(): [File | null, string | null, (file: File | null) => void] {
  const [image, setImage] = useState<{ file: File; url: string } | null>(null)
  const latest = useRef(image)
  useEffect(() => {
    latest.current = image
  })
  useEffect(
    () => () => {
      if (latest.current) URL.revokeObjectURL(latest.current.url)
    },
    [],
  )
  const set = (file: File | null) => {
    if (image) URL.revokeObjectURL(image.url)
    setImage(file ? { file, url: URL.createObjectURL(file) } : null)
  }
  return [image?.file ?? null, image?.url ?? null, set]
}

function Swatch({ id, label, active, onPick, tall = false }: { id: string; label: string; active: boolean; onPick: (id: string) => void; tall?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={() => onPick(id)}
      className={`${tall ? 'h-12' : 'h-8'} rounded-md ring-offset-2 ring-offset-surface transition-[box-shadow] duration-(--dur-fast) ${active ? 'ring-2 ring-accent' : 'hover:ring-1 hover:ring-line-strong'}`}
      style={backgroundStyle(id).style}
    />
  )
}
