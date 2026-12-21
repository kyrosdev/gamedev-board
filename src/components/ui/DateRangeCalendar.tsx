import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useLang, useT } from '../../i18n'
import { addDays, addMonthsClamped, dayKey, isSameDay, startOfDay } from '../../lib/dates'

export interface DateRangeCalendarProps {
  /** Start day of the range, or null. */
  start: Date | null
  /** End (due) day of the range, or null. */
  due: Date | null
  /** Called with the clicked or Enter-activated day (local midnight). */
  onSelect: (day: Date) => void
  /** Day to bring into view and focus whenever it changes (usually the active field's date). */
  reveal?: Date | null
  className?: string
}

/** First weekday for a locale, 0 = Sunday. Falls back to Sunday when Intl cannot tell. */
function firstWeekday(lang: string): number {
  try {
    const loc = new Intl.Locale(lang) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number }
      weekInfo?: { firstDay: number }
    }
    const info = loc.getWeekInfo?.() ?? loc.weekInfo
    if (info) return info.firstDay % 7
  } catch {
    // Unsupported locale data: use the default below.
  }
  return 0
}

const monthStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1)
const sameMonth = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()
const monthIndex = (d: Date) => d.getFullYear() * 12 + d.getMonth()

/** Month grid with a start..due range band, roving-tabindex keyboard navigation and a short slide between months. */
export function DateRangeCalendar({ start, due, onSelect, reveal = null, className = '' }: DateRangeCalendarProps) {
  const t = useT()
  const lang = useLang()
  const today = startOfDay(new Date())
  const weekStart = firstWeekday(lang)

  const seed = reveal ?? start ?? due ?? today
  const [view, setView] = useState(() => monthStart(seed))
  const [focused, setFocused] = useState(() => startOfDay(seed))
  // Direction of the last month change while the new grid is still at its offset (0 = at rest).
  const [slide, setSlide] = useState(0)
  const [prevReveal, setPrevReveal] = useState(reveal ? dayKey(reveal) : '')
  const gridRef = useRef<HTMLDivElement>(null)
  const focusAfterRender = useRef(false)

  const goToMonth = (target: Date) => {
    const next = monthStart(target)
    if (sameMonth(next, view)) return
    setSlide(monthIndex(next) > monthIndex(view) ? 1 : -1)
    setView(next)
  }

  // Follow the parent's revealed day (presets, switching the active field).
  const revealKey = reveal ? dayKey(reveal) : ''
  if (revealKey !== prevReveal) {
    setPrevReveal(revealKey)
    if (reveal) {
      setFocused(reveal)
      goToMonth(reveal)
    }
  }

  // Settle the slide: render once at the offset, then let the transition run to rest.
  useEffect(() => {
    if (slide === 0) return
    let inner = 0
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setSlide(0))
    })
    return () => {
      cancelAnimationFrame(outer)
      cancelAnimationFrame(inner)
    }
  }, [slide, view])

  useEffect(() => {
    if (!focusAfterRender.current) return
    focusAfterRender.current = false
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${dayKey(focused)}"]`)?.focus()
  }, [focused, view])

  const moveFocus = (next: Date) => {
    focusAfterRender.current = true
    setFocused(next)
    goToMonth(next)
  }

  const stepMonth = (n: number) => {
    setFocused(addMonthsClamped(focused, n))
    goToMonth(addMonthsClamped(view, n))
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const weekDay = (focused.getDay() - weekStart + 7) % 7
    let next: Date | null = null
    switch (e.key) {
      case 'ArrowLeft': next = addDays(focused, -1); break
      case 'ArrowRight': next = addDays(focused, 1); break
      case 'ArrowUp': next = addDays(focused, -7); break
      case 'ArrowDown': next = addDays(focused, 7); break
      case 'Home': next = addDays(focused, -weekDay); break
      case 'End': next = addDays(focused, 6 - weekDay); break
      case 'PageUp': next = addMonthsClamped(focused, e.shiftKey ? -12 : -1); break
      case 'PageDown': next = addMonthsClamped(focused, e.shiftKey ? 12 : 1); break
    }
    if (next) {
      e.preventDefault()
      moveFocus(next)
    }
  }

  const titleFmt = new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' })
  const labelFmt = new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const narrowFmt = new Intl.DateTimeFormat(lang, { weekday: 'narrow' })
  const longDayFmt = new Intl.DateTimeFormat(lang, { weekday: 'long' })
  const dayFmt = new Intl.DateTimeFormat(lang, { day: 'numeric' })
  const title = titleFmt.format(view)
  const titleCased = title.charAt(0).toLocaleUpperCase(lang) + title.slice(1)

  const first = monthStart(view)
  const gridStart = addDays(first, -((first.getDay() - weekStart + 7) % 7))
  const weeks = Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(gridStart, w * 7 + d)))
  const hasRange = start !== null && due !== null && !isSameDay(start, due)
  const rangeLo = hasRange ? (start.getTime() <= due.getTime() ? start : due) : null
  const rangeHi = hasRange ? (start.getTime() <= due.getTime() ? due : start) : null

  const navBtn =
    'flex h-8 w-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg'

  return (
    <div className={className}>
      <div className="mb-2 flex items-center justify-between">
        <button type="button" className={navBtn} aria-label={t.datePicker.prevMonth} onClick={() => stepMonth(-1)}>
          <ChevronLeft size={16} />
        </button>
        <div className="text-sm font-medium text-fg" aria-live="polite">
          {titleCased}
        </div>
        <button type="button" className={navBtn} aria-label={t.datePicker.nextMonth} onClick={() => stepMonth(1)}>
          <ChevronRight size={16} />
        </button>
      </div>

      <div role="grid" aria-label={`${t.datePicker.calendar}, ${titleCased}`} onKeyDown={onKeyDown} className="overflow-hidden">
        <div role="row" className="grid grid-cols-7">
          {weeks[0].map((day) => (
            <div
              key={day.getDay()}
              role="columnheader"
              aria-label={longDayFmt.format(day)}
              className="flex h-8 items-center justify-center text-xs text-faint"
            >
              {narrowFmt.format(day)}
            </div>
          ))}
        </div>
        <div
          ref={gridRef}
          className={slide === 0 ? 'transition-[transform,opacity] duration-(--dur-base) ease-(--ease-out)' : ''}
          style={{ transform: slide === 0 ? undefined : `translateX(${slide * 8}px)`, opacity: slide === 0 ? 1 : 0 }}
        >
          {weeks.map((week) => (
            <div key={dayKey(week[0])} role="row" className="grid grid-cols-7">
              {week.map((day, col) => {
                const isStart = start !== null && isSameDay(day, start)
                const isDue = due !== null && isSameDay(day, due)
                const selected = isStart || isDue
                const inRange = rangeLo !== null && rangeHi !== null && day >= rangeLo && day <= rangeHi
                const isLo = rangeLo !== null && isSameDay(day, rangeLo)
                const isHi = rangeHi !== null && isSameDay(day, rangeHi)
                const outside = !sameMonth(day, view)
                const isToday = isSameDay(day, today)
                const band = inRange
                  ? `bg-accent-soft ${isLo || col === 0 ? 'rounded-l-md' : ''} ${isHi || col === 6 ? 'rounded-r-md' : ''}`
                  : ''
                const tone = selected
                  ? 'bg-accent font-medium text-white'
                  : outside
                    ? 'text-faint hover:bg-hover'
                    : 'text-fg hover:bg-hover'
                return (
                  <div key={dayKey(day)} role="gridcell" aria-selected={selected} className={band}>
                    <button
                      type="button"
                      data-day={dayKey(day)}
                      tabIndex={isSameDay(day, focused) ? 0 : -1}
                      aria-label={labelFmt.format(day)}
                      aria-current={isToday ? 'date' : undefined}
                      onClick={() => {
                        setFocused(day)
                        goToMonth(day)
                        onSelect(day)
                      }}
                      className={`relative flex h-9 w-full items-center justify-center rounded-md font-mono text-sm tabular-nums transition-colors ${tone}`}
                    >
                      {dayFmt.format(day)}
                      {isToday ? <span className="absolute bottom-1 h-1 w-1 rounded-full bg-current opacity-60" /> : null}
                    </button>
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
