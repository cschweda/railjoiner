<script setup lang="ts">
import { EditorView } from '~/editor/EditorView'
import { announce, session } from '~/lib/session'

/**
 * Mounts the plain-TypeScript editor into the page. Nothing per-drag or per-frame passes
 * through Vue: the editor reads the engine's store and is told to redraw on each commit.
 */
const container = ref<HTMLElement | null>(null)
let editor: EditorView | null = null

onMounted(() => {
  if (!container.value) return
  editor = new EditorView(container.value, {
    store: session.store,
    index: () => session.index.value,
    graph: () => session.graph.value,
    readOnly: () => session.readOnly.value,
    announce,
    selectionChanged: (selection) => (session.selection.value = selection),
  })
  session.editor.value = editor
})

// Redraw after anything outside the editor changes the document (undo button, import, another tab).
watch([session.doc, session.index, session.readOnly], () => editor?.render(), { flush: 'post' })

onBeforeUnmount(() => {
  editor?.destroy()
  if (session.editor.value === editor) session.editor.value = null
  editor = null
})
</script>

<template>
  <div
    ref="container"
    class="ed"
    role="application"
    aria-label="track plan"
    aria-describedby="editor-keys"
  ></div>
</template>
