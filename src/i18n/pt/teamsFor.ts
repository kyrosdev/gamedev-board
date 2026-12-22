// "Para": the team function a card is meant for (card modal, card tile) and
// the "Para a sua função" section of My tasks (docs/funcoes-spec.md).
// English mirror in ../en/teamsFor.ts (same shape, checked by the compiler).
export const teamsForNs = {
  teamsFor: {
    /** Section title in the card modal and prefix of the tile tag. */
    label: 'Para',
    /** Picker item and read-only text when the card is meant for nobody. */
    nobody: 'Ninguém',
    /** Tooltip of the "Para" chip in the card modal (editors). */
    change: 'Mudar para quem é',
    /** Tooltip of the tile tag and of the chip: "Para: Scripter". */
    title: (fn: string) => `Para: ${fn}`,
    /** Hint under the picker: what picking a function does. */
    hint: 'Quem tem essa função vê o cartão em Minhas tarefas até alguém pegar.',
    /** My tasks section title. */
    sectionTitle: 'Para a sua função',
    /** Small text next to the section title. */
    sectionHint: 'Cartões para as suas funções que ainda não têm ninguém.',
    /** Button on each row of the section. */
    take: 'Pegar tarefa',
    /** Button while the request runs. */
    taking: 'Pegando...',
    /** Toast after taking a card. */
    taken: (title: string) => `Você pegou "${title}"`,
  },
}
