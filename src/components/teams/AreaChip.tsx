import { useT } from '../../i18n'
import { labelCss } from '../../lib/palette'
import type { Area } from '../../lib/types'

const sizes = {
  sm: 'h-5 max-w-36 gap-1 px-1.5 text-[11px] leading-5',
  md: 'h-7 max-w-full gap-1.5 px-2.5 text-[13px] leading-7',
} as const

/**
 * Area ("ramo") chip: a dot in the area's color and its name. `area` null
 * shows a muted "Sem ramo" chip (pickers, filters).
 */
export function AreaChip({
  area,
  size = 'sm',
  className = '',
  title,
}: {
  area: Pick<Area, 'name' | 'color'> | null
  size?: 'sm' | 'md'
  className?: string
  /** Tooltip override (default "Ramo: name"). */
  title?: string
}) {
  const t = useT().teams
  const name = area ? area.name : t.noArea
  return (
    <span
      title={title ?? (area ? t.areaTitle(area.name) : t.noArea)}
      className={`inline-flex min-w-0 shrink-0 items-center rounded-full bg-hover align-middle font-medium whitespace-nowrap ${area ? 'text-fg' : 'text-faint'} ${sizes[size]} ${className}`}
    >
      <span
        aria-hidden
        className={`shrink-0 rounded-full ${size === 'sm' ? 'size-1.5' : 'size-2'} ${area ? '' : 'border border-line-strong'}`}
        style={area ? { background: labelCss(area.color) } : undefined}
      />
      <span className="truncate">{name}</span>
    </span>
  )
}
