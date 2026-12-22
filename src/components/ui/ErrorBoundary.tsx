import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { useT } from '../../i18n'
import { isChunkError, reloadForNewVersion } from '../../lib/chunkReload'
import { errorMessage } from '../../lib/errors'
import { Button } from './Button'
import { EmptyState } from './States'

interface Props {
  children: ReactNode
}

interface State {
  error: unknown
  reloading: boolean
}

/**
 * Catches a render error so one broken screen does not blank the whole site.
 * A missing build file (old tab after a deploy) reloads into the new version.
 * Give it a `key` that changes on navigation so another page renders again.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, reloading: false }

  static getDerivedStateFromError(error: unknown): State {
    return { error, reloading: isChunkError(error) }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('Screen crashed:', error, info.componentStack)
    if (isChunkError(error) && !reloadForNewVersion()) this.setState({ reloading: false })
  }

  render() {
    if (this.state.error === null) return this.props.children
    return <CrashScreen error={this.state.error} reloading={this.state.reloading} />
  }
}

function CrashScreen({ error, reloading }: { error: unknown; reloading: boolean }) {
  const t = useT()
  if (reloading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center gap-3 text-sm text-muted" role="status">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-line-strong border-t-accent" />
        {t.states.updating}
      </div>
    )
  }
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <EmptyState
        icon={<AlertTriangle size={28} />}
        title={t.states.crashed}
        action={
          <Button onClick={() => window.location.reload()}>
            <RefreshCw size={16} /> {t.states.reload}
          </Button>
        }
      >
        {isChunkError(error) ? (
          <p>{t.states.newVersion}</p>
        ) : (
          <>
            <p>{t.states.crashedBody}</p>
            <p className="mt-2 font-mono text-xs break-words text-faint">{errorMessage(error)}</p>
          </>
        )}
      </EmptyState>
    </div>
  )
}
