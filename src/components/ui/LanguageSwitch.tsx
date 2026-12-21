import { LANGS, setLang, useLang, useT } from '../../i18n'

/** Two-option language toggle (pt-BR / English). */
export function LanguageSwitch({ className = '' }: { className?: string }) {
  const lang = useLang()
  const t = useT()
  return (
    <div role="group" aria-label={t.common.language} className={`inline-flex rounded-lg border border-line p-0.5 ${className}`}>
      {LANGS.map((l) => (
        <button
          key={l.code}
          type="button"
          lang={l.code}
          aria-pressed={lang === l.code}
          onClick={() => setLang(l.code)}
          className={`h-7 rounded-md px-2.5 text-xs font-medium transition-colors ${
            lang === l.code ? 'bg-hover text-fg' : 'text-muted hover:text-fg'
          }`}
        >
          {l.label}
        </button>
      ))}
    </div>
  )
}
