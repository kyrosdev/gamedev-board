import { useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ImagePlus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useDeleteWorkspace, useMyWorkspaces, useUpdateWorkspace, useWorkspace, type WorkspacePatch } from '../api/workspaces'
import { Button } from '../components/ui/Button'
import { ColorPicker } from '../components/ui/ColorPicker'
import { Modal } from '../components/ui/Modal'
import { EmptyState, ErrorState, Skeleton } from '../components/ui/States'
import { inputClass, labelClass } from '../components/ui/fields'
import { WorkspaceIcon } from '../components/workspaces/WorkspaceIcon'
import { useAuth } from '../hooks/auth-context'
import { DiscordSection } from '../components/discord/DiscordSection'
import { TemplatesSection } from '../components/templates/TemplatesSection'
import { useLiveTopic } from '../hooks/useLiveTopic'
import { useT } from '../i18n'
import { errorMessage } from '../lib/errors'
import { fitBackground, IMAGE_TYPES, removeImages, resizeImage, uploadImage } from '../lib/images'
import { qk } from '../lib/keys'
import { AVATAR_SWATCHES } from '../lib/palette'
import type { Workspace } from '../lib/types'
import { canEditWorkspace, canManageWorkspace } from '../lib/roles'
import { WorkspaceHeader } from './WorkspaceHeader'

const RAW_LIMIT = 20 * 1024 * 1024

export function WorkspaceSettingsPage() {
  const t = useT()
  const { wsId = '' } = useParams()
  const { profile } = useAuth()
  const ws = useWorkspace(wsId)
  const mine = useMyWorkspaces()
  useLiveTopic(wsId ? `workspace:${wsId}` : null, [qk.workspaces, qk.workspace(wsId)])

  if (ws.isPending) return <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6"><Skeleton className="h-10 w-64" /></div>
  if (ws.isError) return <ErrorState error={ws.error} onRetry={() => ws.refetch()} />
  if (!ws.data) {
    return (
      <EmptyState title={t.workspace.notFound} action={<Link to="/"><Button>{t.workspace.goHome}</Button></Link>}>
        {t.workspace.notFoundText}
      </EmptyState>
    )
  }
  const myWs = mine.data?.find((w) => w.id === wsId)
  const canManage = canManageWorkspace(myWs, !!profile?.is_admin)
  // Same source as canManage: both stay hidden until the role is known.
  const canEdit = canEditWorkspace(myWs)
  // The "only admins" note covers the whole page, so it shows only when nothing below is editable.
  const readOnly = !canManage && !canEdit && !mine.isPending

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <WorkspaceHeader ws={ws.data} mine={myWs} />
      <div className="max-w-2xl space-y-6">
        {canManage ? <Appearance key={ws.data.id} ws={ws.data} /> : null}
        {readOnly ? <p className="text-sm text-muted">{t.workspaceHeader.onlyAdmins}</p> : null}
        {canEdit ? <TemplatesSection workspaceId={ws.data.id} canEdit /> : null}
        {canManage ? <DiscordSection workspaceId={ws.data.id} /> : null}
        {profile?.is_admin ? <DangerZone ws={ws.data} /> : null}
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="mb-4 text-sm font-medium">{title}</h2>
      {children}
    </section>
  )
}

function Appearance({ ws }: { ws: Workspace }) {
  const t = useT()
  const tw = t.workspaceHeader
  const update = useUpdateWorkspace(ws.id)
  const [busy, setBusy] = useState<'icon' | 'banner' | null>(null)
  const iconInput = useRef<HTMLInputElement>(null)
  const bannerInput = useRef<HTMLInputElement>(null)
  const swatches = AVATAR_SWATCHES.map((s) => ({ ...s, name: t.profile.avatarColors[s.key] }))

  const save = async (patch: WorkspacePatch, oldFiles: (string | null)[] = []) => {
    try {
      await update.mutateAsync(patch)
      await removeImages('backgrounds', oldFiles)
      toast.success(tw.saved)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const upload = async (kind: 'icon' | 'banner', file: File | undefined) => {
    if (!file) return
    if (!IMAGE_TYPES.includes(file.type)) return void toast.error(tw.badType)
    if (file.size > RAW_LIMIT) return void toast.error(tw.tooLarge)
    setBusy(kind)
    let path: string | null = null
    try {
      const blob = kind === 'icon' ? await resizeImage(file, { max: 256, square: true }) : await fitBackground(file)
      path = await uploadImage('backgrounds', `${ws.id}/workspace`, blob)
      const old = kind === 'icon' ? ws.icon_path : ws.banner_path
      await update.mutateAsync(kind === 'icon' ? { icon_path: path } : { banner_path: path })
      await removeImages('backgrounds', [old])
      toast.success(tw.saved)
    } catch (e) {
      // The row was not updated: drop the orphan upload.
      if (path) await removeImages('backgrounds', [path])
      toast.error(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <Section title={tw.icon}>
        <div className="flex flex-wrap items-center gap-4">
          <WorkspaceIcon ws={ws} size={64} />
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => iconInput.current?.click()} disabled={busy !== null}>
              <ImagePlus size={16} /> {busy === 'icon' ? t.common.loading : tw.uploadIcon}
            </Button>
            {ws.icon_path ? (
              <Button variant="ghost" onClick={() => save({ icon_path: null }, [ws.icon_path])} disabled={busy !== null}>
                {tw.removeIcon}
              </Button>
            ) : null}
          </div>
          <input ref={iconInput} type="file" accept={IMAGE_TYPES.join(',')} hidden onChange={(e) => { void upload('icon', e.target.files?.[0]); e.target.value = '' }} />
        </div>
        <p className="mt-2 text-xs text-faint">{tw.imageHint}</p>
        <p className={`${labelClass} mt-5`}>{tw.iconColor}</p>
        <div className="max-w-72">
          <ColorPicker value={ws.icon_color} swatches={swatches} onChange={(c) => c && c !== ws.icon_color && save({ icon_color: c })} />
        </div>
      </Section>
      <Section title={tw.banner}>
        <BannerPreview ws={ws} />
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={() => bannerInput.current?.click()} disabled={busy !== null}>
            <ImagePlus size={16} /> {busy === 'banner' ? t.common.loading : tw.uploadBanner}
          </Button>
          {ws.banner_path ? (
            <Button variant="ghost" onClick={() => save({ banner_path: null }, [ws.banner_path])} disabled={busy !== null}>
              {tw.removeBanner}
            </Button>
          ) : null}
        </div>
        <input ref={bannerInput} type="file" accept={IMAGE_TYPES.join(',')} hidden onChange={(e) => { void upload('banner', e.target.files?.[0]); e.target.value = '' }} />
      </Section>
    </>
  )
}

function BannerPreview({ ws }: { ws: Workspace }) {
  // The header above already shows the banner; here only an empty slot hint.
  if (ws.banner_path) return null
  return <div className="h-20 rounded-lg border border-dashed border-line-strong bg-well" />
}

function DangerZone({ ws }: { ws: Workspace }) {
  const t = useT()
  const tw = t.workspaceHeader
  const del = useDeleteWorkspace()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const matches = typed.trim() === ws.name.trim()

  return (
    <section className="rounded-xl border border-danger/30 p-5">
      <h2 className="text-sm font-medium">{tw.dangerZone}</h2>
      <p className="mt-1 text-sm text-muted">{tw.dangerText}</p>
      <Button variant="danger" className="mt-4" onClick={() => { setTyped(''); setOpen(true) }}>
        <Trash2 size={16} /> {tw.delete}
      </Button>
      <Modal open={open} onOpenChange={setOpen} title={tw.deleteTitle} description={tw.deleteText(ws.name)}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!matches) return
            del.mutate(ws, {
              onSuccess: () => {
                setOpen(false)
                toast.success(tw.deleted)
                navigate('/', { replace: true })
              },
              onError: (err) => toast.error(errorMessage(err)),
            })
          }}
        >
          <label className={labelClass} htmlFor="ws-confirm-name">
            {tw.typeName}
          </label>
          <input
            id="ws-confirm-name"
            autoFocus
            autoComplete="off"
            className={inputClass}
            placeholder={ws.name}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="danger" disabled={!matches || del.isPending}>
              {tw.delete}
            </Button>
          </div>
        </form>
      </Modal>
    </section>
  )
}
