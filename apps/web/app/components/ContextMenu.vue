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
    buttons()[0]?.focus()
  },
)

function onKey(e: KeyboardEvent) {
  const all = buttons()
  const at = all.indexOf(document.activeElement as HTMLButtonElement)
  const go = (i: number) => {
    e.preventDefault()
    all[(i + all.length) % all.length]?.focus()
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
onMounted(() => {
  window.addEventListener('pointerdown', away, true)
  window.addEventListener('wheel', away, true)
  window.addEventListener('resize', away)
  window.addEventListener('blur', away)
})
onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', away, true)
  window.removeEventListener('wheel', away, true)
  window.removeEventListener('resize', away)
  window.removeEventListener('blur', away)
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
