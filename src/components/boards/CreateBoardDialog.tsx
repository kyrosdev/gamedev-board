import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useCreateBoard } from '../../api/workspaces'
import { useT } from '../../i18n'
import { BOARD_BACKGROUND_KEYS } from '../../lib/palette'
import { BOARD_PRESETS, backgroundStyle } from '../../lib/backgrounds'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'
import { inputClass, labelClass } from '../ui/fields'

export function CreateBoardDialog({ wsId, open, onOpenChange }: { wsId: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useT()
  const [name, setName] = useState('')
  const [bg, setBg] = useState<string>('p-night')
  const create = useCreateBoard(wsId)
  const navigate = useNavigate()

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t.createBoard.title}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) return
          create.mutate(
            { name: name.trim(), background: bg },
            {
              onSuccess: (board) => {
                onOpenChange(false)
                setName('')
                navigate(`/b/${board.id}`)
              },
            },
          )
        }}
      >
        <div className="mb-4 overflow-hidden rounded-xl border border-line">
          <div className="h-28 transition-[background-color] duration-(--dur-base)" style={backgroundStyle(bg).style} />
          <div className="flex h-10 items-center px-3 text-sm font-medium">
            <span className="truncate">{name.trim() || t.createBoard.namePlaceholder}</span>
          </div>
        </div>
        <p className={labelClass}>{t.createBoard.background}</p>
        <div className="grid grid-cols-5 gap-2">
          {BOARD_PRESETS.map((p) => (
            <Swatch key={p.id} id={p.id} label={t.backgrounds[p.id as keyof typeof t.backgrounds]} active={bg === p.id} onPick={setBg} tall />
          ))}
        </div>
        <div className="mt-2 grid grid-cols-8 gap-2">
          {BOARD_BACKGROUND_KEYS.map((k) => (
            <Swatch key={k} id={k} label={t.backgrounds[k]} active={bg === k} onPick={setBg} />
          ))}
        </div>
        <label className={`${labelClass} mt-4`} htmlFor="board-name">
          {t.createBoard.name}
        </label>
        <input id="board-name" autoFocus className={inputClass} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t.common.cancel}
          </Button>
          <Button type="submit" variant="primary" disabled={!name.trim() || create.isPending}>
            {t.createBoard.submit}
          </Button>
        </div>
      </form>
    </Modal>
  )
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
