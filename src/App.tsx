import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { HashRouter, Navigate, Route, Routes } from 'react-router'
import { Toaster } from 'sonner'
import { Tooltip } from 'radix-ui'
import { AuthProvider } from './hooks/AuthProvider'
import { useAuth } from './hooks/auth-context'
import { useTheme } from './hooks/useTheme'
import { supabaseConfigured } from './lib/supabase'
import { toastError } from './lib/errors'
import { FullPageSpinner } from './components/ui/States'
import { ErrorBoundary } from './components/ui/ErrorBoundary'
import { AppShell } from './shell/AppShell'
import { ConfigMissing } from './pages/ConfigMissing'
import { LoginPage } from './pages/LoginPage'
import { HomePage } from './pages/HomePage'
import { WorkspacePage } from './pages/WorkspacePage'
import { MembersPage } from './pages/MembersPage'
import { WorkspaceSettingsPage } from './pages/WorkspaceSettingsPage'
import { UpdatesPage } from './pages/UpdatesPage'
import { ReleasePage } from './pages/ReleasePage'
import { MyTasksPage } from './pages/MyTasksPage'
import { ProfilePage } from './pages/ProfilePage'
import { AdminPage } from './pages/AdminPage'
import { DisabledPage } from './pages/DisabledPage'
import { BoardPage } from './board/BoardPage'
import { CompleteCardHost } from './card/completeCard'
import { useLang } from './i18n'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true },
  },
  // Failed mutations show a toast (optimistic changes roll back in the hooks),
  // unless the form shows the error itself (meta.inlineErrors).
  mutationCache: new MutationCache({
    onError: (err, _vars, _result, mutation) => {
      if (!mutation.meta?.inlineErrors) toastError(err)
    },
  }),
})

export function App() {
  const [theme] = useTheme()
  // Switching language remounts the screens so every string and date updates.
  const lang = useLang()
  if (!supabaseConfigured) return <ConfigMissing />
  return (
    <QueryClientProvider client={queryClient}>
      <Tooltip.Provider delayDuration={400}>
        <HashRouter key={lang}>
          <ErrorBoundary>
            <AuthProvider>
              <AppRoutes />
            </AuthProvider>
          </ErrorBoundary>
        </HashRouter>
      </Tooltip.Provider>
      {/* A modal sets pointer-events: none on body; toasts stay clickable (see keepOpenOnToast). */}
      <Toaster theme={theme} position="bottom-right" closeButton style={{ pointerEvents: 'auto' }} toastOptions={{ className: 'text-sm' }} />
    </QueryClientProvider>
  )
}

function AppRoutes() {
  const { loading, session, profile } = useAuth()
  if (loading) return <FullPageSpinner />
  if (!session) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  }
  if (profile?.disabled) return <DisabledPage />
  return (
    <>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route path="/w/:wsId" element={<WorkspacePage />} />
          <Route path="/w/:wsId/members" element={<MembersPage />} />
          <Route path="/w/:wsId/settings" element={<WorkspaceSettingsPage />} />
          <Route path="/w/:wsId/updates" element={<UpdatesPage />} />
          <Route path="/w/:wsId/updates/:releaseId" element={<ReleasePage />} />
          <Route path="/me" element={<MyTasksPage />} />
          <Route path="/b/:boardId" element={<BoardPage />} />
          <Route path="/b/:boardId/c/:cardId" element={<BoardPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/admin" element={profile?.is_admin ? <AdminPage /> : <Navigate to="/" replace />} />
        </Route>
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {/* One-click "Concluir" dialog, callable from any page (card/completeCard.tsx). */}
      <CompleteCardHost />
    </>
  )
}
