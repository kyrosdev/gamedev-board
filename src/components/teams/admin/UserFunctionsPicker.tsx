import { Check, Plus } from 'lucide-react'
import { useSetUserFunctions, type TeamIndex } from '../../../api/teams'
import { useT } from '../../../i18n'
import type { Profile } from '../../../lib/types'
import { Pop } from '../../ui/Pop'
import { FunctionChip } from '../FunctionChip'

function CheckBox({ on }: { on: boolean }) {
  return (
    <span
      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${on ? 'border-accent bg-accent text-white' : 'border-line-strong'}`}
    >
      {on ? <Check size={12} strokeWidth={3} /> : null}
    </span>
  )
}

/**
 * The person's function chips (or "+ Função") as a button; it opens a
 * multi-select of every function, grouped by area. Site admins only.
 */
export function UserFunctionsPicker({ user, team }: { user: Pick<Profile, 'id' | 'display_name'>; team: TeamIndex }) {
  const t = useT()
  const ta = t.teamsAdmin
  const set = useSetUserFunctions()
  const mine = team.functionsOf(user.id)
  const ids = new Set(mine.map((f) => f.id))

  // Buttons stay disabled while a write runs: each call diffs against the server, so
  // overlapping calls could try to delete the same link twice and fail.
  const toggle = (id: string) =>
    set.mutate({ userId: user.id, functionIds: ids.has(id) ? [...ids].filter((x) => x !== id) : [...ids, id] })

  return (
    <Pop
      title={ta.functionsOf(user.display_name)}
      width="w-72"
      trigger={
        <button
          type="button"
          aria-label={ta.editFunctionsOf(user.display_name)}
          title={ta.editFunctionsOf(user.display_name)}
          className="-ml-1 mt-1.5 flex max-w-full flex-wrap items-center gap-1 rounded-md p-1 text-left outline-none transition-colors hover:bg-hover focus-visible:ring-2 focus-visible:ring-accent"
        >
          {mine.length ? (
            mine.map((f) => <FunctionChip key={f.id} fn={f} />)
          ) : (
            <span className="inline-flex h-5 items-center gap-1 px-0.5 text-xs text-faint">
              <Plus size={13} /> {ta.addFunction}
            </span>
          )}
        </button>
      }
    >
      {team.functions.length === 0 ? (
        <p className="px-1 py-3 text-sm text-faint">{ta.noFunctionsToPick}</p>
      ) : (
        <div className="space-y-2">
          {team.areas.map((area) => {
            const fns = team.functions.filter((f) => f.area_id === area.id)
            if (!fns.length) return null
            return (
              <div key={area.id}>
                <p className="px-1 pb-1 text-xs text-faint">{area.name}</p>
                <ul className="space-y-0.5">
                  {fns.map((f) => {
                    const on = ids.has(f.id)
                    return (
                      <li key={f.id}>
                        <button
                          type="button"
                          aria-pressed={on}
                          disabled={set.isPending}
                          onClick={() => toggle(f.id)}
                          className="flex w-full items-center gap-2 rounded-md p-1 text-left hover:bg-hover disabled:pointer-events-none"
                        >
                          <CheckBox on={on} />
                          <FunctionChip fn={f} size="md" />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
        </div>
      )}
    </Pop>
  )
}
