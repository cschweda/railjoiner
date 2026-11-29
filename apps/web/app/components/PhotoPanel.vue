<script setup lang="ts">
import type { PhotoJob, Scene3D } from '@railjoiner/render3d'
import { slug } from '~/lib/session'

/**
 * "Render a photo": path-traces the 3D view as it is now and offers the picture as a PNG.
 * Used wherever there is a 3D view: the scenery screen, and the run screen with its trains.
 */
const props = defineProps<{
  /** The scene to photograph, or null when no 3D view is showing. */
  scene: () => Scene3D | null
  /** The layout's name, for the file name. */
  name: string
}>()
const emit = defineEmits<{ start: []; end: [] }>()

const passes = ref(24)
const busy = ref(false)
const status = ref('')
const photo = ref<{ url: string; size: string } | null>(null)
let job: PhotoJob | null = null

function drop() {
  if (photo.value) URL.revokeObjectURL(photo.value.url)
  photo.value = null
}

async function take(count = passes.value) {
  const scene = props.scene()
  if (!scene || busy.value) return
  busy.value = true
  status.value = 'loading the photo renderer…'
  drop()
  emit('start')
  try {
    const { renderPhoto } = await import('@railjoiner/render3d')
    let told = -1
    job = renderPhoto(scene, {
      passes: count,
      // Said in tenths, so a screen reader is not told about every pass.
      onProgress: (done, total) => {
        const tenth = Math.floor((done / total) * 10)
        if (tenth === told) return
        told = tenth
        status.value = `rendering: pass ${done} of ${total}`
      },
    })
    const blob = await job.done
    if (blob) {
      photo.value = {
        url: URL.createObjectURL(blob),
        size: `${Math.max(1, Math.round(blob.size / 1024))} KB`,
      }
      status.value = 'the photo is ready.'
    } else {
      status.value = 'stopped.'
    }
  } catch (error) {
    status.value =
      'The photo could not be rendered in this browser. ' +
      (error instanceof Error ? error.message : '')
  }
  job = null
  busy.value = false
  emit('end')
}

const cancel = () => job?.cancel()
onBeforeUnmount(() => {
  cancel()
  drop()
})
defineExpose({ take, cancel, busy })
</script>

<template>
  <div class="row no-print" role="group" aria-label="photo">
    <label class="lb" for="photo-q" style="align-self: center">photo quality</label>
    <select id="photo-q" v-model.number="passes" :disabled="busy">
      <option :value="24">quick: 24 passes</option>
      <option :value="96">good: 96 passes</option>
      <option :value="400">fine: 400 passes</option>
    </select>
    <button type="button" class="tx" :disabled="busy" @click="take()">render a photo</button>
    <button v-if="busy" type="button" class="tx" @click="cancel">stop</button>
  </div>
  <p v-if="status" class="lb" role="status" data-test="photo-status">{{ status }}</p>
  <template v-if="photo">
    <a
      class="tx no-print"
      :href="photo.url"
      :download="`${slug(name)}-photo.png`"
      data-test="photo-link"
    >
      save the photo (PNG, {{ photo.size }})
    </a>
    <img
      :src="photo.url"
      alt="the rendered photo of the layout, from where the 3D view was looking"
      style="display: block; max-width: 100%; margin-top: 8px"
      data-test="photo"
    />
  </template>
  <p class="lb no-print">
    a photo traces the light in the scene from where you are looking. it takes from a few seconds to
    a few minutes, and the view cannot be moved while it runs.
  </p>
</template>
