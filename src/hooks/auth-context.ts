import { createContext, useContext } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { Profile } from '../lib/types'

export interface AuthState {
  session: Session | null
  /** True until the stored session has been read. */
  loading: boolean
  profile: Profile | null
  userId: string | null
}

export const AuthContext = createContext<AuthState>({ session: null, loading: true, profile: null, userId: null })

export function useAuth(): AuthState {
  return useContext(AuthContext)
}
