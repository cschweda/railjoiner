<script setup lang="ts">
import { PartIndex, boundsOf, buildGraph, fitsIn, partsList } from '@railjoiner/engine'
import { loadCatalog } from '@railjoiner/catalogs'
import { loadPremade, premadeIndex, type PremadeEntry } from '@railjoiner/layouts'
import { buyTemplate, catalogChoices, createLayout, openPremade, session } from '~/lib/session'
import { formatFootprint } from '~/lib/units'

useHead({ title: 'layouts · railjoiner' })

const IN = 25.4
const shapes = [
  { id: 'table', name: 'table' },
  { id: 'L', name: 'L-shaped' },
  { id: 'shelf', name: 'shelf' },
  { id: 'U', name: 'U-shaped' },
] as const
const spaces = [
  { id: 'any', name: 'any space', width: 0, depth: 0 },
  { id: 'door', name: 'hollow-core door, 36 × 80 in', width: 36 * IN, depth: 80 * IN },
  { id: 'coffee', name: 'coffee table, 24 × 48 in', width: 24 * IN, depth: 48 * IN },
  { id: 'sheet', name: 'plywood sheet, 48 × 96 in', width: 48 * IN, depth: 96 * IN },
  { id: 'small', name: 'small table, 30 × 60 in', width: 30 * IN, depth: 60 * IN },
]

const shape = ref('any')
const system = ref('any')
const space = ref('any')

const systemName = (id: string) => catalogChoices.find((c) => c.id === id)?.name ?? id
const footprint = (e: PremadeEntry) => formatFootprint(e.outline, session.settings.units)
const viewBox = (e: PremadeEntry, pad = 40) => {
  const b = boundsOf(e.outline)
  return `${b.minX - pad} ${b.minY - pad} ${b.width + 2 * pad} ${b.depth + 2 * pad}`
}
const points = (e: PremadeEntry) => e.outline.map((p) => p.join(',')).join(' ')

const shown = computed(() => {
  const room = spaces.find((s) => s.id === space.value)
  return premadeIndex.filter(
    (e) =>
      (shape.value === 'any' || e.shape === shape.value) &&
      (system.value === 'any' || e.catalog === system.value) &&
      (!room || room.width === 0 || fitsIn(e.outline, room)),
  )
})
const groups = computed(() =>
  shapes
    .map((s) => ({ ...s, entries: shown.value.filter((e) => e.shape === s.id) }))
    .filter((g) => g.entries.length > 0),
)

const selectedId = ref<string | null>(null)
const selected = computed(() => shown.value.find((e) => e.id === selectedId.value) ?? null)
watch(
  shown,
  (list) => {
    if (!list.some((e) => e.id === selectedId.value)) selectedId.value = list[0]?.id ?? null
  },
  { immediate: true },
)

/** The shopping list for the selected layout, loaded with its catalog when it is chosen. */
const parts = shallowRef<ReturnType<typeof partsList> | null>(null)
/** The selected layout itself, for drawing its suggested scenery over the preview. */
const preview = shallowRef<Awaited<ReturnType<typeof loadPremade>> | null>(null)
/** Whether the suggested scenery comes along when the layout is opened. */
const withScenery = ref(true)
const scene = computed(() => {
  const doc = preview.value
  if (!doc || !withScenery.value) return null
  return {
    hills: Object.values(doc.terrain?.hills ?? {}).map((h) => h.layers),
    lakes: Object.values(doc.terrain?.water ?? {}).map((w) => w.outline),
    structures: Object.values(doc.scenery?.structures ?? {}),
    trees: Object.values(doc.scenery?.trees ?? {}),
  }
})
const sceneText = computed(() => {
  const s = scene.value
  if (!s) return ''
  const bits = [
    s.hills.length ? `${s.hills.length === 1 ? 'a hill' : `${s.hills.length} hills`}` : '',
    s.lakes.length ? 'a lake' : '',
    s.structures.length ? 'a house' : '',
    s.trees.length ? `${s.trees.length} trees` : '',
  ].filter(Boolean)
  return bits.join(', ')
})
const poly = (outline: readonly (readonly [number, number])[]) =>
  outline.map((p) => p.join(',')).join(' ')
watch(
  selectedId,
  async (id) => {
    parts.value = null
    preview.value = null
    const entry = premadeIndex.find((e) => e.id === id)
    if (!entry) return
    const [doc, catalog] = await Promise.all([loadPremade(entry.id), loadCatalog(entry.catalog)])
    if (selectedId.value !== id) return
    preview.value = doc
    const index = new PartIndex([catalog])
    parts.value = partsList(
      doc,
      buildGraph(doc.track, index),
      index,
      session.inventory.value,
      buyTemplate(),
    )
  },
  { immediate: true },
)

const busy = ref(false)
async function open() {
  if (!selected.value || busy.value) return
  busy.value = true
  try {
    await openPremade(selected.value.id, { scenery: withScenery.value })
    await navigateTo('/app/plan')
  } finally {
    busy.value = false
  }
}
async function blank() {
  if (busy.value) return
  busy.value = true
  try {
    await createLayout()
    await navigateTo('/app/plan')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <AppFrame>
    <div class="head">
      <h1 class="title">layouts</h1>
      <div class="head-side">
        <div class="field">
          <label class="lb" for="f-shape">shape</label>
          <select id="f-shape" v-model="shape">
            <option value="any">any shape</option>
            <option v-for="s in shapes" :key="s.id" :value="s.id">{{ s.name }}</option>
          </select>
        </div>
        <div class="field">
          <label class="lb" for="f-system">track system</label>
          <select id="f-system" v-model="system">
            <option value="any">any system</option>
            <option v-for="c in catalogChoices" :key="c.id" :value="c.id">{{ c.name }}</option>
          </select>
        </div>
        <div class="field">
          <label class="lb" for="f-space">fits in</label>
          <select id="f-space" v-model="space">
            <option v-for="s in spaces" :key="s.id" :value="s.id">{{ s.name }}</option>
          </select>
        </div>
      </div>
    </div>

    <div class="work">
      <div class="stage" style="padding-top: 0">
        <p class="lb" style="margin-top: 16px" data-test="count">
          {{ shown.length }} of {{ premadeIndex.length }} layouts
        </p>
        <section v-for="group in groups" :key="group.id" :aria-labelledby="`g-${group.id}`">
          <h2 :id="`g-${group.id}`" class="lb group-head">
            {{ group.name }} · {{ group.entries.length }}
          </h2>
          <div class="tiles">
            <button
              v-for="e in group.entries"
              :key="e.id"
              type="button"
              class="tl"
              :aria-pressed="selectedId === e.id"
              @click="selectedId = e.id"
            >
              <svg aria-hidden="true" :viewBox="viewBox(e)">
                <polygon class="dg-outline" :points="points(e)" />
                <path class="dg-track" :d="e.thumb" />
              </svg>
              {{ e.name }}
              <span class="lb nm">{{ systemName(e.catalog) }}<br />{{ footprint(e) }}</span>
            </button>
          </div>
        </section>
        <p v-if="shown.length === 0" style="margin: 24px 0; font-size: 17px">
          No layout matches those three choices. Widen one of them, or start with a blank table.
        </p>
        <p class="lb" style="max-width: 520px; margin: 16px 0 0">
          Every premade layout opens as an ordinary plan of your own. Stretch it or add a siding,
          and the parts list follows. Each comes in Atlas Code 80 or Kato Unitrack, and some in
          both: a layout is only offered in a track system whose pieces close it. The suggested
          scenery is a starting point, and can be left behind.
        </p>
        <div class="row">
          <button type="button" class="tx" :disabled="busy" @click="blank">start blank</button>
        </div>
      </div>

      <div v-if="selected" class="side" style="flex: 1 1 340px">
        <section class="section" aria-labelledby="sel-layout">
          <h2 id="sel-layout" class="lb">
            {{ selected.name }}, {{ systemName(selected.catalog) }}
          </h2>
          <svg
            class="preview"
            role="img"
            :aria-label="`track plan of ${selected.name}: ${selected.description}${sceneText ? ` suggested scenery: ${sceneText}.` : ''}`"
            :viewBox="viewBox(selected, 60)"
            style="margin: 8px 0"
          >
            <polygon class="dg-outline" :points="points(selected)" />
            <template v-if="scene">
              <polygon
                v-for="(l, i) in scene.lakes"
                :key="`w${i}`"
                :points="poly(l)"
                class="sc-water"
              />
              <g v-for="(layers, i) in scene.hills" :key="`h${i}`" class="sc-hill">
                <polygon v-for="(layer, k) in layers" :key="k" :points="poly(layer)" />
              </g>
              <rect
                v-for="(s, i) in scene.structures"
                :key="`s${i}`"
                :x="s.x - 15"
                :y="s.y - 12"
                width="30"
                height="24"
                class="sc-structure"
              />
              <circle
                v-for="(t, i) in scene.trees"
                :key="`t${i}`"
                :cx="t.x"
                :cy="t.y"
                :r="6 * t.size"
                class="sc-tree"
              />
            </template>
            <path class="dg-track" :d="selected.thumb" />
          </svg>
          <p style="margin: 0; font-size: 15px">{{ selected.description }}</p>
          <p class="lb">
            {{ footprint(selected) }} · {{ selected.pieces }} pieces · {{ selected.difficulty }} ·
            {{ selected.trains }} {{ selected.trains === 1 ? 'train' : 'trains' }}
          </p>
          <label class="check" style="margin-top: 8px">
            <input v-model="withScenery" type="checkbox" data-test="with-scenery" />
            bring the suggested scenery<span v-if="sceneText" class="lb">: {{ sceneText }}</span>
          </label>
          <button
            type="button"
            class="primary"
            style="margin-top: 12px"
            :disabled="busy"
            @click="open"
          >
            open in planner
          </button>
        </section>

        <section v-if="parts" class="section" aria-labelledby="sel-parts">
          <div style="display: flex; align-items: flex-end; gap: 16px">
            <span class="big">{{ parts.toBuy }}</span>
            <h2
              id="sel-parts"
              style="font-size: 17px; line-height: 1.3; margin: 0; font-weight: 400"
            >
              items to build it<br /><span class="lb">after what you already own</span>
            </h2>
          </div>
          <div class="table-wrap">
            <table class="tbl">
              <thead>
                <tr>
                  <th scope="col">part number</th>
                  <th scope="col">name</th>
                  <th scope="col" class="num">to buy</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="line in parts.lines" :key="line.partId">
                  <th scope="row" class="pn">{{ line.partNumber }}</th>
                  <td>
                    {{ line.name }}
                    <span v-if="!line.verified" class="lb"><br />not yet verified</span>
                  </td>
                  <td class="num">
                    {{
                      line.packs === 0
                        ? 'own'
                        : line.packOf > 1
                          ? `${line.packs} × pack of ${line.packOf}`
                          : line.packs
                    }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="lb">open it in the planner for buy links and to export the list.</p>
        </section>
      </div>
    </div>
  </AppFrame>
</template>
