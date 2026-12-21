// Shared words for areas ("ramos") and team functions ("funções").
// English mirror in ../en/teams.ts (same shape, checked by the compiler).
export const teamsNs = {
  teams: {
    area: 'Ramo',
    areas: 'Ramos',
    /** A card without an area (chip, picker, filters). */
    noArea: 'Sem ramo',
    /** Tooltip of an area chip. */
    areaTitle: (name: string) => `Ramo: ${name}`,
    /** Tooltip of a function chip: "Scripter · Programação". */
    functionTitle: (fn: string, area: string) => `${fn} · ${area}`,
  },
}
