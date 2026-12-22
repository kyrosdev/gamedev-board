import { toast } from 'sonner'
import { useTakeCard } from '../../../api/releases'
import { useT } from '../../../i18n'
import type { MyTask } from '../../../lib/types'

/**
 * "Pegar tarefa" with its success toast (errors are toasted by the
 * MutationCache). Shared by the row button and the row's right-click menu.
 * Uses the promise, not mutate callbacks: the row leaves the list at once
 * (optimistic), and callbacks of an unmounted observer never run.
 */
export function useTakeTask() {
  const t = useT().teamsFor
  const take = useTakeCard()
  return {
    take: (card: MyTask) =>
      void take.mutateAsync(card).then(
        () => toast.success(t.taken(card.title)),
        () => {},
      ),
    /** Id of the card being taken, or null. */
    pendingId: take.isPending ? (take.variables?.id ?? null) : null,
  }
}
