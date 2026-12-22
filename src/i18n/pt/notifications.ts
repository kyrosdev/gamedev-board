// Strings for the notification bell, its panel and @mentions in comments.
// English mirror in ../en/notifications.ts (same shape, checked by the compiler).
export const notificationsNs = {
  notifications: {
    title: 'Notificações',
    /** Accessible name of the bell, with the unread count. */
    bell: (n: number) => (n === 0 ? 'Notificações' : n === 1 ? 'Notificações, 1 não lida' : `Notificações, ${n} não lidas`),
    unread: (n: number) => (n === 1 ? '1 não lida' : `${n} não lidas`),
    allRead: 'Tudo lido',
    markAll: 'Marcar tudo como lido',
    unreadDot: 'Não lida',
    emptyTitle: 'Nada por aqui',
    emptyBody: 'Quando alguém te marcar, comentar num cartão seu ou te passar uma tarefa, aparece aqui.',
    mention: (who: string) => `${who} mencionou você`,
    comment: (who: string) => `${who} comentou`,
    assigned: (who: string) => `${who} colocou você no cartão`,
    functionTask: (fn: string | null) => (fn ? `Nova tarefa para ${fn}` : 'Nova tarefa para a sua função'),
    dueSoon: (hours: number) => (hours < 1 ? 'Vence em menos de 1 h' : `Vence em ${hours} h`),
    overdue: 'Atrasado',
    /** Toast for several new notifications at once. */
    many: (n: number) => `${n} notificações novas`,
    open: 'Abrir',
    shortcut: 'Abrir as notificações',
    /** Accessible name of the @mention suggestion list. */
    mentionList: 'Pessoas para marcar',
    desktopTitle: 'Avisos no PC',
    desktopHint: 'Ligados: aparecem no PC quando o site está em outra aba ou minimizado.',
    desktopBlocked: 'Bloqueados pelo navegador. Libere em Notificações, no cadeado da barra de endereço.',
    desktopHintOff: 'Ative para ver os avisos no PC quando o site estiver em outra aba ou minimizado.',
    desktopOn: 'Ativar',
    desktopOff: 'Desligar',
    desktopReadyTitle: 'Avisos no PC ligados',
    desktopReadyBody: 'Você vai ver aqui as notificações do Gamedev Board.',
  },
}
