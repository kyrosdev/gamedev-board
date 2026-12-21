// Game update strings for the card side: CardModal, pickers, CardTile chip, activity text, list done menu.
// English mirror in ../en/releaseCard.ts (same shape, checked by the compiler).
export const releaseCardNs = {
  releaseCard: {
    /** Picker: no open update to choose. */
    noOpen: 'Nenhum update aberto.',
    manage: 'Gerenciar updates',
    /** Tooltip of the chip on a card tile. */
    chipTitle: (update: string) => `Update: ${update}`,
    /** Quick add: where the new card goes while an update is focused. */
    composerTo: 'Entra no update',
    /** "N hidden" line of a list when the update focus (or focus and filter) hides cards. */
    hiddenByFocus: (n: number) => (n === 1 ? '1 cartão fora do foco' : `${n} cartões fora do foco`),
    hiddenByBoth: (n: number) => (n === 1 ? '1 cartão oculto pelo filtro ou foco' : `${n} cartões ocultos pelo filtro ou foco`),
    markDone: 'Marcar como lista de concluídos',
    unmarkDone: 'Desmarcar lista de concluídos',
    activitySet: (card: string, to: string) => `colocou ${card} no update ${to}`,
    activityMoved: (card: string, from: string, to: string) => `moveu ${card} do update ${from} para ${to}`,
    activityRemoved: (card: string, from: string) => `tirou ${card} do update ${from}`,
  },
}
