<script setup lang="ts">
import { closeMenu, menu } from '~/lib/menu'

/**
 * The right-click menu. It follows the menu pattern: arrow keys move through it, Enter or
 * Space chooses, Escape closes it and puts focus back where it was.
 */
const list = ref<HTMLElement | null>(null)
const place = reactive({ left: 0, top: 0 })

const buttons = (): HTMLButtonElement[] => [
  ...(list.value?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []),
]

watch(
  () => menu.open,
  async (open) => {
    if (!open) return
    place.left = menu.x
    place.top = menu.y
    await nextTick()
    // Keep the whole menu on the screen.
    const box = list.value?.getBoundingClientRect()
    if (box) {
      place.left = Math.max(8, Math.min(menu.x, window.innerWidth - box.width - 8))
      place.top = Math.max(8, Math.min(menu.y, window.innerHeight - box.height - 8))
    }
    // Focus moves into the menu without the page scrolling to follow it.
    buttons()[0]?.focus({ preventScroll: true })
  },
)

function onKey(e: KeyboardEvent) {
  const all = buttons()
  const at = all.indexOf(document.activeElement as HTMLButtonElement)
  const go = (i: number) => {
    e.preventDefault()
    all[(i + all.length) % all.length]?.focus({ preventScroll: true })
  }
  if (e.key === 'ArrowDown') go(at + 1)
  else if (e.key === 'ArrowUp') go(at - 1)
  else if (e.key === 'Home') go(0)
  else if (e.key === 'End') go(all.length - 1)
  else if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    closeMenu()
  } else if (e.key === 'Tab') {
    closeMenu()
  }
}

function choose(run: () => void) {
  closeMenu()
  run()
}

// A click or a scroll anywhere else puts the menu away.
function away(e: Event) {
  if (menu.open && !list.value?.contains(e.target as Node)) closeMenu(false)
}
// Escape closes the menu wherever the keyboard's focus happens to be.
function escape(e: KeyboardEvent) {
  if (!menu.open || e.key !== 'Escape') return
  e.preventDefault()
  e.stopPropagation()
  closeMenu()
}
onMounted(() => {
  window.addEventListener('pointerdown', away, true)
  window.addEventListener('keydown', escape, true)
  window.addEventListener('wheel', away, true)
  window.addEventListener('resize', away)
})
onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', away, true)
  window.removeEventListener('keydown', escape, true)
  window.removeEventListener('wheel', away, true)
  window.removeEventListener('resize', away)
  closeMenu(false)
})
</script>

<template>
  <div
    v-if="menu.open"
    ref="list"
    class="menu no-print"
    role="menu"
    :aria-label="menu.title"
    :style="{ left: `${place.left}px`, top: `${place.top}px` }"
    data-test="menu"
    @keydown="onKey"
    @contextmenu.prevent
  >
    <p class="lb menu-title" aria-hidden="true">{{ menu.title }}</p>
    <button
      v-for="item in menu.items"
      :key="item.label"
      type="button"
      role="menuitem"
      class="menu-item"
      :disabled="item.disabled"
      @click="choose(item.run)"
    >
      {{ item.label }}
    </button>
  </div>
</template>
