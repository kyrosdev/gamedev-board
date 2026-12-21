import type { teamsNs as Pt } from '../pt/teams'

export const teamsNs: typeof Pt = {
  teams: {
    area: 'Area',
    areas: 'Areas',
    noArea: 'No area',
    areaTitle: (name: string) => `Area: ${name}`,
    functionTitle: (fn: string, area: string) => `${fn} · ${area}`,
  },
}
