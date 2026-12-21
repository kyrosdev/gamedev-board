import { useEffect, useRef, useState } from 'react'
import { useQueryClient, type QueryKey } from '@tanstack/react-query'
import { subscribeTopic, type PresenceUser } from '../lib/live'
import { useAuth } from './auth-context'

export type { PresenceUser }

/**
 * Refetches `keys` whenever the topic reports a change, so other people's
 * edits appear without a reload. Bursts of events become one refetch, and
 * the refetch waits while this tab still has writes in flight (so optimistic
 * state is not briefly replaced by older server state).
 */
export function useLiveTopic(topic: string | null, keys: QueryKey[], withPresence = false): PresenceUser[] {
  const qc = useQueryClient()
  const { profile } = useAuth()
  const [present, setPresent] = useState<PresenceUser[]>([])
  const keysRef = useRef(keys)
  useEffect(() => {
    keysRef.current = keys
  })

  const meKey =
    withPresence && profile
      ? JSON.stringify({ user_id: profile.id, name: profile.display_name, color: profile.avatar_color })
      : ''

  const signedIn = !!profile
  useEffect(() => {
    if (!topic || !signedIn) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const refetch = () => {
      clearTimeout(timer)
      const run = () => {
        if (qc.isMutating() > 0) {
          timer = setTimeout(run, 400)
          return
        }
        for (const key of keysRef.current) qc.invalidateQueries({ queryKey: key })
      }
      timer = setTimeout(run, 250)
    }
    const unsubscribe = subscribeTopic(
      topic,
      { onChange: refetch, onPresence: meKey ? setPresent : undefined },
      meKey ? (JSON.parse(meKey) as PresenceUser) : undefined,
    )
    return () => {
      clearTimeout(timer)
      unsubscribe()
      setPresent([])
    }
  }, [topic, meKey, qc, signedIn])

  return present
}

/**
 * Same as useLiveTopic for several topics at once (a list that changes, so
 * it cannot be one hook call per topic). One debounced refetch of `keys`
 * for events from any of them. No presence.
 */
export function useLiveTopics(topics: string[], keys: QueryKey[]): void {
  const qc = useQueryClient()
  const { profile } = useAuth()
  const keysRef = useRef(keys)
  useEffect(() => {
    keysRef.current = keys
  })
  const signedIn = !!profile
  const joined = [...new Set(topics)].sort().join('\n')

  useEffect(() => {
    if (!joined || !signedIn) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const refetch = () => {
      clearTimeout(timer)
      const run = () => {
        if (qc.isMutating() > 0) {
          timer = setTimeout(run, 400)
          return
        }
        for (const key of keysRef.current) qc.invalidateQueries({ queryKey: key })
      }
      timer = setTimeout(run, 250)
    }
    const unsubscribers = joined.split('\n').map((t) => subscribeTopic(t, { onChange: refetch }))
    return () => {
      clearTimeout(timer)
      unsubscribers.forEach((u) => u())
    }
  }, [joined, qc, signedIn])
}
