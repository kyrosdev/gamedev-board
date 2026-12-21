import { Button } from '../components/ui/Button'
import { useT } from '../i18n'
import { sb } from '../lib/supabase'

export function DisabledPage() {
  const t = useT().disabled
  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <div className="max-w-sm text-center">
        <h1 className="text-lg font-semibold">{t.title}</h1>
        <p className="mt-2 text-sm text-muted">{t.text}</p>
        <Button className="mt-5" onClick={() => sb().auth.signOut()}>
          {t.signOut}
        </Button>
      </div>
    </div>
  )
}
