import { reactive } from 'vue'

/**
 * The menu that opens where you right-click something on a drawing: a piece of track, a
 * hill, an edge of the table. One menu for the whole app, shown by `ContextMenu.vue`.
 *
 * Everything in a menu can also be done from the panels beside the drawing; the menu is a
 * shorter way to it, never the only way.
 */
export interface MenuItem {
  label: string
  run: () => void
  disabled?: boolean
}

export const menu = reactive({
  open: false,
  x: 0,
  y: 0,
  /** What the menu is about, read out when it opens: "5 in straight", "hill 1". */
  title: '',
  items: [] as MenuItem[],
  /** Where focus goes back to when the menu closes. */
  returnTo: null as HTMLElement | SVGElement | null,
})

/** Opens the menu at a point on the screen. With no items it does nothing. */
export function openMenu(at: { x: number; y: number }, title: string, items: MenuItem[]): void {
  if (items.length === 0) return
  const active = document.activeElement
  menu.returnTo = active instanceof HTMLElement || active instanceof SVGElement ? active : null
  menu.x = at.x
  menu.y = at.y
  menu.title = title
  menu.items = items
  menu.open = true
}

export function closeMenu(refocus = true): void {
  if (!menu.open) return
  menu.open = false
  // Focus goes back where it was, and the page stays where it is.
  if (refocus) menu.returnTo?.focus?.({ preventScroll: true })
  menu.returnTo = null
}

/**
 * Where a context-menu event happened. A menu asked for from the keyboard (the menu key, or
 * Shift+F10) has no pointer, so it opens at the middle of the thing that has focus.
 */
export function menuPoint(event: MouseEvent): { x: number; y: number; byKeyboard: boolean } {
  const byKeyboard = event.button !== 2 && event.clientX === 0 && event.clientY === 0
  if (!byKeyboard && (event.clientX || event.clientY)) {
    return {
      x: event.clientX,
      y: event.clientY,
      byKeyboard: event.button !== 2 && event.detail === 0,
    }
  }
  const box = (event.target as Element | null)?.getBoundingClientRect()
  return {
    x: box ? box.left + box.width / 2 : 40,
    y: box ? box.top + box.height / 2 : 40,
    byKeyboard: true,
  }
}

/** Where a menu opened from a button appears: just under the button. */
export function underButton(event: Event): { x: number; y: number } {
  const box = (event.currentTarget as Element).getBoundingClientRect()
  return { x: box.left, y: box.bottom + 4 }
}
