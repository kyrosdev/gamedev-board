import { ContextMenu as RadixContextMenu, DropdownMenu } from 'radix-ui'
import { createContext, useContext, type ReactNode } from 'react'

// The same MenuItem / MenuSeparator / MenuLabel work inside a "..." Menu and a
// right-click ContextMenu, so one list of actions can serve both.
type Kind = 'dropdown' | 'context'
const KindContext = createContext<Kind>('dropdown')

const contentClass = 'anim-pop z-50 min-w-48 rounded-xl border border-line bg-surface p-1 shadow-pop outline-none'
const itemClass = 'flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-sm outline-none select-none data-[highlighted]:bg-hover'

export function Menu({ trigger, children, align = 'end' }: { trigger: ReactNode; children: ReactNode; align?: 'start' | 'end' }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          sideOffset={6}
          collisionPadding={8}
          className={contentClass}
          // Portal events bubble through the React tree: keep a right-click in an open
          // "..." menu from also opening the row's right-click menu around it.
          onContextMenu={(e) => e.stopPropagation()}
        >
          <KindContext.Provider value="dropdown">{children}</KindContext.Provider>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

/**
 * Right-click (and long-press on touch) menu around `children`, which must be a
 * single element that accepts a ref and event props. `menu` holds MenuItem etc.
 * With `disabled` or no `menu`, children render as they are.
 */
export function ContextMenu({ children, menu, disabled }: { children: ReactNode; menu: ReactNode; disabled?: boolean }) {
  if (disabled || !menu) return <>{children}</>
  return (
    <RadixContextMenu.Root modal={false}>
      <RadixContextMenu.Trigger asChild>{children}</RadixContextMenu.Trigger>
      <RadixContextMenu.Portal>
        <RadixContextMenu.Content collisionPadding={8} className={contentClass}>
          <KindContext.Provider value="context">{menu}</KindContext.Provider>
        </RadixContextMenu.Content>
      </RadixContextMenu.Portal>
    </RadixContextMenu.Root>
  )
}

export function MenuItem({
  children,
  onSelect,
  danger,
  icon,
}: {
  children: ReactNode
  onSelect: () => void
  danger?: boolean
  icon?: ReactNode
}) {
  const Item = useContext(KindContext) === 'context' ? RadixContextMenu.Item : DropdownMenu.Item
  return (
    <Item onSelect={onSelect} className={`${itemClass} ${danger ? 'text-danger' : 'text-fg'}`}>
      {icon ? <span className={danger ? 'text-danger' : 'text-muted'}>{icon}</span> : null}
      {children}
    </Item>
  )
}

export function MenuSeparator() {
  const Separator = useContext(KindContext) === 'context' ? RadixContextMenu.Separator : DropdownMenu.Separator
  return <Separator className="my-1 h-px bg-line" />
}

export function MenuLabel({ children }: { children: ReactNode }) {
  const Label = useContext(KindContext) === 'context' ? RadixContextMenu.Label : DropdownMenu.Label
  return <Label className="px-2 pt-1.5 pb-1 text-xs text-faint">{children}</Label>
}
