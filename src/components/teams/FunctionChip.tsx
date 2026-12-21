import { useT } from '../../i18n'
import { labelCss } from '../../lib/palette'
import type { Area, TeamFunction } from '../../lib/types'

const sizes = {
  sm: 'h-5 max-w-36 px-1.5 text-[11px] leading-5',
  md: 'h-7 max-w-full px-2.5 text-[13px] leading-7',
} as const

/** Team function ("função") chip: its name on a soft tint of its area's color. */
export function FunctionChip({
  fn,
  size = 'sm',
  className = '',
}: {
  fn: Pick<TeamFunction, 'name'> & { area: Pick<Area, 'name' | 'color'> | null }
  size?: 'sm' | 'md'
  className?: string
}) {
  const t = useT().teams
  const color = labelCss(fn.area?.color ?? 'gray')
  return (
    <span
      title={fn.area ? t.functionTitle(fn.name, fn.area.name) : fn.name}
      className={`inline-block shrink-0 truncate rounded-full align-middle font-medium whitespace-nowrap text-fg ${sizes[size]} ${className}`}
      style={{
        background: `color-mix(in oklab, ${color} 30%, transparent)`,
        boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${color} 45%, transparent)`,
      }}
    >
      {fn.name}
    </span>
  )
}
