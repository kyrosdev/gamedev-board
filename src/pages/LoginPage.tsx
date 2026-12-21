import { useState, type FormEvent } from 'react'
import { useNeedsSetup, useAdminAction } from '../api/admin'
import { Button } from '../components/ui/Button'
import { LanguageSwitch } from '../components/ui/LanguageSwitch'
import { useT } from '../i18n'
import { inputClass, labelClass } from '../components/ui/fields'
import { Logo } from '../shell/AppShell'
import { discordClientId, normalizeUsername, signInWithUsername, startDiscordLogin, USERNAME_RE } from '../lib/auth'
import { errorMessage } from '../lib/errors'

export function LoginPage() {
  const t = useT()
  const setup = useNeedsSetup()
  const needsSetup = setup.data === true

  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <Logo size={28} />
          <span className="text-lg font-semibold">{t.common.appName}</span>
        </div>
        <div className="rounded-xl border border-line bg-surface p-6 shadow-tile">
          {setup.isPending ? (
            <div className="h-56" aria-busy />
          ) : needsSetup ? (
            <BootstrapForm />
          ) : (
            <SignInForm />
          )}
        </div>
        <p className="mt-4 text-center text-xs text-faint">{t.login.footer}</p>
        <div className="mt-4 flex justify-center">
          <LanguageSwitch />
        </div>
      </div>
    </div>
  )
}

function SignInForm() {
  const t = useT()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await signInWithUsername(username, password)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <h1 className="mb-5 text-base font-semibold">{t.login.title}</h1>
      <label className={labelClass} htmlFor="login-user">
        {t.account.username}
      </label>
      <input
        id="login-user"
        className={inputClass}
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        autoFocus
        value={username}
        onChange={(e) => setUsername(e.target.value)}
      />
      <label className={`${labelClass} mt-4`} htmlFor="login-pass">
        {t.account.password}
      </label>
      <input
        id="login-pass"
        type="password"
        className={inputClass}
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      {error ? (
        <p className="mt-3 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      <Button type="submit" variant="primary" className="mt-5 w-full" disabled={busy || !username.trim() || !password}>
        {busy ? t.login.submitting : t.login.submit}
      </Button>
      {discordClientId ? (
        <>
          <div className="my-4 flex items-center gap-3 text-xs text-faint">
            <span className="h-px flex-1 bg-line" />
            {t.login.or}
            <span className="h-px flex-1 bg-line" />
          </div>
          <Button className="w-full" onClick={startDiscordLogin}>
            <DiscordMark />
            {t.login.discord}
          </Button>
        </>
      ) : null}
    </form>
  )
}

function BootstrapForm() {
  const t = useT()
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const action = useAdminAction(true)
  const u = normalizeUsername(username)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!USERNAME_RE.test(u)) return setError(t.account.usernameRule)
    if (password.length < 6) return setError(t.errors.passwordShort)
    try {
      await action.mutateAsync({ action: 'bootstrap', username: u, display_name: displayName.trim() || u, password })
      await signInWithUsername(u, password)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <h1 className="text-base font-semibold">{t.setup.title}</h1>
      <p className="mt-1 mb-5 text-sm text-muted">
        {t.setup.text}
      </p>
      <label className={labelClass} htmlFor="boot-user">
        {t.account.username}
      </label>
      <input id="boot-user" className={inputClass} autoCapitalize="none" spellCheck={false} autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
      <label className={`${labelClass} mt-4`} htmlFor="boot-name">
        {t.account.displayName}
      </label>
      <input id="boot-name" className={inputClass} maxLength={60} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
      <label className={`${labelClass} mt-4`} htmlFor="boot-pass">
        {t.account.password}
      </label>
      <input id="boot-pass" type="password" className={inputClass} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      {error ? (
        <p className="mt-3 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      <Button type="submit" variant="primary" className="mt-5 w-full" disabled={action.isPending}>
        {action.isPending ? t.setup.submitting : t.setup.submit}
      </Button>
    </form>
  )
}

function DiscordMark() {
  // Simplified Discord glyph, monochrome so it follows the button color.
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden fill="currentColor">
      <path d="M20.3 4.4A19.6 19.6 0 0 0 15.4 3l-.6 1.3a18.2 18.2 0 0 0-5.6 0L8.6 3a19.5 19.5 0 0 0-4.9 1.4C.6 9 0 13.5.3 18a19.7 19.7 0 0 0 6 3l1.3-2.1a12.8 12.8 0 0 1-2-1l.5-.4a14 14 0 0 0 11.8 0l.5.4c-.6.4-1.3.7-2 1l1.3 2.1a19.6 19.6 0 0 0 6-3c.4-5.2-.7-9.7-3.4-13.6ZM8.7 15.3c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.1 1.1 2.1 2.4-.9 2.4-2.1 2.4Zm6.6 0c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.1 1.1 2.1 2.4-.9 2.4-2.1 2.4Z" />
    </svg>
  )
}
