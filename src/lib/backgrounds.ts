import type { CSSProperties } from 'react'
import { BOARD_BACKGROUNDS } from './palette'
import { isHex, relativeLuminance } from './color'

// Board background presets drawn in code (gradients and inline SVG), so
// nothing is hotlinked or bundled from third parties. Stored in
// boards.background as the preset id; palette keys and #rrggbb also work.

const scene = (body: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1600 900' preserveAspectRatio='xMidYMax slice'>${body}</svg>`,
  )}")`

const tile = (body: string, size: number) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'>${body}</svg>`,
  )}")`

export interface BoardPreset {
  id: string
  /** Base color under the artwork. */
  color: string
  image: string
  /** Dark artwork: light text reads on it. */
  dark: boolean
  size?: string
}

export const BOARD_PRESETS: BoardPreset[] = [
  {
    id: 'p-dusk',
    color: '#2a2233',
    dark: true,
    image: [
      scene(
        "<circle cx='1180' cy='430' r='70' fill='#f2b37a' opacity='.85'/>" +
          "<path d='M0 640 L220 520 L420 600 L640 470 L860 580 L1080 500 L1300 590 L1600 480 L1600 900 L0 900Z' fill='#3b2a3d' opacity='.92'/>" +
          "<path d='M0 720 L260 640 L520 700 L760 620 L1020 710 L1280 640 L1600 700 L1600 900 L0 900Z' fill='#251b2a'/>",
      ),
      'linear-gradient(180deg, #4a3557 0%, #a4626a 52%, #e8a27a 100%)',
    ].join(', '),
  },
  {
    id: 'p-forest',
    color: '#16251f',
    dark: true,
    image: [
      scene(
        "<path d='M0 560 L180 430 L330 520 L520 380 L700 500 L880 400 L1080 520 L1260 410 L1440 500 L1600 440 L1600 900 L0 900Z' fill='#2c4a3c'/>" +
          "<path d='M0 660 L240 560 L460 640 L700 540 L940 650 L1180 570 L1400 640 L1600 590 L1600 900 L0 900Z' fill='#1d362b'/>" +
          "<path d='M0 780 L300 700 L620 770 L940 690 L1260 770 L1600 720 L1600 900 L0 900Z' fill='#122219'/>",
      ),
      'linear-gradient(180deg, #4f6f63 0%, #9fb7a4 100%)',
    ].join(', '),
  },
  {
    id: 'p-tide',
    color: '#123241',
    dark: true,
    image: [
      scene(
        "<path d='M0 520 C200 480 400 560 600 520 C800 480 1000 560 1200 520 C1400 480 1500 520 1600 510 L1600 900 L0 900Z' fill='#1f5566' opacity='.9'/>" +
          "<path d='M0 640 C220 600 420 680 640 640 C860 600 1060 680 1280 640 C1440 610 1540 640 1600 630 L1600 900 L0 900Z' fill='#17445a'/>" +
          "<path d='M0 760 C240 720 480 800 720 760 C960 720 1200 800 1440 760 L1600 750 L1600 900 L0 900Z' fill='#0f3346'/>",
      ),
      'linear-gradient(180deg, #2f6f80 0%, #7fb3b8 100%)',
    ].join(', '),
  },
  {
    id: 'p-night',
    color: '#0f1522',
    dark: true,
    image: [
      scene(
        "<g fill='#1b2436'><rect x='60' y='560' width='160' height='340'/><rect x='250' y='480' width='120' height='420'/><rect x='400' y='600' width='190' height='300'/><rect x='620' y='420' width='140' height='480'/><rect x='790' y='540' width='210' height='360'/><rect x='1030' y='460' width='130' height='440'/><rect x='1190' y='580' width='170' height='320'/><rect x='1390' y='500' width='150' height='400'/></g>" +
          "<g fill='#f2c879' opacity='.55'><rect x='280' y='520' width='10' height='14'/><rect x='320' y='560' width='10' height='14'/><rect x='650' y='470' width='10' height='14'/><rect x='700' y='540' width='10' height='14'/><rect x='1060' y='500' width='10' height='14'/><rect x='1100' y='580' width='10' height='14'/><rect x='1420' y='540' width='10' height='14'/><rect x='840' y='600' width='10' height='14'/><rect x='120' y='620' width='10' height='14'/><rect x='1240' y='640' width='10' height='14'/></g>",
      ),
      'linear-gradient(180deg, #0c1220 0%, #24304a 100%)',
    ].join(', '),
  },
  {
    id: 'p-ember',
    color: '#1d1514',
    dark: true,
    image: [
      tile(
        "<circle cx='12' cy='18' r='1.4' fill='#f08a4b' opacity='.5'/><circle cx='64' cy='52' r='1' fill='#f5b062' opacity='.4'/><circle cx='38' cy='80' r='1.8' fill='#e5643a' opacity='.35'/><circle cx='86' cy='12' r='1' fill='#f5b062' opacity='.3'/>",
        96,
      ),
      'radial-gradient(120% 80% at 50% 110%, #6b2a1c 0%, #2a1a17 55%, #161112 100%)',
    ].join(', '),
    size: '96px 96px, cover',
  },
  {
    id: 'p-blueprint',
    color: '#173a5e',
    dark: true,
    image: [
      tile("<path d='M0 0 H120 M0 0 V120' fill='none' stroke='#9cc3e6' stroke-opacity='.28' stroke-width='1.5'/>", 120),
      tile("<path d='M0 0 H24 M0 0 V24' fill='none' stroke='#9cc3e6' stroke-opacity='.12'/>", 24),
      'linear-gradient(180deg, #1c4570 0%, #143254 100%)',
    ].join(', '),
    size: '120px 120px, 24px 24px, cover',
  },
  {
    id: 'p-pixels',
    color: '#26303a',
    dark: true,
    image: [
      tile(
        "<rect width='16' height='16' fill='#2f3b47'/><rect x='16' y='16' width='16' height='16' fill='#2f3b47'/><rect x='32' width='16' height='16' fill='#34424f' opacity='.7'/><rect y='32' width='16' height='16' fill='#3a4a58' opacity='.5'/><rect x='48' y='48' width='16' height='16' fill='#2b3540'/>",
        64,
      ),
      'linear-gradient(180deg, #26303a, #1d252d)',
    ].join(', '),
    size: '64px 64px, cover',
  },
  {
    id: 'p-dunes',
    color: '#e8b98a',
    dark: false,
    image: [
      scene(
        "<path d='M0 600 C300 520 520 640 820 560 C1100 490 1320 600 1600 540 L1600 900 L0 900Z' fill='#d9a873'/>" +
          "<path d='M0 700 C260 640 560 760 900 680 C1180 620 1400 720 1600 680 L1600 900 L0 900Z' fill='#c48f5c'/>" +
          "<path d='M0 800 C340 760 680 840 1000 790 C1260 750 1460 800 1600 790 L1600 900 L0 900Z' fill='#a9744a'/>",
      ),
      'linear-gradient(180deg, #f3d9b1 0%, #e8b98a 100%)',
    ].join(', '),
  },
  {
    id: 'p-snow',
    color: '#dfe7ee',
    dark: false,
    image: [
      scene(
        "<path d='M0 600 L240 420 L400 520 L620 360 L860 540 L1060 430 L1300 560 L1600 420 L1600 900 L0 900Z' fill='#c9d6e2'/>" +
          "<path d='M0 740 L320 640 L640 720 L980 630 L1300 720 L1600 660 L1600 900 L0 900Z' fill='#b3c3d2'/>",
      ),
      'linear-gradient(180deg, #eef3f7 0%, #d5e0ea 100%)',
    ].join(', '),
  },
  {
    id: 'p-paper',
    color: '#ece6da',
    dark: false,
    image: [
      tile("<circle cx='2' cy='2' r='1.2' fill='#8a7f6c' opacity='.35'/>", 22),
      'linear-gradient(180deg, #f3eee4 0%, #e6dfd1 100%)',
    ].join(', '),
    size: '22px 22px, cover',
  },
]

const PRESETS = new Map(BOARD_PRESETS.map((p) => [p.id, p]))

/** Style and darkness for a board background value (preset id, palette key or hex). */
export function backgroundStyle(value: string | null | undefined): { style: CSSProperties; dark: boolean } {
  const v = value ?? 'slate'
  const preset = PRESETS.get(v)
  if (preset) {
    return {
      style: {
        backgroundColor: preset.color,
        backgroundImage: preset.image,
        backgroundSize: preset.size ?? 'cover',
        backgroundPosition: 'center bottom',
      },
      dark: preset.dark,
    }
  }
  if (isHex(v)) return { style: { backgroundColor: v }, dark: relativeLuminance(v) < 0.35 }
  const color = BOARD_BACKGROUNDS[v as keyof typeof BOARD_BACKGROUNDS]?.color ?? BOARD_BACKGROUNDS.slate.color
  return { style: { backgroundColor: color }, dark: true }
}

/** Same, with an uploaded image (signed URL) on top when there is one. */
export function boardSurface(value: string | null | undefined, imageUrl: string | null | undefined) {
  const base = backgroundStyle(value)
  if (!imageUrl) return base
  return {
    style: {
      backgroundColor: base.style.backgroundColor,
      backgroundImage: `url("${imageUrl}")`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    } satisfies CSSProperties,
    // Photos vary; chrome over them uses its own translucent dark surfaces.
    dark: true,
  }
}
