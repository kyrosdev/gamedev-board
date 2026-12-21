import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import { useUpdateCard } from '../../../api/board'
import { useAreas } from '../../../api/teams'
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '../../ui/Menu'
import { useT } from '../../../i18n'
import { labelCss } from '../../../lib/palette'
import type { CardRow } from '../../../lib/types'

/**
 * Picks the card's area ("ramo"): every area in order, then "Sem ramo".
 * Card editors only; `trigger` must accept a ref (a button).
 */
export function AreaPicker({
  card,
  trigger,
  align = 'start',
}: {
  card: Pick<CardRow, 'id' | 'board_id' | 'area_id'>
  trigger: ReactNode
  align?: 'start' | 'end'
}) {
  const t = useT()
  const areas = useAreas()
  const update = useUpdateCard(card.board_id)
  const pick = (areaId: string | null) => {
    if (areaId !== card.area_id) update.mutate({ cardId: card.id, patch: { area_id: areaId } })
  }
  const mark = (on: boolean) => (on ? <Check size={15} className="ml-auto shrink-0 text-accent-text" /> : null)
  return (
    <Menu trigger={trigger} align={align}>
      <MenuLabel>{t.teamsCard.label}</MenuLabel>
      {(areas.data ?? []).map((a) => (
        <MenuItem
          key={a.id}
          onSelect={() => pick(a.id)}
          icon={<span aria-hidden className="block size-2.5 rounded-full" style={{ background: labelCss(a.color) }} />}
        >
          <span className="min-w-0 flex-1 truncate">{a.name}</span>
          {mark(a.id === card.area_id)}
        </MenuItem>
      ))}
      <MenuSeparator />
      <MenuItem
        onSelect={() => pick(null)}
        icon={<span aria-hidden className="block size-2.5 rounded-full border border-dashed border-line-strong" />}
      >
        <span className="min-w-0 flex-1 truncate text-muted">{t.teams.noArea}</span>
        {mark(card.area_id === null)}
      </MenuItem>
    </Menu>
  )
}
