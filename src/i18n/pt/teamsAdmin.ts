// Admin page: areas, functions and who has which function; Members page chips.
// English mirror in ../en/teamsAdmin.ts (same shape, checked by the compiler).
export const teamsAdminNs = {
  teamsAdmin: {
    title: 'Ramos e funções',
    intro: 'O ramo é a área de um cartão (Programação, Interface...). A função é o que cada pessoa faz (Scripter, Builder...). Cada função fica dentro de um ramo e usa a cor dele.',
    areaCount: (n: number) => `${n} ${n === 1 ? 'ramo' : 'ramos'}`,
    functionCount: (n: number) => `${n} ${n === 1 ? 'função' : 'funções'}`,
    noAreas: 'Nenhum ramo ainda. Crie o primeiro para separar os cartões por área.',
    noFunctionsInArea: 'Nenhuma função neste ramo',
    // Area actions and dialog
    newArea: 'Novo ramo',
    editArea: 'Editar ramo',
    areaActions: (name: string) => `Ações do ramo ${name}`,
    areaName: 'Nome do ramo',
    color: 'Cor',
    moveUp: 'Mover para cima',
    moveDown: 'Mover para baixo',
    deleteArea: 'Excluir ramo',
    deleteAreaTitle: (name: string) => `Excluir o ramo ${name}?`,
    deleteAreaText: (functions: number) =>
      (functions === 0
        ? ''
        : functions === 1
          ? 'A função deste ramo também é excluída e sai de quem a tinha. '
          : `As ${functions} funções deste ramo também são excluídas e saem de quem as tinha. `) +
      'Os cartões deste ramo ficam sem ramo.',
    areaDeleted: 'Ramo excluído',
    // Function actions and dialog
    newFunction: 'Nova função',
    editFunction: 'Editar função',
    functionActions: (name: string) => `Ações da função ${name}`,
    functionName: 'Nome da função',
    deleteFunction: 'Excluir função',
    deleteFunctionTitle: (name: string) => `Excluir a função ${name}?`,
    deleteFunctionText: 'Quem tem essa função perde ela. Os cartões não mudam.',
    functionDeleted: 'Função excluída',
    create: 'Criar',
    nameRequired: 'Dê um nome.',
    // Functions of a person (account list)
    functionsOf: (name: string) => `Funções de ${name}`,
    editFunctionsOf: (name: string) => `Editar funções de ${name}`,
    addFunction: 'Função',
    noFunctionsToPick: 'Nenhuma função criada ainda. Crie ramos e funções em Ramos e funções, mais abaixo.',
  },
}
