import { useState } from 'react'
import { MoreHorizontal, Pencil, Sparkles, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  SUGGESTED_TEMPLATES,
  sameTemplateName,
  templateErrorMessage,
  templateItemCount,
  useAddTemplates,
  useCardTemplates,
  useDeleteTemplate,
  useSaveTemplate,
  type CardTemplate,
} from '../../api/templates'
import { Button, IconButton } from '../ui/Button'
import { Confirm } from '../ui/Confirm'
import { Menu, MenuItem } from '../ui/Menu'
import { RenameDialog } from '../ui/RenameDialog'
import { ErrorState, Skeleton } from '../ui/States'
import { useLang, useT } from '../../i18n'
import { labelCss } from '../../lib/palette'

/** Workspace settings: the card templates, with rename, delete and the suggested starters. */
export function TemplatesSection({ workspaceId, canEdit }: { workspaceId: string; canEdit: boolean }) {
  const t = useT()
  const tt = t.templates
  const lang = useLang()
  const templates = useCardTemplates(workspaceId)
  const save = useSaveTemplate(workspaceId)
  const del = useDeleteTemplate(workspaceId)
  const add = useAddTemplates(workspaceId)
  const [renaming, setRenaming] = useState<CardTemplate | null>(null)
  // Kept after closing so the dialog text stays during its exit animation.
  const [deleting, setDeleting] = useState<CardTemplate | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const list = templates.data ?? []

  const addSuggested = async () => {
    const missing = SUGGESTED_TEMPLATES(lang).filter((s) => !list.some((tpl) => sameTemplateName(tpl.name, s.name)))
    if (!missing.length) return void toast(tt.suggestedNone)
    try {
      await add.mutateAsync(missing)
      toast.success(tt.suggestedAdded(missing.length))
    } catch (e) {
      toast.error(templateErrorMessage(e))
    }
  }

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="mb-1 text-sm font-medium">{tt.title}</h2>
      <p className="mb-4 text-sm text-muted">{tt.sectionHint}</p>

      {templates.isPending ? (
        <div className="space-y-1.5">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      ) : templates.isError ? (
        <ErrorState error={templates.error} onRetry={() => templates.refetch()} />
      ) : list.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line-strong px-4 py-5 text-center text-sm text-muted">
          {tt.sectionEmpty}
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {list.map((tpl) => (
            <li key={tpl.id} className="flex items-center gap-3 px-3 py-2">
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${tpl.cover_color ? '' : 'border border-line-strong'}`}
                style={tpl.cover_color ? { background: labelCss(tpl.cover_color) } : undefined}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{tpl.name}</span>
                <span className="block text-xs text-muted">{tt.summary(tpl.checklists.length, templateItemCount(tpl))}</span>
              </span>
              {canEdit ? (
                <Menu trigger={<IconButton label={tt.actions}><MoreHorizontal size={16} /></IconButton>}>
                  <MenuItem icon={<Pencil size={16} />} onSelect={() => setRenaming(tpl)}>
                    {tt.rename}
                  </MenuItem>
                  <MenuItem icon={<Trash2 size={16} />} danger onSelect={() => {
                      setDeleting(tpl)
                      setDeleteOpen(true)
                    }}>
                    {tt.delete}
                  </MenuItem>
                </Menu>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {canEdit && templates.isSuccess ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button onClick={() => void addSuggested()} disabled={add.isPending}>
            <Sparkles size={16} /> {tt.addSuggested}
          </Button>
        </div>
      ) : null}

      <RenameDialog
        open={!!renaming}
        onOpenChange={(o) => !o && setRenaming(null)}
        title={tt.renameTitle}
        label={tt.nameLabel}
        value={renaming?.name ?? ''}
        maxLength={80}
        onSave={(name) => {
          if (!renaming) return
          save.mutate({ id: renaming.id, patch: { name } }, { onError: (e) => toast.error(templateErrorMessage(e)) })
        }}
      />
      <Confirm
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={tt.deleteTitle}
        description={tt.deleteText(deleting?.name ?? '')}
        confirmLabel={tt.deleteConfirm}
        onConfirm={() => {
          if (!deleting) return
          del.mutate(deleting.id, { onError: (e) => toast.error(templateErrorMessage(e)) })
        }}
      />
    </section>
  )
}
