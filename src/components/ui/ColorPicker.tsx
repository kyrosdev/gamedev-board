import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useT } from '../../i18n'
import { cssToHex, getRecentColors, hexToHsv, hsvToHex, isHex, pushRecentColor, readableInk, type Hsv } from '../../lib/color'
import { inputClass } from './fields'

export interface ColorSwatch {
  key: string
  color: string
  name: string
}

export interface ColorPickerProps {
  /** Stored form: a swatch key, a lowercase '#rrggbb' hex, or null. */
  value: string | null
  onChange: (value: string | null) => void
  swatches: ColorSwatch[]
  allowNone?: boolean
}

const DEFAULT_HEX = '#3b82f6'
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

/**
 * Pointer drag for the SV area and the hue bar. preventDefault on pointerdown stops the
 * browser from starting a text selection across the page (which also made dragging slow),
 * and moves are coalesced to one preview per animation frame.
 */
function useColorDrag(
  read: (e: PointerEvent<HTMLDivElement>) => Hsv,
  onPreview: (next: Hsv) => void,
  onCommit: (next: Hsv) => void,
) {
  const frame = useRef(0)
  const pending = useRef<Hsv | null>(null)
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  const schedule = (next: Hsv) => {
    pending.current = next
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      if (pending.current) onPreview(pending.current)
    })
  }
  return {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return
      e.preventDefault()
      e.currentTarget.focus({ preventScroll: true })
      e.currentTarget.setPointerCapture(e.pointerId)
      schedule(read(e))
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) schedule(read(e))
    },
    onPointerUp: (e: PointerEvent<HTMLDivElement>) => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
      e.currentTarget.releasePointerCapture(e.pointerId)
      cancelAnimationFrame(frame.current)
      frame.current = 0
      pending.current = null
      onCommit(read(e))
    },
    onPointerCancel: () => {
      cancelAnimationFrame(frame.current)
      frame.current = 0
      pending.current = null
    },
  }
}

const ringBase ='rounded-md border border-line-strong transition-transform duration-150 hover:scale-105'
const ringSelected = 'ring-2 ring-accent ring-offset-2 ring-offset-surface'

function SvArea({
  hsv,
  label,
  onPreview,
  onCommit,
}: {
  hsv: Hsv
  label: string
  onPreview: (next: Hsv) => void
  onCommit: (next: Hsv) => void
}) {
  const fromPointer = (e: PointerEvent<HTMLDivElement>): Hsv => {
    const rect = e.currentTarget.getBoundingClientRect()
    const s = clamp((e.clientX - rect.left) / rect.width, 0, 1)
    const v = 1 - clamp((e.clientY - rect.top) / rect.height, 0, 1)
    return { h: hsv.h, s, v }
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 0.1 : 0.01
    let { s, v } = hsv
    if (e.key === 'ArrowLeft') s -= step
    else if (e.key === 'ArrowRight') s += step
    else if (e.key === 'ArrowUp') v += step
    else if (e.key === 'ArrowDown') v -= step
    else return
    e.preventDefault()
    onCommit({ h: hsv.h, s: clamp(s, 0, 1), v: clamp(v, 0, 1) })
  }
  const drag = useColorDrag(fromPointer, onPreview, onCommit)
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(hsv.s * 100)}
      aria-valuetext={`${Math.round(hsv.s * 100)}%, ${Math.round(hsv.v * 100)}%`}
      className="relative h-32 w-full cursor-crosshair touch-none select-none overflow-hidden rounded-lg border border-line-strong"
      style={{
        backgroundColor: `hsl(${hsv.h} 100% 50%)`,
        backgroundImage: 'linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)',
      }}
      {...drag}
      onKeyDown={onKeyDown}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-tile"
        style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, backgroundColor: hsvToHex(hsv) }}
      />
    </div>
  )
}

function HueSlider({
  hsv,
  label,
  onPreview,
  onCommit,
}: {
  hsv: Hsv
  label: string
  onPreview: (next: Hsv) => void
  onCommit: (next: Hsv) => void
}) {
  const fromPointer = (e: PointerEvent<HTMLDivElement>): Hsv => {
    const rect = e.currentTarget.getBoundingClientRect()
    return { ...hsv, h: clamp((e.clientX - rect.left) / rect.width, 0, 1) * 360 }
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 1
    let h = hsv.h
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') h -= step
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') h += step
    else if (e.key === 'Home') h = 0
    else if (e.key === 'End') h = 360
    else return
    e.preventDefault()
    onCommit({ ...hsv, h: clamp(h, 0, 360) })
  }
  const drag = useColorDrag(fromPointer, onPreview, onCommit)
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={360}
      aria-valuenow={Math.round(hsv.h)}
      aria-valuetext={`${Math.round(hsv.h)}°`}
      className="relative h-3 w-full cursor-pointer touch-none select-none rounded-full border border-line-strong"
      style={{
        backgroundImage:
          'linear-gradient(to right, hsl(0 100% 50%), hsl(60 100% 50%), hsl(120 100% 50%), hsl(180 100% 50%), hsl(240 100% 50%), hsl(300 100% 50%), hsl(360 100% 50%))',
      }}
      {...drag}
      onKeyDown={onKeyDown}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-tile"
        style={{ left: `${(hsv.h / 360) * 100}%`, backgroundColor: `hsl(${hsv.h} 100% 50%)` }}
      />
    </div>
  )
}

export function ColorPicker({ value, onChange, swatches, allowNone = false }: ColorPickerProps) {
  const t = useT()
  const text = t.colorPicker

  const swatch = value ? swatches.find((s) => s.key === value) : undefined
  const baseHex = value && isHex(value) ? value.toLowerCase() : swatch ? cssToHex(swatch.color) : DEFAULT_HEX

  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(baseHex))
  const [hexDraft, setHexDraft] = useState(baseHex)
  const [invalid, setInvalid] = useState(false)
  const [recent, setRecent] = useState<string[]>(getRecentColors)
  const [prevBase, setPrevBase] = useState(baseHex)

  // Follow external value changes (adjusting state during render, no effect).
  if (prevBase !== baseHex) {
    setPrevBase(baseHex)
    if (hsvToHex(hsv) !== baseHex) setHsv(hexToHsv(baseHex))
    setHexDraft(baseHex)
    setInvalid(false)
  }

  const previewHex = hsvToHex(hsv)

  const preview = (next: Hsv) => {
    setHsv(next)
    setHexDraft(hsvToHex(next))
    setInvalid(false)
  }
  const commitHex = (hex: string, next?: Hsv) => {
    const h = hex.toLowerCase()
    setHsv(next ?? hexToHsv(h))
    setHexDraft(h)
    setInvalid(false)
    setPrevBase(h)
    pushRecentColor(h)
    setRecent(getRecentColors())
    onChange(h)
  }
  const commit = (next: Hsv) => commitHex(hsvToHex(next), next)

  const submitHex = () => {
    const raw = hexDraft.trim()
    const withHash = raw.startsWith('#') ? raw : `#${raw}`
    if (isHex(withHash)) commitHex(withHash)
    else setInvalid(true)
  }

  const customActive = !!value && !swatch
  const errorId = 'color-hex-error'

  return (
    <div className="flex w-full max-w-72 flex-col gap-4">
      <section aria-label={text.swatches} className="flex flex-col gap-2">
        <h3 className="text-[13px] font-medium text-muted">{text.swatches}</h3>
        <div className="grid grid-cols-8 gap-2 p-0.5">
          {allowNone && (
            <button
              type="button"
              aria-pressed={value === null}
              aria-label={text.none}
              title={text.none}
              onClick={() => onChange(null)}
              className={`relative aspect-square ${ringBase} bg-surface ${value === null ? ringSelected : ''}`}
            >
              <span
                aria-hidden
                className="absolute left-1/2 top-1/2 h-px w-[130%] -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-danger"
              />
            </button>
          )}
          {swatches.map((s) => {
            const selected = value === s.key
            return (
              <button
                key={s.key}
                type="button"
                aria-pressed={selected}
                aria-label={s.name}
                title={s.name}
                onClick={() => onChange(s.key)}
                className={`aspect-square ${ringBase} ${selected ? ringSelected : ''}`}
                style={{ backgroundColor: s.color }}
              />
            )
          })}
        </div>
      </section>

      <section aria-label={text.custom} className="flex flex-col gap-2">
        <h3 className="text-[13px] font-medium text-muted">{text.custom}</h3>
        <SvArea hsv={hsv} label={text.saturation} onPreview={preview} onCommit={commit} />
        <HueSlider hsv={hsv} label={text.hue} onPreview={preview} onCommit={commit} />
        <div className="flex items-start gap-2">
          <span
            aria-hidden
            className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-line-strong text-[10px] font-semibold ${customActive ? ringSelected : ''}`}
            style={{ backgroundColor: previewHex, color: readableInk(previewHex) }}
          />
          <div className="min-w-0 flex-1">
            <input
              type="text"
              aria-label={text.hex}
              aria-invalid={invalid}
              aria-describedby={invalid ? errorId : undefined}
              spellCheck={false}
              autoComplete="off"
              maxLength={7}
              value={hexDraft}
              onChange={(e) => {
                setHexDraft(e.target.value)
                setInvalid(false)
              }}
              onBlur={() => {
                if (hexDraft.toLowerCase() !== previewHex) submitHex()
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  submitHex()
                }
              }}
              className={`${inputClass} font-mono ${invalid ? 'border-danger focus:border-danger' : ''}`}
            />
            {invalid && (
              <p id={errorId} role="alert" className="mt-1 text-xs text-danger">
                {text.invalidHex}
              </p>
            )}
          </div>
        </div>
      </section>

      {recent.length > 0 && (
        <section aria-label={text.recent} className="flex flex-col gap-2">
          <h3 className="text-[13px] font-medium text-muted">{text.recent}</h3>
          <div className="grid grid-cols-8 gap-2 p-0.5">
            {recent.map((hex) => {
              const selected = value !== null && value.toLowerCase() === hex
              return (
                <button
                  key={hex}
                  type="button"
                  aria-pressed={selected}
                  aria-label={hex}
                  title={hex}
                  onClick={() => commitHex(hex)}
                  className={`aspect-square ${ringBase} ${selected ? ringSelected : ''}`}
                  style={{ backgroundColor: hex }}
                />
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}
