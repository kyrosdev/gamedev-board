import { Archive, CircleCheck, CircleOff, Link, Maximize2 } from 'lucide-react'
import { toast } from 'sonner'
import { useUpdateCard } from '../api/board'
import { requestCompleteCard } from '../card/completeCard'
import { MenuItem, MenuSeparator } from '../components/ui/Menu'
import { useT } from '../i18n'
import { isCardDone } from '../lib/done'
import type { BoardCard } from '../lib/types'

/**
 * Right-click actions of a card tile. Mounted only while the menu is open; the
 * update mutation keeps running after it closes (its cache handlers live in
 * the mutation options). Delete is left out: the card modal only offers it for
 * archived cards, and archived cards are not shown as tiles. Viewers
 * (`canEdit` false) only get Open and Copy link.
 */
export function CardMenuItems({
  card,
  onOpen,
  listDone,
  canEdit,
}: {
  card: BoardCard
  onOpen: () => void
  /** The card's list is a done list. */
  listDone: boolean
  canEdit: boolean
}) {
  const t = useT()
  const update = useUpdateCard(card.board_id)

  const copyLink = () => {
    // HashRouter: the card route lives after the hash.
    const url = `${location.origin}${location.pathname}#/b/${card.board_id}/c/${card.id}`
    navigator.clipboard.writeText(url).then(
      () => toast.success(t.ctxCards.linkCopied),
      () => toast.error(t.ctxCards.copyFailed),
    )
  }

  return (
    <>
      {/* Let the menu hand focus back first, then open the modal. */}
      <MenuItem icon={<Maximize2 size={16} />} onSelect={() => requestAnimationFrame(onOpen)}>
        {t.ctxCards.open}
      </MenuItem>
      <MenuItem icon={<Link size={16} />} onSelect={copyLink}>
        {t.ctxCards.copyLink}
      </MenuItem>
      {canEdit ? (
        <>
          {/* Same done rule as the update page's check button. */}
          {!isCardDone(card, { is_done: listDone }) ? (
            // After the menu closes: the done list picker may open a dialog.
            <MenuItem icon={<CircleCheck size={16} />} onSelect={() => requestAnimationFrame(() => void requestCompleteCard(card))}>
              {t.ctxCards.complete}
            </MenuItem>
          ) : null}
          {card.due_at ? (
            <MenuItem
              icon={card.due_done ? <CircleOff size={16} /> : <CircleCheck size={16} />}
              onSelect={() => update.mutate({ cardId: card.id, patch: { due_done: !card.due_done } })}
            >
              {card.due_done ? t.ctxCards.unmarkDueDone : t.ctxCards.markDueDone}
            </MenuItem>
          ) : null}
          <MenuSeparator />
          <MenuItem
            icon={<Archive size={16} />}
            onSelect={() => update.mutate({ cardId: card.id, patch: { archived_at: new Date().toISOString() } })}
          >
            {t.card.archive}
          </MenuItem>
        </>
      ) : null}
    </>
  )
}
