import type { teamsAdminNs as Pt } from '../pt/teamsAdmin'

export const teamsAdminNs: typeof Pt = {
  teamsAdmin: {
    title: 'Areas and functions',
    intro: 'An area is what part of the game a card belongs to (Programming, Interface...). A function is what a person does (Scripter, Builder...). Each function sits inside an area and uses its color.',
    areaCount: (n: number) => `${n} ${n === 1 ? 'area' : 'areas'}`,
    functionCount: (n: number) => `${n} ${n === 1 ? 'function' : 'functions'}`,
    noAreas: 'No areas yet. Create the first one to sort cards by area.',
    noFunctionsInArea: 'No functions in this area',
    newArea: 'New area',
    editArea: 'Edit area',
    areaActions: (name: string) => `Actions for area ${name}`,
    areaName: 'Area name',
    color: 'Color',
    moveUp: 'Move up',
    moveDown: 'Move down',
    deleteArea: 'Delete area',
    deleteAreaTitle: (name: string) => `Delete area ${name}?`,
    deleteAreaText: (functions: number) =>
      (functions === 0
        ? ''
        : functions === 1
          ? 'Its function is deleted too and removed from whoever had it. '
          : `Its ${functions} functions are deleted too and removed from whoever had them. `) +
      'Cards in this area end up with no area.',
    areaDeleted: 'Area deleted',
    newFunction: 'New function',
    editFunction: 'Edit function',
    functionActions: (name: string) => `Actions for function ${name}`,
    functionName: 'Function name',
    deleteFunction: 'Delete function',
    deleteFunctionTitle: (name: string) => `Delete function ${name}?`,
    deleteFunctionText: 'Whoever has this function loses it. Cards do not change.',
    functionDeleted: 'Function deleted',
    create: 'Create',
    nameRequired: 'Enter a name.',
    functionsOf: (name: string) => `${name}'s functions`,
    editFunctionsOf: (name: string) => `Edit ${name}'s functions`,
    addFunction: 'Function',
    noFunctionsToPick: 'No functions yet. Create areas and functions under Areas and functions, further down.',
  },
}
