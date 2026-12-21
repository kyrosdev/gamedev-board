import type { RealtimeChannel } from '@supabase/supabase-js'
import { sb } from './supabase'

// Live updates over private Realtime broadcast channels.
//
// Database triggers send a small "change" event to "board:<id>",
// "workspace:<id>" and "user:<id>" for every write (see the storage and
// realtime migration). Listeners refetch what they show.
//
// One channel per topic, shared by every listener and reference counted.
// supabase.channel(topic) returns an existing channel with the same topic,
// so creating and removing channels per component (React StrictMode mounts
// twice) would hand out a channel that is still leaving. Closing waits a
// short grace period and the next open waits for the close to finish.

export interface PresenceUser {
  user_id: string
  name: string
  color: string
}

interface Listener {
  onChange: () => void
  onPresence?: (users: PresenceUser[]) => void
}

interface Entry {
  topic: string
  listeners: Set<Listener>
  presence: PresenceUser | null
  channel: RealtimeChannel | null
  ready: Promise<void>
  closeTimer?: ReturnType<typeof setTimeout>
  retryTimer?: ReturnType<typeof setTimeout>
  retries: number
  joinedOnce: boolean
  present: PresenceUser[]
}

const entries = new Map<string, Entry>()
const closing = new Map<string, Promise<unknown>>()

function notifyChange(entry: Entry) {
  entry.listeners.forEach((l) => l.onChange())
}

async function connect(entry: Entry) {
  const pending = closing.get(entry.topic)
  if (pending) await pending
  const client = sb()
  // Realtime Authorization reads the user's JWT from the socket. supabase-js
  // keeps it current on token refresh; set it before the first join too.
  try {
    await client.realtime.setAuth()
  } catch (e) {
    console.warn('realtime auth failed', e)
    if (entries.get(entry.topic) === entry) scheduleRetry(entry, () => connect(entry))
    return
  }
  // Closed (or closed and reopened as a new entry) while waiting.
  if (entries.get(entry.topic) !== entry) return

  const channel = client.channel(entry.topic, {
    config: { private: true, ...(entry.presence ? { presence: { key: entry.presence.user_id } } : {}) },
  })
  entry.channel = channel
  channel.on('broadcast', { event: 'change' }, () => notifyChange(entry))
  if (entry.presence) {
    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState<PresenceUser>()
      entry.present = Object.values(state)
        .map((metas) => metas[0])
        .filter((m): m is PresenceUser & { presence_ref: string } => !!m?.user_id)
        .map(({ user_id, name, color }) => ({ user_id, name, color }))
      entry.listeners.forEach((l) => l.onPresence?.(entry.present))
    })
  }
  channel.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      entry.retries = 0
      // A re-join after a drop may have missed events: refetch once.
      if (entry.joinedOnce) notifyChange(entry)
      entry.joinedOnce = true
      if (entry.presence) channel.track(entry.presence)
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
      scheduleReconnect(entry, channel)
    }
  })
}

/** Runs `run` after a backoff delay (1 s doubling up to 30 s). */
function scheduleRetry(entry: Entry, run: () => Promise<void>) {
  if (entry.retryTimer) return
  const delay = Math.min(30_000, 1000 * 2 ** entry.retries)
  entry.retries++
  entry.retryTimer = setTimeout(() => {
    entry.retryTimer = undefined
    if (entries.get(entry.topic) !== entry) return
    entry.ready = run().catch((e) => console.warn('realtime reconnect failed', e))
  }, delay)
}

/** Rebuilds a failed channel with a fresh token. */
function scheduleReconnect(entry: Entry, failed: RealtimeChannel) {
  if (entries.get(entry.topic) !== entry || entry.channel !== failed) return
  scheduleRetry(entry, async () => {
    if (entry.channel !== failed) return
    entry.channel = null
    const removal = sb().removeChannel(failed)
    closing.set(entry.topic, removal)
    removal.finally(() => {
      if (closing.get(entry.topic) === removal) closing.delete(entry.topic)
    })
    await connect(entry)
  })
}

/**
 * Listens to a topic until the returned function is called. `presence`
 * (board topics only) also tracks the current user on the channel.
 */
export function subscribeTopic(topic: string, listener: Listener, presence?: PresenceUser): () => void {
  let entry = entries.get(topic)
  if (entry) {
    clearTimeout(entry.closeTimer)
    entry.closeTimer = undefined
    // Name or color changed: update what the others see.
    const p = entry.presence
    if (presence && p && (p.name !== presence.name || p.color !== presence.color)) {
      entry.presence = presence
      if (entry.channel?.state === 'joined') entry.channel.track(presence)
    }
  } else {
    entry = {
      topic,
      listeners: new Set(),
      presence: presence ?? null,
      channel: null,
      ready: Promise.resolve(),
      retries: 0,
      joinedOnce: false,
      present: [],
    }
    entries.set(topic, entry)
    const e = entry
    e.ready = connect(e).catch((err) => console.warn('realtime connect failed', err))
  }
  entry.listeners.add(listener)
  if (entry.present.length) listener.onPresence?.(entry.present)

  const current = entry
  return () => {
    current.listeners.delete(listener)
    if (current.listeners.size > 0) return
    clearTimeout(current.closeTimer)
    current.closeTimer = setTimeout(() => {
      if (current.listeners.size > 0) return
      entries.delete(topic)
      clearTimeout(current.retryTimer)
      const close = current.ready.then(() => (current.channel ? sb().removeChannel(current.channel) : undefined))
      closing.set(topic, close)
      close.finally(() => {
        if (closing.get(topic) === close) closing.delete(topic)
      })
    }, 1500)
  }
}
