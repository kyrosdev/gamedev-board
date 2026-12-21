import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowDown, ArrowUp, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react'
import { useDeleteArea, useDeleteTeamFunction, useUpdateArea, type TeamFunctionWithArea, type TeamIndex } from '../../../api/teams'
import { useT } from '../../../i18n'
import { qk } from '../../../lib/keys'
import { LABEL_COLOR_KEYS, labelCss } from '../../../lib/palette'
import { keyAtIndex } from '../../../lib/position'
import type { Area } from '../../../lib/types'
import { Button, IconButton } from '../../ui/Button'
import { Confirm } from '../../ui/Confirm'
import { Menu, MenuItem, MenuSeparator } from '../../ui/Menu'
import { ErrorState, Skeleton } from '../../ui/States'
import { FunctionChip } from '../FunctionChip'
import { AreaDialog, FunctionDialog } from './TeamDialogs'

type Dialog =
  | { kind: 'area'; area: Area | null }
  | { kind: 'function'; fn: TeamFunctionWithArea | null; areaId: string }
  | null
type Deleting = { kind: 'area'; area: Area; functions: number } | { kind: 'function'; fn: TeamFunctionWithArea }

/** Admin page section: create, edit, reorder and delete areas and the functions inside them. */
export function TeamsAdminSection({ team }: { team: TeamIndex }) {
  const t = useT()
  const ta = t.teamsAdmin
  const qc = useQueryClient()
  const updateArea = useUpdateArea()
  const deleteArea = useDeleteArea()
  const deleteFunction = useDeleteTeamFunction()
  const [dialog, setDialog] = useState<Dialog>(null)
  const close = () => setDialog(null)
  // Kept after closing so the confirm text does not blank out while it animates away.
  const [deleting, setDeleting] = useState<Deleting | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const askDelete = (d: Deleting) => {
    setDeleting(d)
    setConfirmOpen(true)
  }
  const { areas } = team

  const byArea = new Map<string, TeamFunctionWithArea[]>()
  for (const f of team.functions) {
    const list = byArea.get(f.area_id)
    if (list) list.push(f)
    else byArea.set(f.area_id, [f])
  }
  const used = new Set(areas.map((a) => a.color))
  const nextColor = LABEL_COLOR_KEYS.find((k) => !used.has(k)) ?? 'gray'

  const move = (area: Area, to: number) => {
    const rest = areas.filter((a) => a.id !== area.id)
    updateArea.mutate({ id: area.id, patch: { position: keyAtIndex(rest, to) } })
  }

  return (
    <section className="mt-10" aria-labelledby="teams-admin-title">
      <div className="mb-1 flex flex-wrap items-center gap-3">
        <h2 id="teams-admin-title" className="text-[15px] font-semibold">
          {ta.title}
        </h2>
        <span className="text-sm text-muted">{team.isLoading ? '' : ta.areaCount(areas.length)}</span>
        <Button size="sm" className="ml-auto" disabled={team.isLoading} onClick={() => setDialog({ kind: 'area', area: null })}>
          <Plus size={16} /> {ta.newArea}
        </Button>
      </div>
      <p className="mb-4 max-w-2xl text-[13px] text-faint">{ta.intro}</p>

      {team.isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      ) : team.isError ? (
        <ErrorState error={team.error} onRetry={() => qc.invalidateQueries({ queryKey: qk.teams })} />
      ) : areas.length === 0 ? (
        <p className="rounded-xl border border-line bg-surface px-4 py-8 text-center text-sm text-faint">{ta.noAreas}</p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {areas.map((area, i) => {
            const fns = byArea.get(area.id) ?? []
            return (
              <li key={area.id} className="px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: labelCss(area.color) }} />
                  <span className="min-w-0 truncate text-sm font-medium">{area.name}</span>
                  <span className="shrink-0 text-xs text-faint">{ta.functionCount(fns.length)}</span>
                  <span className="ml-auto" />
                  <Menu trigger={<IconButton label={ta.areaActions(area.name)}><MoreHorizontal size={17} /></IconButton>}>
                    <MenuItem icon={<Pencil size={15} />} onSelect={() => setDialog({ kind: 'area', area })}>
                      {ta.editArea}
                    </MenuItem>
                    <MenuItem icon={<Plus size={15} />} onSelect={() => setDialog({ kind: 'function', fn: null, areaId: area.id })}>
                      {ta.newFunction}
                    </MenuItem>
                    {i > 0 ? (
                      <MenuItem icon={<ArrowUp size={15} />} onSelect={() => move(area, i - 1)}>
                        {ta.moveUp}
                      </MenuItem>
                    ) : null}
                    {i < areas.length - 1 ? (
                      <MenuItem icon={<ArrowDown size={15} />} onSelect={() => move(area, i + 1)}>
                        {ta.moveDown}
                      </MenuItem>
                    ) : null}
                    <MenuSeparator />
                    <MenuItem danger icon={<Trash2 size={15} />} onSelect={() => askDelete({ kind: 'area', area, functions: fns.length })}>
                      {ta.deleteArea}
                    </MenuItem>
                  </Menu>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-5">
                  {fns.map((fn) => (
                    <Menu
                      key={fn.id}
                      align="start"
                      trigger={
                        <button
                          type="button"
                          aria-label={ta.functionActions(fn.name)}
                          className="rounded-full outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          <FunctionChip fn={fn} size="md" />
                        </button>
                      }
                    >
                      <MenuItem icon={<Pencil size={15} />} onSelect={() => setDialog({ kind: 'function', fn, areaId: fn.area_id })}>
                        {ta.editFunction}
                      </MenuItem>
                      <MenuSeparator />
                      <MenuItem danger icon={<Trash2 size={15} />} onSelect={() => askDelete({ kind: 'function', fn })}>
                        {ta.deleteFunction}
                      </MenuItem>
                    </Menu>
                  ))}
                  {fns.length === 0 ? <span className="mr-1 text-[13px] text-faint">{ta.noFunctionsInArea}</span> : null}
                  <button
                    type="button"
                    onClick={() => setDialog({ kind: 'function', fn: null, areaId: area.id })}
                    className="inline-flex h-7 items-center gap-1 rounded-full border border-dashed border-line-strong px-2.5 text-[13px] text-muted transition-colors hover:bg-hover hover:text-fg"
                  >
                    <Plus size={14} /> {ta.newFunction}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {dialog?.kind === 'area' ? <AreaDialog area={dialog.area} defaultColor={nextColor} onClose={close} /> : null}
      {dialog?.kind === 'function' ? <FunctionDialog fn={dialog.fn} areaId={dialog.areaId} areas={areas} onClose={close} /> : null}
      <Confirm
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={!deleting ? '' : deleting.kind === 'area' ? ta.deleteAreaTitle(deleting.area.name) : ta.deleteFunctionTitle(deleting.fn.name)}
        description={!deleting ? '' : deleting.kind === 'area' ? ta.deleteAreaText(deleting.functions) : ta.deleteFunctionText}
        confirmLabel={deleting?.kind === 'function' ? ta.deleteFunction : ta.deleteArea}
        onConfirm={() => {
          if (deleting?.kind === 'area') deleteArea.mutate(deleting.area.id, { onSuccess: () => toast.success(ta.areaDeleted) })
          else if (deleting?.kind === 'function') deleteFunction.mutate(deleting.fn.id, { onSuccess: () => toast.success(ta.functionDeleted) })
        }}
      />
    </section>
  )
}
