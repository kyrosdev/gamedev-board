import type { templatesNs as Pt } from '../pt/templates'

export const templatesNs: typeof Pt = {
  templates: {
    title: 'Card templates',
    composerButton: 'Template',
    composerHint: 'Create a card from a template',
    pickTitle: 'Create from template',
    pickWithTitle: (title: string) => `Title: "${title}"`,
    pickerEmpty: 'No templates in this workspace yet.',
    pickerEmptyHint: 'Open a card and use "Save as template", or add the suggested ones in settings.',
    manage: 'Manage templates',
    creating: 'Creating card...',
    summary: (checklists: number, items: number) =>
      checklists === 0
        ? 'No checklists'
        : `${checklists} ${checklists === 1 ? 'checklist' : 'checklists'}, ${items} ${items === 1 ? 'item' : 'items'}`,
    sectionHint: 'A template keeps the title, description, cover, area, "For" and checklists. Use it from the Template button when adding a card.',
    sectionEmpty: 'No templates yet. To make one, open a card and use "Save as template" under Actions, or start with the suggested ones.',
    addSuggested: 'Add suggested templates',
    suggestedAdded: (n: number) => (n === 1 ? '1 template added' : `${n} templates added`),
    suggestedNone: 'The suggested templates are already in the list.',
    rename: 'Rename',
    renameTitle: 'Rename template',
    nameLabel: 'Template name',
    delete: 'Delete',
    deleteTitle: 'Delete template?',
    deleteText: (name: string) =>
      `The template "${name}" goes away for the whole workspace. Cards made from it stay as they are.`,
    deleteConfirm: 'Delete template',
    actions: 'Template actions',
    saveAs: 'Save as template',
    saveHint: 'Keeps the title, description, cover, area, "For" and checklists (items unchecked). Labels, members, dates and attachments are left out.',
    saved: (name: string) => `Template "${name}" saved`,
    errors: {
      notFound: 'This template no longer exists.',
      otherWorkspace: 'This template belongs to another workspace.',
      listNotFound: 'The list no longer exists.',
    },
    suggested: [
      {
        name: 'Bug',
        title: 'Fix bug',
        checklists: [{ title: 'Steps', items: ['Reproduce', 'Fix', 'Test'] }],
      },
      {
        name: 'New weapon or item',
        title: 'New weapon or item',
        checklists: [
          { title: 'Production', items: ['3D model', 'Animation', 'Script', 'VFX and sound', 'Balancing', 'Test'] },
        ],
      },
      {
        name: 'New NPC or enemy',
        title: 'New NPC or enemy',
        checklists: [{ title: 'Production', items: ['Model', 'Rig and animations', 'AI', 'Drops', 'Test'] }],
      },
      {
        name: 'New UI screen',
        title: 'New UI screen',
        checklists: [{ title: 'Production', items: ['Layout', 'Art', 'Script', 'Mobile', 'Test'] }],
      },
    ],
  },
}
