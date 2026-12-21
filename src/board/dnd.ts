// Drag data shapes shared by lists, cards and the board monitor.

export type DragData =
  | { type: 'card'; cardId: string; listId: string }
  | { type: 'list'; listId: string }
  | { type: 'list-cards'; listId: string }

export function asDragData(data: Record<string | symbol, unknown>): DragData | null {
  const t = data.type
  if (t === 'card' || t === 'list' || t === 'list-cards') return data as unknown as DragData
  return null
}
