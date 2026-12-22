import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import { useUpdateCard } from '../../../api/board'
import { useTeamIndex, type TeamFunctionWithArea } from '../../../api/teams'
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '../../ui/Menu'
import { useT } from '../../../i18n'
import { labelCss } from '../../../lib/palette'
import type { CardRow } from '../../../lib/types'

/**
 * Picks who the card is for ("Para"): every function grouped by its area, then
 * "Ninguém". Picking a function on a card without an area also sets the area
 * to the function's area. Card editors only; `trigger` must accept a ref (a button).
 */
export function FunctionPicker({
  card,
  trigger,
  align = 'start',
}: {
  card: Pick<CardRow, 'id' | 'board_id' | 'area_id' | 'function_id'>
  trigger: ReactNode
  align?: 'start' | 'end'
}) {
  const t = useT()
  const team = useTeamIndex()
  const update = useUpdateCard(card.board_id)
  const pick = (fn: TeamFunctionWithArea | null) => {
    if ((fn?.id ?? null) === card.function_id) return
    const patch: Partial<CardRow> = { function_id: fn?.id ?? null }
    if (fn && !card.area_id) patch.area_id = fn.area_id
    update.mutate({ cardId: card.id, patch })
  }
  const mark = (on: boolean) => (on ? <Check size={15} className="ml-auto shrink-0 text-accent-text" /> : null)
  return (
    <Menu trigger={trigger} align={align}>
      <div className="max-h-[min(20rem,60vh)] overflow-y-auto">
        {team.areas.map((area) => {
          const fns = team.functions.filter((f) => f.area_id === area.id)
          if (!fns.length) return null
          return (
            <div key={area.id}>
              <MenuLabel>{area.name}</MenuLabel>
              {fns.map((f) => (
                <MenuItem
                  key={f.id}
                  onSelect={() => pick(f)}
                  icon={<span aria-hidden className="block size-2.5 rounded-full" style={{ background: labelCss(area.color) }} />}
                >
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  {mark(f.id === card.function_id)}
                </MenuItem>
              ))}
            </div>
          )
        })}
      </div>
      <MenuSeparator />
      <MenuItem
        onSelect={() => pick(null)}
        icon={<span aria-hidden className="block size-2.5 rounded-full border border-dashed border-line-strong" />}
      >
        <span className="min-w-0 flex-1 truncate text-muted">{t.teamsFor.nobody}</span>
        {mark(card.function_id === null)}
      </MenuItem>
      <p className="w-0 min-w-full px-2 pt-1 pb-1.5 text-xs text-faint">{t.teamsFor.hint}</p>
    </Menu>
  )
}
