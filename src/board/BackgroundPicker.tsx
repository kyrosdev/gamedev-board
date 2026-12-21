import { useRef, useState, type ChangeEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ImageUp, LoaderCircle } from 'lucide-react'
import { toast } from 'sonner'
import { useUpdateBoard } from '../api/workspaces'
import { Button } from '../components/ui/Button'
import { ColorPicker } from '../components/ui/ColorPicker'
import { Modal } from '../components/ui/Modal'
import { tr, useT } from '../i18n'
import { BOARD_PRESETS, backgroundStyle } from '../lib/backgrounds'
import { qk } from '../lib/keys'
import { fitBackground, IMAGE_TYPES, removeImages, resizeImage, uploadImage, useSignedUrl } from '../lib/images'
import { BOARD_BACKGROUND_KEYS, BOARD_BACKGROUNDS } from '../lib/palette'
import type { Board } from '../lib/types'

type Tab = 'scenes' | 'colors' | 'upload'

export const MAX_RAW_BYTES = 20 * 1024 * 1024
/** The "backgrounds" bucket limit. */
const PRESET_IDS = new Set(BOARD_PRESETS.map((p) => p.id))

interface BackgroundPickerProps {
  board: Board
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function BackgroundPicker({ board, open, onOpenChange }: BackgroundPickerProps) {
  const t = useT()
  const tp = t.backgroundPicker
  const qc = useQueryClient()
  const update = useUpdateBoard()
  const [tab, setTab] = useState<Tab>(() =>
    board.background_path ? 'upload' : PRESET_IDS.has(board.background) || !board.background ? 'scenes' : 'colors',
  )
  const inputRef = useRef<HTMLInputElement>(null)

  // The row as it is now (optimistic updates included), not as it was when a
  // slow upload started: the files to remove come from it.
  const current = () => qc.getQueryData<Board>(qk.boardRow(board.id)) ?? board

  /** Preset or color: drops the uploaded image (and its files) if there was one. */
  const apply = (background: string) => {
    const cur = current()
    if (background === cur.background && !cur.background_path) return
    const old = [cur.background_path, cur.background_thumb_path]
    // Promise chain, not mutate callbacks: cleanup still runs if the header unmounts.
    update
      .mutateAsync({ board: cur, patch: { background, background_path: null, background_thumb_path: null } })
      .then(() => removeImages('backgrounds', old))
      // Failures already show a toast (mutation cache).
      .catch(() => undefined)
  }

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const full = await fitBackground(file)
      const thumb = await resizeImage(file, { max: 400 })
      // Must match `<workspace uuid>/boards/<file>`; a trigger checks the workspace.
      const folder = `${board.workspace_id}/boards`
      const path = await uploadImage('backgrounds', folder, full)
      let thumbPath: string
      try {
        thumbPath = await uploadImage('backgrounds', folder, thumb, '-thumb')
      } catch (e) {
        await removeImages('backgrounds', [path])
        throw e
      }
      const cur = current()
      const old = [cur.background_path, cur.background_thumb_path]
      try {
        await update.mutateAsync({ board: cur, patch: { background_path: path, background_thumb_path: thumbPath } })
      } catch {
        // The update already showed its error; drop the files nobody points to.
        await removeImages('backgrounds', [path, thumbPath])
        return false
      }
      await removeImages('backgrounds', old)
      return true
    },
    onSuccess: (ok) => {
      if (ok) toast.success(tr().backgroundPicker.updated)
    },
  })

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!IMAGE_TYPES.includes(file.type)) return void toast.error(tp.badType)
    if (file.size > MAX_RAW_BYTES) return void toast.error(tp.tooLarge)
    upload.mutate(file)
  }

  const busy = upload.isPending
  const colorValue = board.background_path || PRESET_IDS.has(board.background) ? null : board.background
  const swatches = BOARD_BACKGROUND_KEYS.map((k) => ({ key: k, color: BOARD_BACKGROUNDS[k].color, name: t.backgrounds[k] }))
  const tabs: { key: Tab; label: string }[] = [
    { key: 'scenes', label: tp.scenes },
    { key: 'colors', label: tp.colors },
    { key: 'upload', label: tp.upload },
  ]

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t.boardHeader.background} className="max-w-md">
      <div className="mb-4 grid grid-cols-3 gap-1 rounded-lg bg-hover p-1" role="tablist">
        {tabs.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`h-8 rounded-md text-sm font-medium transition-[background-color,color] duration-150 ${tab === key ? 'bg-surface text-fg shadow-tile' : 'text-muted hover:text-fg'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'scenes' ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {BOARD_PRESETS.map((p) => {
            const selected = !board.background_path && board.background === p.id
            const name = t.backgrounds[p.id as keyof typeof t.backgrounds] ?? p.id
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={selected}
                aria-label={name}
                title={name}
                onClick={() => apply(p.id)}
                className={`aspect-video rounded-lg ring-offset-2 ring-offset-surface transition-[opacity,scale] duration-150 hover:opacity-90 active:scale-[0.98] ${selected ? 'ring-2 ring-accent' : ''}`}
                style={backgroundStyle(p.id).style}
              />
            )
          })}
        </div>
      ) : tab === 'colors' ? (
        <ColorPicker value={colorValue} onChange={(v) => v && apply(v)} swatches={swatches} />
      ) : (
        <div className="flex flex-col gap-3">
          {board.background_thumb_path ? <CurrentImage path={board.background_thumb_path} label={tp.current} /> : null}
          <input ref={inputRef} type="file" accept={IMAGE_TYPES.join(',')} className="sr-only" tabIndex={-1} onChange={onPick} />
          <Button onClick={() => inputRef.current?.click()} disabled={busy} className="w-full">
            {busy ? <LoaderCircle size={16} className="animate-spin" /> : <ImageUp size={16} />}
            {busy ? tp.uploading : board.background_path ? tp.replace : tp.choose}
          </Button>
          <p className="text-center text-xs text-faint">{tp.hint}</p>
        </div>
      )}
    </Modal>
  )
}

function CurrentImage({ path, label }: { path: string; label: string }) {
  const url = useSignedUrl(path, 'backgrounds')
  return (
    <figure>
      <div className="aspect-video overflow-hidden rounded-lg bg-hover">
        {url.data ? <img src={url.data} alt="" className="h-full w-full object-cover" draggable={false} /> : null}
      </div>
      <figcaption className="mt-1 text-xs text-faint">{label}</figcaption>
    </figure>
  )
}
