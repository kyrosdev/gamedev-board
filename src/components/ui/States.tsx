import type { ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { useT } from '../../i18n'
import { errorMessage } from '../../lib/errors'
import { Button } from './Button'

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`rounded-lg bg-hover ${className}`} aria-hidden />
}

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon?: ReactNode
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {icon ? <div className="mb-3 text-faint">{icon}</div> : null}
      <p className="text-[15px] font-semibold">{title}</p>
      {children ? <div className="mt-1 max-w-sm text-sm text-muted">{children}</div> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const t = useT()
  return (
    <EmptyState
      icon={<AlertTriangle size={28} />}
      title={t.states.loadFailed}
      action={onRetry ? <Button onClick={onRetry}>{t.common.retry}</Button> : undefined}
    >
      {errorMessage(error)}
    </EmptyState>
  )
}

export function FullPageSpinner() {
  const t = useT()
  return (
    <div className="flex h-full items-center justify-center" role="status" aria-label={t.common.loading}>
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-line-strong border-t-accent" />
    </div>
  )
}
