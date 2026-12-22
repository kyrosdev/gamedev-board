// Strings for docs/dev-tools-spec.md (templates).
// English mirror in ../en/templates.ts (same shape, checked by the compiler).
export const templatesNs = {
  templates: {
    /** Settings section title and picker title. */
    title: 'Modelos de cartão',
    /** Small button in the card composer. */
    composerButton: 'Modelo',
    composerHint: 'Criar cartão a partir de um modelo',
    pickTitle: 'Criar a partir de modelo',
    /** Picker line when a title was typed in the composer. */
    pickWithTitle: (title: string) => `Título: "${title}"`,
    pickerEmpty: 'Nenhum modelo neste workspace ainda.',
    pickerEmptyHint: 'Abra um cartão e use "Salvar como modelo", ou adicione os sugeridos nas configurações.',
    manage: 'Gerenciar modelos',
    creating: 'Criando cartão...',
    /** "2 checklists, 9 itens" */
    summary: (checklists: number, items: number) =>
      checklists === 0
        ? 'Sem checklists'
        : `${checklists} ${checklists === 1 ? 'checklist' : 'checklists'}, ${items} ${items === 1 ? 'item' : 'itens'}`,
    sectionHint: 'Um modelo guarda título, descrição, capa, ramo, "Para" e checklists. Use no botão Modelo ao criar um cartão.',
    sectionEmpty: 'Nenhum modelo ainda. Para criar um, abra um cartão e use "Salvar como modelo" em Ações, ou comece pelos sugeridos.',
    addSuggested: 'Adicionar modelos sugeridos',
    suggestedAdded: (n: number) => (n === 1 ? '1 modelo adicionado' : `${n} modelos adicionados`),
    suggestedNone: 'Os modelos sugeridos já estão na lista.',
    rename: 'Renomear',
    renameTitle: 'Renomear modelo',
    nameLabel: 'Nome do modelo',
    delete: 'Apagar',
    deleteTitle: 'Apagar modelo?',
    deleteText: (name: string) =>
      `O modelo "${name}" some para todo o workspace. Os cartões criados com ele continuam como estão.`,
    deleteConfirm: 'Apagar modelo',
    actions: 'Ações do modelo',
    /** Card modal, "Ações" group. */
    saveAs: 'Salvar como modelo',
    saveHint: 'Guarda título, descrição, capa, ramo, "Para" e checklists (com os itens desmarcados). Etiquetas, membros, datas e anexos ficam de fora.',
    saved: (name: string) => `Modelo "${name}" salvo`,
    errors: {
      notFound: 'Esse modelo não existe mais.',
      otherWorkspace: 'Esse modelo é de outro workspace.',
      listNotFound: 'A lista não existe mais.',
    },
    /** "Adicionar modelos sugeridos": game dev starters. */
    suggested: [
      {
        name: 'Bug',
        title: 'Corrigir bug',
        checklists: [{ title: 'Etapas', items: ['Reproduzir', 'Corrigir', 'Testar'] }],
      },
      {
        name: 'Nova arma ou item',
        title: 'Nova arma ou item',
        checklists: [
          { title: 'Produção', items: ['Modelo 3D', 'Animação', 'Script', 'Efeitos e som', 'Balanceamento', 'Teste'] },
        ],
      },
      {
        name: 'Novo NPC ou inimigo',
        title: 'Novo NPC ou inimigo',
        checklists: [{ title: 'Produção', items: ['Modelo', 'Rig e animações', 'IA', 'Drops', 'Teste'] }],
      },
      {
        name: 'Nova tela de UI',
        title: 'Nova tela de UI',
        checklists: [{ title: 'Produção', items: ['Layout', 'Arte', 'Script', 'Mobile', 'Teste'] }],
      },
    ] as { name: string; title: string; checklists: { title: string; items: string[] }[] }[],
  },
}
