import { useT } from '../../i18n'
import { setMotionPref, useMotionPref, type MotionPref } from '../../hooks/useMotionPref'

/** Two-option animation toggle (always / follow the system), same look as LanguageSwitch. */
export function MotionSwitch({ className = '' }: { className?: string }) {
  const pref = useMotionPref()
  const t = useT()
  const options: { value: MotionPref; label: string }[] = [
    { value: 'always', label: t.common.motionAlways },
    { value: 'system', label: t.common.motionSystem },
  ]
  return (
    <div role="group" aria-label={t.common.animations} className={`inline-flex rounded-lg border border-line p-0.5 ${className}`}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={pref === o.value}
          onClick={() => setMotionPref(o.value)}
          className={`h-7 rounded-md px-2.5 text-xs font-medium transition-colors ${
            pref === o.value ? 'bg-hover text-fg' : 'text-muted hover:text-fg'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
