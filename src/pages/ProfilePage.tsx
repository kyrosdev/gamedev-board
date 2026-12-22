import { useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { ColorPicker } from '../components/ui/ColorPicker'
import { inputClass, labelClass } from '../components/ui/fields'
import { useT } from '../i18n'
import { useAuth } from '../hooks/auth-context'
import { IMAGE_TYPES, removeImages, resizeImage, uploadImage } from '../lib/images'
import { AVATAR_SWATCHES, type AvatarColor } from '../lib/palette'
import { sb, unwrap } from '../lib/supabase'
import type { Profile } from '../lib/types'

export function ProfilePage() {
  const t = useT()
  const { profile } = useAuth()
  if (!profile) return null
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      {/* Same outer frame as the other pages, so the title does not jump; the form stays narrow. */}
      <div className="max-w-xl space-y-8">
        <h1 className="text-xl font-semibold">{t.profile.title}</h1>
        <PhotoCard profile={profile} />
        <ProfileForm key={profile.id + profile.display_name + profile.avatar_color} profile={profile} />
        <PasswordForm />
      </div>
    </div>
  )
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="mb-4 text-[15px] font-semibold">{title}</h2>
      {children}
    </section>
  )
}

const MAX_RAW_BYTES = 10 * 1024 * 1024
const MAX_PHOTO_BYTES = 2 * 1024 * 1024

// One 256 px WebP serves every size (the UI shows it at 22 to 64 px).
function PhotoCard({ profile }: { profile: Profile }) {
  const t = useT()
  const qc = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['profile'] })
    qc.invalidateQueries({ queryKey: ['ws'] })
    qc.invalidateQueries({ queryKey: ['admin'] })
    qc.invalidateQueries({ queryKey: ['directory'] })
    qc.invalidateQueries({ queryKey: ['b'] })
  }

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const blob = await resizeImage(file, { max: 256, square: true })
      if (blob.size > MAX_PHOTO_BYTES) throw new Error(t.profile.photoTooBig)
      const old = profile.avatar_path
      const path = await uploadImage('avatars', profile.id, blob)
      const { error } = await sb().from('profiles').update({ avatar_path: path }).eq('id', profile.id)
      if (error) {
        await removeImages('avatars', [path])
        throw error
      }
      await removeImages('avatars', [old])
    },
    onSuccess: () => {
      toast.success(t.profile.photoUpdated)
      refresh()
    },
    onError: (e) => toast.error(e.message === t.profile.photoTooBig ? e.message : t.profile.photoFailed),
  })

  const remove = useMutation({
    mutationFn: async () => {
      const old = profile.avatar_path
      unwrap(await sb().from('profiles').update({ avatar_path: null }).eq('id', profile.id))
      await removeImages('avatars', [old])
    },
    onSuccess: () => {
      toast.success(t.profile.photoRemoved)
      refresh()
    },
    onError: () => toast.error(t.profile.photoFailed),
  })

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!IMAGE_TYPES.includes(file.type)) return void toast.error(t.profile.photoType)
    if (file.size > MAX_RAW_BYTES) return void toast.error(t.profile.photoTooLarge)
    upload.mutate(file)
  }

  const busy = upload.isPending || remove.isPending
  return (
    <Card title={t.profile.photo}>
      <div className="flex items-center gap-4">
        <Avatar name={profile.display_name} color={profile.avatar_color} path={profile.avatar_path} size={64} />
        <div className="flex flex-wrap gap-2">
          <input ref={input} type="file" accept={IMAGE_TYPES.join(',')} className="hidden" onChange={onPick} />
          <Button disabled={busy} onClick={() => input.current?.click()}>
            {t.profile.uploadPhoto}
          </Button>
          {profile.avatar_path ? (
            <Button disabled={busy} onClick={() => remove.mutate()}>
              {t.profile.removePhoto}
            </Button>
          ) : null}
        </div>
      </div>
    </Card>
  )
}

function ProfileForm({ profile }: { profile: Profile }) {
  const t = useT()
  const [name, setName] = useState(profile.display_name)
  const [color, setColor] = useState<string>(profile.avatar_color)
  const qc = useQueryClient()
  const save = useMutation({
    mutationFn: async () =>
      unwrap(await sb().from('profiles').update({ display_name: name.trim(), avatar_color: color }).eq('id', profile.id)),
    onSuccess: () => {
      toast.success(t.profile.saved)
      qc.invalidateQueries({ queryKey: ['profile'] })
      qc.invalidateQueries({ queryKey: ['ws'] })
    },
  })
  const dirty = name.trim() !== profile.display_name || color !== profile.avatar_color

  return (
    <Card title={t.profile.details}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim()) save.mutate()
        }}
      >
        <div className="mb-5 flex items-center gap-4">
          <Avatar name={name.trim() || profile.display_name} color={color} path={profile.avatar_path} size={52} />
          <p className="text-[13px] font-medium text-muted">{t.profile.color}</p>
        </div>
        <div className="mb-5">
          <ColorPicker
            value={color}
            onChange={(v) => v && setColor(v)}
            swatches={AVATAR_SWATCHES.map((sw) => ({ ...sw, name: t.profile.avatarColors[sw.key as AvatarColor] }))}
          />
        </div>
        <label className={labelClass} htmlFor="pf-name">
          {t.account.displayName}
        </label>
        <input id="pf-name" className={inputClass} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <p className={labelClass}>{t.account.username}</p>
            <p className="flex h-9 items-center rounded-lg bg-hover px-3 text-sm text-muted">@{profile.username}</p>
          </div>
          <div>
            <p className={labelClass}>{t.profile.discordLinked}</p>
            <p className="flex h-9 items-center rounded-lg bg-hover px-3 text-sm text-muted tabular-nums">{profile.discord_id ?? t.profile.none}</p>
          </div>
        </div>
        <p className="mt-2 text-xs text-faint">{t.profile.adminOnlyNote}</p>
        <Button type="submit" variant="primary" className="mt-5" disabled={!dirty || !name.trim() || save.isPending}>
          {t.common.save}
        </Button>
      </form>
    </Card>
  )
}

function PasswordForm() {
  const t = useT()
  const { session } = useAuth()
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [currentError, setCurrentError] = useState<string | null>(null)

  const change = useMutation({
    mutationFn: async () => {
      const email = session?.user.email
      if (!email) throw new Error(t.profile.passwordFailed)
      // Verify the current password first. This returns a session for the same
      // user, so AuthProvider only re-sets an equal session (no state reset).
      const check = await sb().auth.signInWithPassword({ email, password: current })
      if (check.error) {
        if (check.error.code === 'invalid_credentials' || /invalid login credentials/i.test(check.error.message)) {
          setCurrentError(t.profile.wrongCurrentPassword)
          return false
        }
        throw check.error
      }
      const { error: e } = await sb().auth.updateUser({ password, current_password: current })
      if (e) throw e
      return true
    },
    onSuccess: (done) => {
      if (!done) return
      toast.success(t.profile.passwordChanged)
      setCurrent('')
      setPassword('')
      setConfirm('')
    },
    onError: (e: Error & { code?: string }) => {
      if (e.code === 'same_password') setError(t.profile.passwordSame)
      else if (e.code === 'weak_password') setError(t.profile.passwordWeak)
      else if (e.code === 'over_request_rate_limit') setError(t.profile.passwordRateLimited)
      else if (e.code === 'invalid_credentials' || /current password/i.test(e.message)) setCurrentError(t.profile.wrongCurrentPassword)
      else setError(t.profile.passwordFailed)
    },
  })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setCurrentError(null)
    if (!current) return setCurrentError(t.profile.currentPasswordRequired)
    if (password.length < 6) return setError(t.errors.passwordShort)
    if (password !== confirm) return setError(t.profile.passwordMismatch)
    change.mutate()
  }

  return (
    <Card title={t.profile.changePasswordTitle}>
      <form onSubmit={submit} noValidate>
        <label className={labelClass} htmlFor="pw-current">
          {t.profile.currentPassword}
        </label>
        <input
          id="pw-current"
          type="password"
          autoComplete="current-password"
          aria-invalid={!!currentError}
          aria-describedby={currentError ? 'pw-current-error' : undefined}
          className={`${inputClass} ${currentError ? 'border-danger focus:border-danger' : ''}`}
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
        />
        {currentError ? (
          <p id="pw-current-error" className="mt-1 text-xs text-danger" role="alert">
            {currentError}
          </p>
        ) : null}
        <label className={`${labelClass} mt-4`} htmlFor="pw-new">
          {t.profile.newPassword}
        </label>
        <input id="pw-new" type="password" autoComplete="new-password" className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} />
        <label className={`${labelClass} mt-4`} htmlFor="pw-confirm">
          {t.profile.repeatPassword}
        </label>
        <input id="pw-confirm" type="password" autoComplete="new-password" className={inputClass} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        {error ? (
          <p className="mt-3 text-sm text-danger" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="submit" variant="primary" className="mt-5" disabled={!current || !password || change.isPending}>
          {t.profile.changePassword}
        </Button>
      </form>
    </Card>
  )
}
