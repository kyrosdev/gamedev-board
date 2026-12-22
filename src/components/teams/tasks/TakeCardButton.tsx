import { UserPlus } from 'lucide-react'
import { Button } from '../../ui/Button'
import { useT } from '../../../i18n'
import type { MyTask } from '../../../lib/types'
import { useTakeTask } from './useTakeTask'

/**
 * "Pegar tarefa" on a row of "Para a sua função": adds me as a card member.
 * Sits above the row link (z-10). Render it only for editors of the card's workspace.
 */
export function TakeCardButton({ card }: { card: MyTask }) {
  const t = useT().teamsFor
  const { take, pendingId } = useTakeTask()
  const pending = pendingId === card.id
  return (
    <Button size="sm" className="relative z-10" disabled={pending} onClick={() => take(card)}>
      <UserPlus size={16} />
      {pending ? t.taking : t.take}
    </Button>
  )
}
