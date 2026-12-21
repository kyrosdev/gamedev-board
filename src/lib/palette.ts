import { isHex, readableInk } from './color'

// Fixed palettes. Keys are stored in the database; colors live only here.

export const BOARD_BACKGROUNDS = {
  slate: { name: 'Grafite', color: 'oklch(0.4 0.025 260)' },
  moss: { name: 'Musgo', color: 'oklch(0.43 0.07 135)' },
  ocean: { name: 'Oceano', color: 'oklch(0.44 0.08 235)' },
  plum: { name: 'Ameixa', color: 'oklch(0.42 0.07 330)' },
  ember: { name: 'Brasa', color: 'oklch(0.47 0.11 42)' },
  sand: { name: 'Areia', color: 'oklch(0.48 0.06 75)' },
  pine: { name: 'Pinho', color: 'oklch(0.4 0.06 175)' },
  rose: { name: 'Rosa', color: 'oklch(0.46 0.09 10)' },
} as const
export type BoardBackground = keyof typeof BOARD_BACKGROUNDS
export const BOARD_BACKGROUND_KEYS = Object.keys(BOARD_BACKGROUNDS) as BoardBackground[]

export const LABEL_COLORS = {
  green: { name: 'Verde', color: 'oklch(0.76 0.13 150)' },
  yellow: { name: 'Amarelo', color: 'oklch(0.86 0.14 95)' },
  orange: { name: 'Laranja', color: 'oklch(0.78 0.14 60)' },
  red: { name: 'Vermelho', color: 'oklch(0.7 0.16 25)' },
  purple: { name: 'Roxo', color: 'oklch(0.73 0.12 305)' },
  blue: { name: 'Azul', color: 'oklch(0.73 0.12 250)' },
  sky: { name: 'Céu', color: 'oklch(0.81 0.09 220)' },
  lime: { name: 'Lima', color: 'oklch(0.85 0.15 125)' },
  pink: { name: 'Rosa', color: 'oklch(0.79 0.12 350)' },
  gray: { name: 'Cinza', color: 'oklch(0.76 0.01 265)' },
} as const
export type LabelColor = keyof typeof LABEL_COLORS
export const LABEL_COLOR_KEYS = Object.keys(LABEL_COLORS) as LabelColor[]
/** Ink used on top of label and cover colors. */
export const LABEL_INK = 'oklch(0.22 0.02 265)'

export const AVATAR_COLORS = {
  slate: 'oklch(0.5 0.03 260)',
  red: 'oklch(0.55 0.17 25)',
  orange: 'oklch(0.57 0.15 50)',
  amber: 'oklch(0.56 0.12 80)',
  green: 'oklch(0.53 0.12 150)',
  teal: 'oklch(0.53 0.09 190)',
  blue: 'oklch(0.54 0.15 255)',
  violet: 'oklch(0.54 0.14 300)',
  pink: 'oklch(0.56 0.15 350)',
} as const
export type AvatarColor = keyof typeof AVATAR_COLORS

export function avatarColor(key: string | null | undefined): string {
  if (key && /^#[0-9a-fA-F]{6}$/.test(key)) return key
  return AVATAR_COLORS[(key ?? 'slate') as AvatarColor] ?? AVATAR_COLORS.slate
}

// Stored colors are a palette key or any #rrggbb (custom color picker).


const LABEL_CSS: Record<string, string> = Object.fromEntries(
  Object.entries(LABEL_COLORS).map(([k, v]) => [k, v.color]),
)

/** CSS color of a label or cover value (palette key or hex). */
export function labelCss(value: string | null | undefined): string {
  if (!value) return LABEL_COLORS.gray.color
  if (isHex(value)) return value
  return LABEL_CSS[value] ?? LABEL_COLORS.gray.color
}

/** Black or white ink, whichever reads better on the label color. */
export function labelInkFor(value: string | null | undefined): string {
  return readableInk(labelCss(value))
}

/** Color name for a value: palette name, or the hex code for custom colors. */
export function colorName(value: string, names: Record<string, string>): string {
  return isHex(value) ? value.toUpperCase() : (names[value] ?? value)
}

export const LABEL_SWATCHES = LABEL_COLOR_KEYS.map((key) => ({ key, color: LABEL_COLORS[key].color }))
export const AVATAR_SWATCHES = (Object.keys(AVATAR_COLORS) as AvatarColor[]).map((key) => ({ key, color: AVATAR_COLORS[key] }))
