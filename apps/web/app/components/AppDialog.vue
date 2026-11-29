<script setup lang="ts">
/**
 * A dialog on the browser's own <dialog>, which keeps focus inside it, closes on Escape and
 * gives focus back to what opened it. Square and flat like the rest of the app.
 */
const props = defineProps<{ open: boolean; title: string; wide?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const el = ref<HTMLDialogElement | null>(null)
const id = useId()

watch(
  () => props.open,
  async (open) => {
    await nextTick()
    if (open && el.value && !el.value.open) el.value.showModal()
    if (!open && el.value?.open) el.value.close()
  },
  { immediate: true },
)

// A click on the backdrop lands on the dialog element itself, outside its content.
function onClick(e: MouseEvent) {
  if (e.target === el.value) el.value?.close()
}
</script>

<template>
  <dialog
    ref="el"
    class="dlg no-print"
    :class="{ 'is-wide': wide }"
    :aria-labelledby="`${id}-title`"
    @close="emit('close')"
    @click="onClick"
  >
    <div class="dlg-body">
      <h2 :id="`${id}-title`" class="dlg-title">{{ title }}</h2>
      <slot />
    </div>
  </dialog>
</template>
