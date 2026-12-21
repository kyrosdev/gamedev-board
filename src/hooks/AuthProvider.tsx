import { useEffect, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { toast } from 'sonner'
import { sb, unwrap } from '../lib/supabase'
import { completeDiscordLoginFromUrl } from '../lib/auth'
import { qk } from '../lib/keys'
import type { Profile } from '../lib/types'
import { AuthContext } from './auth-context'

// Once per page load (StrictMode runs effects twice in development; the
// first call already strips ?code from the URL).
let discordLogin: Promise<string | null> | null = null

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [sessionLoaded, setSessionLoaded] = useState(false)
  const [discordDone, setDiscordDone] = useState(false)
  const qc = useQueryClient()

  useEffect(() => {
    const client = sb()
    client.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setSessionLoaded(true)
    })
    // Keep this callback synchronous: supabase-js warns that awaiting other
    // auth calls inside it can deadlock.
    const { data } = client.auth.onAuthStateChange((event, next) => {
      setSession(next)
      setSessionLoaded(true)
      if (event === 'SIGNED_OUT') qc.clear()
    })
    // Finish a Discord login if Discord just redirected here.
    discordLogin ??= completeDiscordLoginFromUrl()
    discordLogin.then((message) => {
      if (message) toast.error(message)
      setDiscordDone(true)
    })
    return () => data.subscription.unsubscribe()
  }, [qc])

  const userId = session?.user.id ?? null
  const profileQuery = useQuery({
    queryKey: qk.profile(userId ?? 'none'),
    enabled: !!userId,
    // Own profile with the admin-only fields (other users cannot read them).
    queryFn: async () => ((unwrap(await sb().rpc('my_profile')) as Profile[])[0] ?? null) as Profile | null,
  })

  return (
    <AuthContext.Provider
      value={{
        session,
        // Wait for the profile too, so pages can rely on it (admin flag etc).
        loading: !sessionLoaded || !discordDone || (!!userId && profileQuery.isPending),
        userId,
        profile: profileQuery.data ?? null,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
