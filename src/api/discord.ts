import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { sb, unwrap } from '../lib/supabase'
import { tr } from '../i18n'
import { errorMessage } from '../lib/errors'

// Discord alerts per workspace (docs/dev-tools-spec.md, section 3). Only the
// workspace owner/admin or a site admin may call these RPCs. The webhook URL
// never comes back from the server: only "connected" and its last 4 characters.

export const DISCORD_EVENTS = ['card_created', 'card_done', 'card_assigned', 'due_soon', 'overdue'] as const
export type DiscordEvent = (typeof DISCORD_EVENTS)[number]

export interface DiscordSettings {
  connected: boolean
  /** Last 4 characters of the saved URL, null when not connected. */
  url_hint: string | null
  events: DiscordEvent[]
}

/** Same rule as set_discord_settings (PTB/Canary hosts and /api/v10/ too; the server stores the discord.com form). */
export const DISCORD_WEBHOOK_RE =
  /^https:\/\/((ptb|canary)\.)?(discord|discordapp)\.com\/api\/(v[0-9]+\/)?webhooks\/[0-9]{5,25}\/[A-Za-z0-9_-]{20,100}$/

// Under ['ws', wsId] so the workspace's live listeners refresh it too.
const discordKey = (wsId: string) => ['ws', wsId, 'discord'] as const

type ServerCode = keyof ReturnType<typeof tr>['discord']['errors']

/** The RPCs raise a code (forbidden, discord_bad_url...): turn it into text. */
export function discordErrorMessage(err: unknown): string {
  const codes = tr().discord.errors
  const msg = (err as { message?: string } | null)?.message?.trim()
  if (msg && msg in codes) return codes[msg as ServerCode]
  return errorMessage(err)
}

export function useDiscordSettings(workspaceId: string, enabled: boolean) {
  return useQuery({
    queryKey: discordKey(workspaceId),
    enabled: enabled && !!workspaceId,
    queryFn: async () => {
      const rows = unwrap(await sb().rpc('get_discord_settings', { p_workspace: workspaceId })) as DiscordSettings[]
      return rows[0] ?? { connected: false, url_hint: null, events: [...DISCORD_EVENTS] }
    },
  })
}

/** url null keeps the saved URL and only changes the events. */
export function useSaveDiscordSettings(workspaceId: string) {
  const qc = useQueryClient()
  return useMutation({
    // The UI shows its own error toast with the mapped text.
    meta: { inlineErrors: true },
    mutationFn: async ({ url, events }: { url: string | null; events: DiscordEvent[] }) =>
      unwrap(await sb().rpc('set_discord_settings', { p_workspace: workspaceId, p_url: url, p_events: events })),
    onSettled: () => qc.invalidateQueries({ queryKey: discordKey(workspaceId) }),
  })
}

export function useRemoveDiscordWebhook(workspaceId: string) {
  const qc = useQueryClient()
  return useMutation({
    // The UI shows its own error toast with the mapped text.
    meta: { inlineErrors: true },
    mutationFn: async () => unwrap(await sb().rpc('remove_discord_webhook', { p_workspace: workspaceId })),
    onSettled: () => qc.invalidateQueries({ queryKey: discordKey(workspaceId) }),
  })
}

export type DiscordTestResult =
  | { kind: 'ok' }
  /** Discord answered with an error status (bad or deleted webhook). */
  | { kind: 'refused'; status: number }
  /** pg_net could not reach Discord (timeout, network). */
  | { kind: 'unreachable' }
  /** No answer yet after the last read. */
  | { kind: 'pending' }

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Sends the test message, waits about 2.5 s, then reads the HTTP status up to 3 times. */
export function useTestDiscordWebhook(workspaceId: string) {
  return useMutation({
    // The UI shows its own error toast with the mapped text.
    meta: { inlineErrors: true },
    mutationFn: async (): Promise<DiscordTestResult> => {
      const request = unwrap(await sb().rpc('test_discord_webhook', { p_workspace: workspaceId })) as number
      for (let attempt = 0; attempt < 3; attempt++) {
        await wait(attempt === 0 ? 2500 : 1500)
        const status = unwrap(
          await sb().rpc('discord_test_result', { p_workspace: workspaceId, p_request: request }),
        ) as number | null
        if (status === null) continue
        if (status >= 200 && status < 300) return { kind: 'ok' }
        return status === 0 ? { kind: 'unreachable' } : { kind: 'refused', status }
      }
      return { kind: 'pending' }
    },
  })
}
