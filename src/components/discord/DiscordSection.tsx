import { useState } from 'react'
import { Check, CircleAlert, CircleCheck, Send, Unplug } from 'lucide-react'
import { toast } from 'sonner'
import {
  DISCORD_EVENTS,
  DISCORD_WEBHOOK_RE,
  discordErrorMessage,
  useDiscordSettings,
  useRemoveDiscordWebhook,
  useSaveDiscordSettings,
  useTestDiscordWebhook,
  type DiscordEvent,
  type DiscordSettings,
  type DiscordTestResult,
} from '../../api/discord'
import { useT } from '../../i18n'
import { Button } from '../ui/Button'
import { Confirm } from '../ui/Confirm'
import { Skeleton } from '../ui/States'
import { inputClass, labelClass } from '../ui/fields'

/** Workspace settings: Discord alerts by webhook. Render only for people who manage the workspace. */
export function DiscordSection({ workspaceId }: { workspaceId: string }) {
  const t = useT().discord
  const settings = useDiscordSettings(workspaceId, true)
  const data = settings.data

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium">{t.title}</h2>
        {data ? (
          data.connected ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
              <CircleCheck size={14} /> {t.connected(data.url_hint ?? '')}
            </span>
          ) : (
            <span className="text-xs text-faint">{t.notConnected}</span>
          )
        ) : null}
      </div>
      <p className="mb-4 text-sm text-muted">{t.intro}</p>
      {settings.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : settings.isError ? (
        <p className="text-sm text-danger">{discordErrorMessage(settings.error)}</p>
      ) : (
        // Remount after each save so the form starts from what the server has.
        <DiscordForm
          key={`${settings.data.connected}:${settings.data.url_hint}:${settings.data.events.join(',')}`}
          workspaceId={workspaceId}
          settings={settings.data}
        />
      )}
    </section>
  )
}

function DiscordForm({ workspaceId, settings }: { workspaceId: string; settings: DiscordSettings }) {
  const t = useT().discord
  const save = useSaveDiscordSettings(workspaceId)
  const remove = useRemoveDiscordWebhook(workspaceId)
  const test = useTestDiscordWebhook(workspaceId)
  const [url, setUrl] = useState('')
  const [events, setEvents] = useState<Set<DiscordEvent>>(() => new Set(settings.events))
  const [result, setResult] = useState<DiscordTestResult | null>(null)

  const trimmed = url.trim()
  const eventsChanged =
    events.size !== settings.events.length || settings.events.some((e) => !events.has(e))
  const dirty = trimmed !== '' || eventsChanged
  const canSave = dirty && (settings.connected || trimmed !== '') && !save.isPending

  const toggle = (e: DiscordEvent, on: boolean) =>
    setEvents((prev) => {
      const next = new Set(prev)
      if (on) next.add(e)
      else next.delete(e)
      return next
    })

  const submit = () => {
    if (!canSave) return
    if (trimmed && !DISCORD_WEBHOOK_RE.test(trimmed)) return void toast.error(t.urlInvalid)
    save.mutate(
      { url: trimmed || null, events: DISCORD_EVENTS.filter((e) => events.has(e)) },
      {
        onSuccess: () => {
          // The form only remounts when the hint or events change: clear it here too.
          setUrl('')
          toast.success(t.saved)
        },
        onError: (err) => toast.error(discordErrorMessage(err)),
      },
    )
  }

  const runTest = () => {
    setResult(null)
    test.mutate(undefined, {
      onSuccess: setResult,
      onError: (err) => toast.error(discordErrorMessage(err)),
    })
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      {!settings.connected ? (
        <div className="mb-4 rounded-lg bg-well p-3">
          <p className="mb-1.5 text-[13px] font-medium">{t.stepsTitle}</p>
          <ol className="list-decimal space-y-0.5 pl-5 text-sm text-muted">
            {t.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      ) : null}

      <label className={labelClass} htmlFor={`discord-url-${workspaceId}`}>
        {t.urlLabel}
      </label>
      <input
        id={`discord-url-${workspaceId}`}
        type="text"
        autoComplete="off"
        spellCheck={false}
        className={inputClass}
        placeholder={settings.connected ? t.urlReplace : t.urlPlaceholder}
        value={url}
        onChange={(e) => setUrl(e.target.value)}
      />

      <fieldset className="mt-5">
        <legend className={labelClass}>{t.eventsLabel}</legend>
        <div className="grid gap-1 sm:grid-cols-2">
          {DISCORD_EVENTS.map((e) => {
            const on = events.has(e)
            return (
              <label key={e} className="flex cursor-pointer items-center gap-2 rounded-lg px-1 py-1 text-sm hover:bg-hover">
                <input type="checkbox" checked={on} onChange={(ev) => toggle(e, ev.target.checked)} className="peer sr-only" />
                <span
                  aria-hidden
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-[background-color,border-color] duration-(--dur-fast) peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-1 peer-focus-visible:ring-offset-surface ${on ? 'border-accent bg-accent text-white' : 'border-line-strong bg-surface'}`}
                >
                  {on ? <Check size={12} strokeWidth={3} /> : null}
                </span>
                {t.events[e]}
              </label>
            )
          })}
        </div>
      </fieldset>
      <p className="mt-2 text-xs text-faint">{t.mentionsNote}</p>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" disabled={!canSave}>
          {t.save}
        </Button>
        {settings.connected ? (
          <>
            <Button onClick={runTest} disabled={test.isPending || trimmed !== ''}>
              <Send size={16} /> {test.isPending ? t.testing : t.test}
            </Button>
            <Confirm
              trigger={
                <Button variant="ghost" className="sm:ml-auto" disabled={remove.isPending}>
                  <Unplug size={16} /> {t.disconnect}
                </Button>
              }
              title={t.disconnectTitle}
              description={t.disconnectText}
              confirmLabel={t.disconnect}
              onConfirm={() =>
                remove.mutate(undefined, {
                  onSuccess: () => toast.success(t.disconnected),
                  onError: (err) => toast.error(discordErrorMessage(err)),
                })
              }
            />
          </>
        ) : null}
      </div>
      {/* Visible text: a disabled Button has no pointer events, so a title would never show. */}
      {settings.connected && trimmed !== '' ? <p className="mt-2 text-xs text-faint">{t.testNeedsSave}</p> : null}
      {result ? <TestResult result={result} /> : null}
    </form>
  )
}

function TestResult({ result }: { result: DiscordTestResult }) {
  const t = useT().discord
  const ok = result.kind === 'ok'
  const text =
    result.kind === 'ok'
      ? t.testOk
      : result.kind === 'refused'
        ? t.testRefused(result.status)
        : result.kind === 'unreachable'
          ? t.testUnreachable
          : t.testPending
  return (
    <p role="status" className={`mt-3 flex items-start gap-1.5 text-sm ${ok ? 'text-success' : result.kind === 'pending' ? 'text-muted' : 'text-danger'}`}>
      {ok ? <CircleCheck size={16} className="mt-0.5 shrink-0" /> : <CircleAlert size={16} className="mt-0.5 shrink-0" />}
      {text}
    </p>
  )
}
