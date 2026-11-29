<script setup lang="ts">
/**
 * A number field that keeps what is being typed. The value it is given is shown when the
 * field is not in use; while it has focus the text belongs to the person typing, however
 * often the screen around it is redrawn. The new value is handed over when the field is left
 * or Enter is pressed.
 */
const props = defineProps<{
  id: string
  value: number
  min?: number
  max?: number
  step?: number
  disabled?: boolean
  inputmode?: 'numeric' | 'decimal'
}>()
const emit = defineEmits<{ commit: [value: string] }>()

const text = ref(String(props.value))
const editing = ref(false)
watch(
  () => props.value,
  (value) => {
    if (!editing.value) text.value = String(value)
  },
)
function leave() {
  editing.value = false
  // Whatever was refused or rounded shows as it now stands.
  text.value = String(props.value)
}
</script>

<template>
  <input
    :id="id"
    v-model="text"
    type="number"
    :min="min"
    :max="max"
    :step="step"
    :inputmode="inputmode ?? 'decimal'"
    :disabled="disabled"
    @focus="editing = true"
    @change="emit('commit', text)"
    @blur="nextTick(leave)"
  />
</template>
