// Color helpers: hex/rgb/hsv conversion, WCAG contrast, stored-value resolution, recent colors.

export interface Rgb {
  r: number
  g: number
  b: number
}
export interface Hsv {
  h: number // 0..360
  s: number // 0..1
  v: number // 0..1
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/

export function isHex(v: string): boolean {
  return HEX_RE.test(v)
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

export function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16)
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const part = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0')
  return `#${part(r)}${part(g)}${part(b)}`
}

export function rgbToHsv({ r, g, b }: Rgb): Hsv {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const d = max - min
  let h = 0
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6
    else if (max === gn) h = (bn - rn) / d + 2
    else h = (rn - gn) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  return { h, s: max === 0 ? 0 : d / max, v: max }
}

export function hsvToRgb({ h, s, v }: Hsv): Rgb {
  const hh = (((h % 360) + 360) % 360) / 60
  const c = v * s
  const x = c * (1 - Math.abs((hh % 2) - 1))
  const m = v - c
  const [r, g, b] =
    hh < 1 ? [c, x, 0] : hh < 2 ? [x, c, 0] : hh < 3 ? [0, c, x] : hh < 4 ? [0, x, c] : hh < 5 ? [x, 0, c] : [c, 0, x]
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 }
}

export function hexToHsv(hex: string): Hsv {
  return rgbToHsv(hexToRgb(hex))
}

export function hsvToHex(hsv: Hsv): string {
  return rgbToHex(hsvToRgb(hsv))
}

const hexCache = new Map<string, string>()
let ctx: CanvasRenderingContext2D | null | undefined

/** Converts any CSS color (hex, oklch(), named, ...) to '#rrggbb' through a canvas. Cached. */
export function cssToHex(color: string): string {
  if (isHex(color)) return color.toLowerCase()
  const cached = hexCache.get(color)
  if (cached) return cached
  let out = '#000000'
  try {
    if (ctx === undefined) {
      const canvas = document.createElement('canvas')
      canvas.width = 1
      canvas.height = 1
      ctx = canvas.getContext('2d', { willReadFrequently: true })
    }
    if (ctx) {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = '#000000'
      ctx.fillStyle = color
      ctx.fillRect(0, 0, 1, 1)
      const d = ctx.getImageData(0, 0, 1, 1).data
      out = rgbToHex({ r: d[0], g: d[1], b: d[2] })
    }
  } catch {
    // Keep the fallback.
  }
  hexCache.set(color, out)
  return out
}

function channel(c: number): number {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

/** WCAG relative luminance of any CSS color. */
export function relativeLuminance(color: string): number {
  const { r, g, b } = hexToRgb(cssToHex(color))
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  const hi = Math.max(la, lb)
  const lo = Math.min(la, lb)
  return (hi + 0.05) / (lo + 0.05)
}

/** Near-black or white, whichever reads better on the given CSS color. */
export function readableInk(color: string): string {
  return contrastRatio(color, '#111111') >= contrastRatio(color, '#ffffff') ? '#111111' : '#ffffff'
}

/** A stored value is a palette key or a hex string; returns the CSS color or null. */
export function resolveColor(value: string | null | undefined, palette: Record<string, string>): string | null {
  if (!value) return null
  if (isHex(value)) return value.toLowerCase()
  return palette[value] ?? null
}

const RECENT_KEY = 'recent-colors'
const RECENT_MAX = 8

export function getRecentColors(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((x): x is string => typeof x === 'string' && isHex(x)).slice(0, RECENT_MAX)
  } catch {
    return []
  }
}

export function pushRecentColor(hex: string): void {
  if (!isHex(hex)) return
  const h = hex.toLowerCase()
  const next = [h, ...getRecentColors().filter((c) => c !== h)].slice(0, RECENT_MAX)
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next))
  } catch {
    // Storage unavailable; recents are best effort.
  }
}
