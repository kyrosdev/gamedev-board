import { useT } from '../i18n'

export function ConfigMissing() {
  const t = useT().configMissing
  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <div className="max-w-md rounded-xl border border-line bg-surface p-6 shadow-tile">
        <h1 className="text-lg font-semibold">{t.title}</h1>
        <p className="mt-2 text-sm text-muted">
          {t.before} <code className="rounded bg-hover px-1">VITE_SUPABASE_URL</code> {t.and}{' '}
          <code className="rounded bg-hover px-1">VITE_SUPABASE_PUBLISHABLE_KEY</code> {t.inFile}{' '}
          <code className="rounded bg-hover px-1">.env.local</code> {t.after}
        </p>
        <p className="mt-3 text-sm text-muted">{t.readme}</p>
      </div>
    </div>
  )
}
