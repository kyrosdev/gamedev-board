import { Modal } from '../components/ui/Modal'
import { useT } from '../i18n'

export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const all = useT()
  const t = all.shortcuts
  const f = all.releaseFocus
  // Each entry: the keys pressed one after the other, and what they do.
  const SHORTCUTS: [string[], string][] = [
    [['/'], t.search],
    [['n'], t.newCard],
    [['f'], t.filter],
    [['u'], f.shortcutFocus],
    [['q'], f.shortcutMine],
    [['g', 'm'], f.shortcutMyTasks],
    [['g', 'i'], all.notifications.shortcut],
    [['Esc'], t.escape],
    [['Enter'], t.enter],
    [['Ctrl + Enter'], t.ctrlEnter],
    [['?'], t.help],
  ]
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t.title}>
      <dl className="divide-y divide-line">
        {SHORTCUTS.map(([keys, text]) => (
          <div key={keys.join(' ')} className="flex items-center justify-between gap-4 py-2 text-sm">
            <dt className="text-muted">{text}</dt>
            <dd className="flex items-center gap-1">
              {keys.map((key) => (
                <kbd key={key} className="rounded-md border border-line-strong bg-well px-2 py-0.5 font-sans text-xs font-medium whitespace-nowrap">
                  {key}
                </kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </Modal>
  )
}
