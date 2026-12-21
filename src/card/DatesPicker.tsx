import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Checkbox, Popover } from 'radix-ui'
import { Check, ChevronDown } from 'lucide-react'
import { useUpdateCard } from '../api/board'
import { Button } from '../components/ui/Button'
import { DateRangeCalendar } from '../components/ui/DateRangeCalendar'
import { Pop } from '../components/ui/Pop'
import { useLang, useT } from '../i18n'
import { addDays, startOfDay } from '../lib/dates'
import type { CardDetail } from '../lib/types'

type Field = 'start' | 'due'

const DEFAULT_TIME = '12:00'
const TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/
const TIME_STEPS = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`)

/** Parses "H:mm" or "HH:mm"; null when invalid. */
function parseTime(text: string): { h: number; m: number } | null {
  const match = TIME_RE.exec(text.trim())
  return match ? { h: Number(match[1]), m: Number(match[2]) } : null
}

const pad = (n: number) => String(n).padStart(2, '0')

function timeOf(iso: string): string {
  const d = new Date(iso)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

interface DatesPickerProps {
  card: CardDetail
  trigger: ReactNode
}

/** Start and due dates on a range calendar. Opens beside the trigger on wide screens and as a bottom sheet below the sm breakpoint. */
export function DatesPicker({ card, trigger }: DatesPickerProps) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <Pop title={t.datePicker.title} trigger={trigger} open={open} onOpenChange={setOpen} width="w-80" sheet fit>
      {/* Mounted only while open, so the form state resets from the card every time. */}
      <DatesForm card={card} onDone={() => setOpen(false)} />
    </Pop>
  )
}

function DatesForm({ card, onDone }: { card: CardDetail; onDone: () => void }) {
  const t = useT()
  const lang = useLang()
  const update = useUpdateCard(card.board_id)

  const [start, setStart] = useState<Date | null>(() => (card.start_at ? startOfDay(new Date(card.start_at)) : null))
  const [due, setDue] = useState<Date | null>(() => (card.due_at ? startOfDay(new Date(card.due_at)) : null))
  const [time, setTime] = useState(() => (card.due_at ? timeOf(card.due_at) : DEFAULT_TIME))
  const [active, setActive] = useState<Field>(() => (!card.due_at && card.start_at ? 'start' : 'due'))

  const timeValid = parseTime(time) !== null
  const blocked = due !== null && !timeValid
  const dateFmt = new Intl.DateTimeFormat(lang, { day: '2-digit', month: '2-digit', year: 'numeric' })

  const pickDay = (day: Date) => {
    if (active === 'start') {
      setStart(day)
      // Keep the range ordered by pulling a due date that would precede the start onto it.
      if (due && day.getTime() > due.getTime()) setDue(day)
    } else {
      setDue(day)
      if (start && day.getTime() < start.getTime()) setStart(day)
    }
  }

  const toggle = (field: Field, on: boolean) => {
    setActive(field)
    if (!on) {
      if (field === 'start') setStart(null)
      else setDue(null)
      return
    }
    const today = startOfDay(new Date())
    if (field === 'start') setStart(due && due.getTime() < today.getTime() ? due : today)
    else setDue(start && start.getTime() > today.getTime() ? start : addDays(today, 1))
  }

  const preset = (days: number) => {
    setActive('due')
    if (!parseTime(time)) setTime(DEFAULT_TIME)
    const day = addDays(startOfDay(new Date()), days)
    setDue(day)
    if (start && start.getTime() > day.getTime()) setStart(day)
  }

  const clearAll = () => {
    setStart(null)
    setDue(null)
  }

  const save = () => {
    if (blocked) return
    const parsed = parseTime(time)
    const dueIso = due && parsed ? new Date(due.getFullYear(), due.getMonth(), due.getDate(), parsed.h, parsed.m).toISOString() : null
    update.mutate({
      cardId: card.id,
      patch: { start_at: start ? start.toISOString() : null, due_at: dueIso, due_done: dueIso ? card.due_done : false },
    })
    onDone()
  }

  const remove = () => {
    update.mutate({ cardId: card.id, patch: { start_at: null, due_at: null, due_done: false } })
    onDone()
  }

  const chip =
    'h-8 rounded-md bg-hover px-2.5 text-xs font-medium text-fg transition-colors hover:bg-press'

  return (
    <div>
      <DateRangeCalendar start={start} due={due} onSelect={pickDay} reveal={active === 'start' ? start : due} />

      <div className="mt-3 flex flex-wrap gap-1.5">
        <button type="button" className={chip} onClick={() => preset(0)}>
          {t.datePicker.today}
        </button>
        <button type="button" className={chip} onClick={() => preset(1)}>
          {t.datePicker.tomorrow}
        </button>
        <button type="button" className={chip} onClick={() => preset(7)}>
          {t.datePicker.nextWeek}
        </button>
        <button type="button" className={`${chip} text-muted`} onClick={clearAll}>
          {t.datePicker.noDate}
        </button>
      </div>

      <div className="mt-3 space-y-2">
        <FieldRow
          label={t.datePicker.start}
          checkLabel={t.datePicker.enableStart}
          on={start !== null}
          active={active === 'start'}
          value={start ? dateFmt.format(start) : t.datePicker.notSet}
          onToggle={(on) => toggle('start', on)}
          onActivate={() => setActive('start')}
        />
        <FieldRow
          label={t.datePicker.due}
          checkLabel={t.datePicker.enableDue}
          on={due !== null}
          active={active === 'due'}
          value={due ? dateFmt.format(due) : t.datePicker.notSet}
          onToggle={(on) => toggle('due', on)}
          onActivate={() => setActive('due')}
        >
          {due ? <TimeField value={time} onChange={setTime} valid={timeValid} /> : null}
        </FieldRow>
      </div>

      <div className="mt-4 flex gap-2">
        <Button variant="primary" className="flex-1" onClick={save} disabled={blocked}>
          {t.datePicker.save}
        </Button>
        <Button variant="ghost" onClick={remove}>
          {t.datePicker.remove}
        </Button>
      </div>
    </div>
  )
}

interface FieldRowProps {
  label: string
  checkLabel: string
  on: boolean
  active: boolean
  value: string
  onToggle: (on: boolean) => void
  onActivate: () => void
  children?: ReactNode
}

function FieldRow({ label, checkLabel, on, active, value, onToggle, onActivate, children }: FieldRowProps) {
  return (
    <div className={`rounded-lg border px-2 py-1.5 transition-colors ${active ? 'border-accent' : 'border-line'}`}>
      <div className="flex items-center gap-2">
        <Checkbox.Root
          checked={on}
          onCheckedChange={(v) => onToggle(v === true)}
          aria-label={checkLabel}
          className="flex h-4 w-4 shrink-0 items-center justify-center rounded border border-line-strong transition-colors data-[state=checked]:border-accent data-[state=checked]:bg-accent data-[state=checked]:text-white"
        >
          <Checkbox.Indicator>
            <Check size={12} strokeWidth={3} />
          </Checkbox.Indicator>
        </Checkbox.Root>
        <button type="button" onClick={onActivate} aria-pressed={active} className="flex h-8 min-w-0 flex-1 items-center justify-between gap-2 rounded-md text-left">
          <span className="text-sm font-medium text-fg">{label}</span>
          <span className={`font-mono text-sm tabular-nums ${on ? 'text-fg' : 'text-faint'}`}>{value}</span>
        </button>
      </div>
      {children}
    </div>
  )
}

interface TimeFieldProps {
  value: string
  onChange: (value: string) => void
  valid: boolean
}

function TimeField({ value, onChange, valid }: TimeFieldProps) {
  const t = useT()
  const [listOpen, setListOpen] = useState(false)
  const selectedRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (listOpen) selectedRef.current?.scrollIntoView({ block: 'center' })
  }, [listOpen])

  // Pad a valid entry such as "9:15" to "09:15".
  const normalize = () => {
    const m = TIME_RE.exec(value.trim())
    if (m) onChange(`${m[1].padStart(2, '0')}:${m[2]}`)
  }

  return (
    <div className="mt-1 flex items-center gap-2 pl-6">
      <label htmlFor="due-time" className="text-xs text-muted">
        {t.datePicker.time}
      </label>
      <input
        id="due-time"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={normalize}
        inputMode="numeric"
        maxLength={5}
        placeholder={t.datePicker.timeHint}
        aria-invalid={!valid}
        aria-describedby={valid ? undefined : 'due-time-error'}
        className={`h-8 w-16 rounded-md border bg-surface px-2 text-center font-mono text-sm tabular-nums text-fg outline-none transition-colors placeholder:text-faint ${valid ? 'border-line focus:border-accent' : 'border-danger'}`}
      />
      <Popover.Root open={listOpen} onOpenChange={setListOpen}>
        <Popover.Trigger asChild>
          <button
            type="button"
            aria-label={t.datePicker.timeSteps}
            className="flex h-8 w-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg"
          >
            <ChevronDown size={16} />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            align="start"
            sideOffset={4}
            collisionPadding={8}
            aria-label={t.datePicker.timeSteps}
            className="anim-pop z-50 max-h-48 w-20 overflow-y-auto rounded-lg border border-line bg-surface p-1 shadow-pop outline-none"
          >
            {TIME_STEPS.map((step) => (
              <button
                key={step}
                type="button"
                ref={step === value ? selectedRef : undefined}
                onClick={() => {
                  onChange(step)
                  setListOpen(false)
                }}
                className={`flex h-8 w-full items-center justify-center rounded-md font-mono text-sm tabular-nums transition-colors ${step === value ? 'bg-accent text-white' : 'text-fg hover:bg-hover'}`}
              >
                {step}
              </button>
            ))}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {valid ? null : (
        <span id="due-time-error" className="text-xs text-danger">
          {t.datePicker.timeInvalid}
        </span>
      )}
    </div>
  )
}
