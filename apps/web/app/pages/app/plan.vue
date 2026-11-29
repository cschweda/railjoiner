<script setup lang="ts">
import { openMenu, type MenuItem } from '~/lib/menu'
import {
  addFeeder,
  addSwitch,
  buyUrl,
  catalogIdOf,
  chainLength,
  endpointId,
  flipFeeder,
  itemGrade,
  layoutChecks,
  rampHeights,
  removeFeeder,
  rulesOf,
  setGap,
  wireFeeder,
  setHeights,
  setRules,
  type Check,
  type Rules,
} from '@railjoiner/engine'
import { joinText } from '~/editor/names'
import {
  EXPORT_NUDGE,
  announce,
  buyTemplate,
  catalogChoices,
  createLayout,
  exportLayout,
  importLayout,
  openLayout,
  rename,
  restoreVersion,
  selectCatalog,
  session,
} from '~/lib/session'
import { formatLength, fromDisplay, toDisplay } from '~/lib/units'

useHead({ title: 'plan · railjoiner' })

const doc = session.doc
const graph = session.graph
const index = session.index
const editor = session.editor
const units = computed(() => session.settings.units)
const fmt = (mm: number) => formatLength(mm, units.value)

const catalogName = computed(
  () => catalogChoices.find((c) => c.id === session.catalogId.value)?.name ?? '',
)
const palette = computed(
  () =>
    index.value.catalogs
      .get(session.catalogId.value)
      ?.parts.filter((p) => p.kind === 'track' || p.kind === 'flex') ?? [],
)
const pieceCount = computed(() => graph.value.items.size)
const rules = computed(() => rulesOf(doc.value))

const loopText = computed(() => {
  if (pieceCount.value === 0) return 'empty plan'
  if (graph.value.openEnds.length === 0 && graph.value.loops > 0) return 'closed loop'
  return graph.value.loops > 0 ? 'loop with open ends' : 'no closed loop yet'
})

const partOf = (id: string) => index.value.part(graph.value.items.get(id)?.placement.part ?? '')
const nameOf = (id: string) => partOf(id)?.partNumber ?? 'a piece'

/** Every piece and flex run with what it is and how it is joined, for the pieces table. */
const rows = computed(() =>
  [...graph.value.items.values()].map((item) => {
    const part = index.value.part(item.placement.part)
    const total = item.def?.connections.length ?? 0
    const joined = item.def
      ? item.def.connections.filter((_, k) => graph.value.partner.has(endpointId(item.id, k)))
          .length
      : 0
    const name =
      item.kind === 'flex' && item.def
        ? `flex track, ${fmt(chainLength(item.def.paths[0]?.parts ?? []))}`
        : (part?.name ?? item.placement.part)
    return {
      id: item.id,
      partNumber: part?.partNumber ?? '?',
      name,
      joins: item.def ? joinText(joined, total) : 'unknown part',
    }
  }),
)

const selected = computed(() => {
  const id = session.selection.value.piece
  const item = id ? graph.value.items.get(id) : undefined
  const part = item && index.value.part(item.placement.part)
  if (!item || !part || !item.def) return null
  const used = [...graph.value.items.values()].filter((i) => i.placement.part === part.id).length
  const packOf = 'packOf' in part.soldAs ? part.soldAs.packOf : null
  const system = index.value.catalogs.get(catalogIdOf(part.id))?.name ?? part.maker
  const ends = item.def.connections.map((_, k) => {
    const endpoint = endpointId(item.id, k)
    return {
      k,
      endpoint,
      z: item.placement.z[k] ?? 0,
      joined: graph.value.partner.has(endpoint),
    }
  })
  return {
    id: item.id,
    part,
    flex: item.kind === 'flex',
    length: item.kind === 'flex' ? chainLength(item.def.paths[0]?.parts ?? []) : null,
    used,
    packOf,
    packs: packOf ? Math.ceil(used / packOf) : null,
    system,
    ends,
    grade: itemGrade(item),
    url: buyUrl(buyTemplate(), part),
  }
})

// ------------------------------------------------------------------ checks

const checks = computed(() => layoutChecks(graph.value, rules.value, doc.value.benchwork))
const openEndCount = computed(() => checks.value.filter((c) => c.kind === 'open-end').length)

function checkText(check: Check): string {
  const [a, b] = check.items as [string, string | undefined]
  switch (check.kind) {
    case 'slack': {
      const gap = check.value < 0.01 ? 'under 0.01' : check.value.toFixed(2)
      return `the joint between ${nameOf(a)} and ${nameOf(b ?? a)} uses ${gap} mm of slack`
    }
    case 'radius':
      return `${nameOf(a)} curves at ${fmt(check.value)} radius, under the ${fmt(rules.value.minRadius)} minimum`
    case 'grade':
      return `${check.value.toFixed(1)}% grade on ${nameOf(a)}, over the ${rules.value.maxGrade}% limit`
    case 'clearance':
      return check.value < 0.5
        ? `${nameOf(a)} and ${nameOf(b ?? a)} cross on the level without a crossing piece`
        : `only ${fmt(check.value)} between ${nameOf(a)} and ${nameOf(b ?? a)} where they cross, under the ${fmt(rules.value.clearance)} needed`
    case 'reach':
      return `the ${nameOf(a)} turnout is ${fmt(check.value)} from the nearest edge you can stand at, past the comfortable 24 in`
    case 'cross-member':
      return `the ${nameOf(a)} turnout sits over a cross member, where its motor would go`
    case 'off-table':
      return `${nameOf(a)} runs off the tabletop`
    case 'unchecked':
      return 'this plan is too large to check every crossing for clearance'
    case 'unknown-part':
      return 'a piece uses a part that is not in a loaded catalog'
    default:
      return 'open end'
  }
}

const problems = computed(() =>
  checks.value
    .filter((c) => c.kind !== 'open-end')
    .map((c, i) => ({
      key: `${c.kind}-${c.items.join('-')}-${i}`,
      text: checkText(c),
      id: c.items[0] ?? null,
    })),
)

// ------------------------------------------------------------------ heights and grades

function setHeight(endpoint: string, value: string) {
  const mm = fromDisplay(value, units.value)
  if (mm === null || session.readOnly.value) return
  session.store.commit(
    'set a height',
    setHeights(doc.value, graph.value, new Map([[endpoint, mm]])),
  )
  announce(`height set to ${fmt(mm)}`)
}

/** The end a grade is being measured from, until the other end is chosen. */
const rampFrom = ref<string | null>(null)
watch(graph, (g) => {
  if (rampFrom.value && !g.endpoints.has(rampFrom.value)) rampFrom.value = null
})

function startRamp(endpoint: string) {
  rampFrom.value = endpoint
  announce('grade starts here. select the piece where it ends and choose "end the grade here".')
}

function endRamp(endpoint: string) {
  const from = rampFrom.value
  const a = from && graph.value.endpoints.get(from)
  const b = graph.value.endpoints.get(endpoint)
  if (!from || !a || !b || session.readOnly.value) return
  const ramp = rampHeights(graph.value, from, endpoint, a.z, b.z)
  if (!ramp) {
    announce('those two ends are not connected by track, so no grade was set.')
    return
  }
  session.store.commit('set an even grade', setHeights(doc.value, graph.value, ramp.heights))
  rampFrom.value = null
  announce(`even grade of ${ramp.grade.toFixed(1)}% over ${fmt(ramp.length)}`)
}

// ------------------------------------------------------------------ wiring

const feederHere = computed(() => {
  const id = selected.value?.id
  const entry = Object.entries(doc.value.wiring?.feeders ?? {}).find(([, f]) => f.at === id)
  return entry ? { id: entry[0], ...entry[1] } : null
})
const packNames = computed(() =>
  Object.keys(doc.value.wiring?.packs ?? {}).map((id, n) => ({
    id,
    name: `pack ${id.startsWith('pack') && id.length === 5 ? id.slice(4) : n + 1}`,
  })),
)
const switchNames = computed(() =>
  Object.entries(doc.value.wiring?.switches ?? {}).map(([id, s]) => ({ id, name: s.name })),
)

function setFeederPack(source: string) {
  if (!feederHere.value || session.readOnly.value) return
  session.store.commit('rewired a feeder', wireFeeder(doc.value, feederHere.value.id, { source }))
  announce('feeder moved to the other power pack')
}

/** Puts the feeder through a switch, making a new one when asked. */
function setFeederSwitch(value: string) {
  const feeder = feederHere.value
  if (!feeder || session.readOnly.value) return
  let via: string | null = value || null
  if (value === 'new-block' || value === 'new-reverse') {
    const made = addSwitch(doc.value, value === 'new-block' ? 'block' : 'reverse')
    if (!made.id) return
    session.store.commit('added a switch', made.patches)
    via = made.id
  }
  session.store.commit('rewired a feeder', wireFeeder(session.store.doc, feeder.id, { via }))
  announce(
    via
      ? 'the feeder now goes through a switch. set the switch on the run screen.'
      : 'the feeder is wired straight to its power pack',
  )
}

function feed() {
  if (!selected.value || session.readOnly.value) return
  session.store.commit('added a feeder', addFeeder(doc.value, selected.value.id))
  announce('power is fed here. a square beside the piece marks the feeder.')
}
function unfeed() {
  if (!feederHere.value || session.readOnly.value) return
  session.store.commit('removed a feeder', removeFeeder(doc.value, feederHere.value.id))
  announce('feeder removed')
}
function swapFeeder() {
  if (!feederHere.value || session.readOnly.value) return
  session.store.commit('swapped a feeder', flipFeeder(doc.value, feederHere.value.id))
  announce('feeder wires swapped')
}

/** Whether the joint at an endpoint is gapped, looking at both of its ends. */
function gapAt(endpoint: string): boolean {
  const partner = graph.value.partner.get(endpoint)
  return Boolean(doc.value.track.gaps[endpoint] || (partner && doc.value.track.gaps[partner]))
}
function toggleGap(endpoint: string) {
  if (session.readOnly.value) return
  const on = !gapAt(endpoint)
  session.store.commit(
    on ? 'gapped a joint' : 'closed a gap',
    setGap(doc.value, graph.value, endpoint, on ? 'both' : null),
  )
  announce(on ? 'both rails gapped at this joint' : 'gap closed')
}

const blocks = computed(() => {
  const list = session.circuit.value.blocks
  if (list.length < 2) return []
  return [...list]
    .sort((a, b) => b.length - a.length)
    .map((items, i) => ({
      key: items[0]!,
      style: (['heavy', 'thin', 'dashed'] as const)[i % 3]!,
      pieces: items.length,
      fed: items.some((id) =>
        Object.values(doc.value.wiring?.feeders ?? {}).some((f) => f.at === id),
      ),
    }))
})
const shorted = computed(() => session.circuit.value.shorted.size > 0)

// ------------------------------------------------------------------ limits

function setRule(key: keyof Rules, value: string) {
  const n = key === 'maxGrade' ? Number(value) : fromDisplay(value, units.value)
  if (n === null || !Number.isFinite(n) || n <= 0 || session.readOnly.value) return
  session.store.commit('changed a limit', setRules(doc.value, { ...rules.value, [key]: n }))
}

// ------------------------------------------------------------------ layout

const name = ref(doc.value.name)
watch(doc, (d) => (name.value = d.name))

const fileInput = ref<HTMLInputElement | null>(null)
async function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) await importLayout(file)
  input.value = ''
}

/** The right-click menu: for the piece pointed at, or for the table when nothing was. */
function onMenu(at: { x: number; y: number }, pieceId: string | null) {
  const locked = session.readOnly.value
  const piece = pieceId ? selected.value : null
  if (!piece) {
    openMenu(at, 'the plan', [
      { label: 'undo', run: undo, disabled: locked || !session.store.canUndo },
      { label: 'redo', run: redo, disabled: locked || !session.store.canRedo },
      { label: 'fit the whole plan in view', run: () => editor.value?.fit() },
      { label: 'zoom in', run: () => editor.value?.zoomBy(0.8) },
      { label: 'zoom out', run: () => editor.value?.zoomBy(1.25) },
    ])
    return
  }
  const items: MenuItem[] = [
    feederHere.value
      ? { label: 'remove the feeder', run: unfeed, disabled: locked }
      : { label: 'feed power here', run: feed, disabled: locked },
  ]
  if (feederHere.value)
    items.push({ label: "swap the feeder's wires", run: swapFeeder, disabled: locked })
  for (const end of piece.ends) {
    if (!end.joined) continue
    items.push({
      label: `${gapAt(end.endpoint) ? 'close the gap' : 'gap the joint'} at end ${end.k + 1}`,
      run: () => toggleGap(end.endpoint),
      disabled: locked,
    })
  }
  items.push(
    {
      label: 'where to buy (opens a new tab)',
      run: () => window.open(piece.url, '_blank', 'noopener'),
    },
    { label: 'delete this piece', run: () => editor.value?.deleteCurrent(), disabled: locked },
  )
  openMenu(at, `${piece.part.partNumber}, ${piece.part.name}`, items)
}

function undo() {
  session.store.undo()
}
function redo() {
  session.store.redo()
}
// The store has no reactive flags, so read them whenever the document changes.
const canUndo = computed(() => (doc.value, session.store.canUndo))
const canRedo = computed(() => (doc.value, session.store.canRedo))

const exported = computed(() =>
  session.exportedAt.value
    ? `last exported ${new Date(session.exportedAt.value).toLocaleString()}`
    : 'never exported',
)
const when = (t: number) => new Date(t).toLocaleString()
const unitName = computed(() => (units.value === 'in' ? 'inches' : 'millimeters'))
const step = computed(() => (units.value === 'in' ? 0.05 : 1))
</script>

<template>
  <AppFrame>
    <div class="head">
      <h1 class="title">plan</h1>
      <div class="head-side editor-only">
        <p class="lb">
          <span data-test="summary">
            {{ pieceCount }} {{ pieceCount === 1 ? 'piece' : 'pieces' }} ·
            {{ graph.openEnds.length }} open {{ graph.openEnds.length === 1 ? 'end' : 'ends' }}
          </span>
          <br />
          <span data-test="loop">{{ loopText }}</span>
        </p>
        <div class="field">
          <label class="lb" for="system">track system</label>
          <select
            id="system"
            :value="session.catalogId.value"
            @change="selectCatalog(($event.target as HTMLSelectElement).value)"
          >
            <option v-for="c in catalogChoices" :key="c.id" :value="c.id">{{ c.name }}</option>
          </select>
        </div>
      </div>
    </div>

    <p v-if="session.problem.value" class="notice" role="alert">{{ session.problem.value }}</p>
    <p v-if="session.notice.value" class="notice">{{ session.notice.value }}</p>
    <p v-if="session.ready.value && session.readOnly.value" class="notice">
      This layout is open in another tab, so it is read-only here. Close the other tab to edit it in
      this one.
    </p>

    <p class="phone-note">
      The track editor needs a larger screen: a tablet or a computer, 768 pixels wide or more. Your
      <NuxtLink to="/app/parts">parts list</NuxtLink> works here.
    </p>

    <div class="work editor-only">
      <div class="stage">
        <div class="row no-print">
          <button type="button" class="tx" :disabled="!canUndo" @click="undo">undo</button>
          <button type="button" class="tx" :disabled="!canRedo" @click="redo">redo</button>
          <button type="button" class="tx" @click="editor?.zoomBy(0.8)">zoom in</button>
          <button type="button" class="tx" @click="editor?.zoomBy(1.25)">zoom out</button>
          <button type="button" class="tx" @click="editor?.fit()">fit</button>
        </div>
        <EditorCanvas @menu="onMenu" />
      </div>

      <div class="side">
        <section class="section" aria-labelledby="sel-h">
          <h2 id="sel-h" class="lb">selected</h2>
          <template v-if="selected">
            <span class="big" data-test="selected-number">{{ selected.part.partNumber }}</span>
            <span style="font-size: 17px; margin-top: 8px">{{ selected.part.name }}</span>
            <p class="lb">
              {{ selected.system }}
              <template v-if="selected.flex && selected.length !== null">
                · this run is {{ fmt(selected.length) }}
              </template>
              <template v-else-if="selected.packOf && selected.packOf > 1">
                · sold in packs of {{ selected.packOf }}
              </template>
              <template v-else-if="!selected.packOf"> · sold in the straight assortment</template>
              <template v-if="!selected.flex">
                <br />
                this plan uses {{ selected.used }}
                <template v-if="selected.packs !== null && selected.packOf! > 1">
                  , so {{ selected.packs }} {{ selected.packs === 1 ? 'pack' : 'packs' }}
                </template>
              </template>
              <template v-if="!selected.part.verified"><br />dimensions not yet verified</template>
            </p>
            <a class="tx" :href="selected.url" target="_blank" rel="noopener noreferrer">
              where to buy<span class="sr-only">
                {{ selected.part.partNumber }} (opens a new tab)</span
              >
            </a>

            <h3 class="lb" style="margin-top: 8px">wiring</h3>

            <div class="row">
              <button
                v-if="!feederHere"
                type="button"
                class="tx"
                :disabled="session.readOnly.value"
                @click="feed"
              >
                feed power here
              </button>

              <template v-else>
                <button type="button" class="tx" :disabled="session.readOnly.value" @click="unfeed">
                  remove the feeder
                </button>

                <button
                  type="button"
                  class="tx"
                  :disabled="session.readOnly.value"
                  @click="swapFeeder"
                >
                  swap its wires
                </button>
              </template>
            </div>

            <template v-if="feederHere">
              <div v-if="packNames.length > 1" class="field">
                <label class="lb" for="feeder-pack">fed from</label>
                <select
                  id="feeder-pack"
                  :value="feederHere.source"
                  :disabled="session.readOnly.value"
                  @change="setFeederPack(($event.target as HTMLSelectElement).value)"
                >
                  <option v-for="p in packNames" :key="p.id" :value="p.id">{{ p.name }}</option>
                </select>
              </div>
              <div class="field">
                <label class="lb" for="feeder-switch">through a switch</label>
                <select
                  id="feeder-switch"
                  :value="feederHere.via ?? ''"
                  :disabled="session.readOnly.value"
                  @change="setFeederSwitch(($event.target as HTMLSelectElement).value)"
                >
                  <option value="">no switch</option>
                  <option v-for="s in switchNames" :key="s.id" :value="s.id">{{ s.name }}</option>
                  <option value="new-block">a new block switch (choose the pack, or off)</option>
                  <option value="new-reverse">a new reversing switch (swap the wires)</option>
                </select>
              </div>
            </template>

            <div class="row">
              <template v-for="end in selected.ends" :key="`gap-${end.endpoint}`">
                <button
                  v-if="end.joined"
                  type="button"
                  class="tx"
                  :aria-pressed="gapAt(end.endpoint)"
                  :disabled="session.readOnly.value"
                  @click="toggleGap(end.endpoint)"
                >
                  {{ gapAt(end.endpoint) ? 'close the gap' : 'gap the joint' }} at end
                  {{ end.k + 1 }}
                </button>
              </template>
            </div>

            <h3 class="lb" style="margin-top: 8px">
              heights, in {{ unitName }} above the base ·
              <span data-test="grade">{{ selected.grade.toFixed(1) }}% grade</span>
            </h3>
            <div v-for="end in selected.ends" :key="end.endpoint" class="num-field">
              <label class="lb" :for="`z-${end.endpoint}`" style="flex: 0 0 96px">
                end {{ end.k + 1 }}, {{ end.joined ? 'joined' : 'open' }}
              </label>
              <input
                :id="`z-${end.endpoint}`"
                type="number"
                :step="step"
                inputmode="decimal"
                :value="toDisplay(end.z, units)"
                :disabled="session.readOnly.value"
                @change="setHeight(end.endpoint, ($event.target as HTMLInputElement).value)"
              />
              <button
                v-if="!rampFrom"
                type="button"
                class="tx"
                :disabled="session.readOnly.value"
                @click="startRamp(end.endpoint)"
              >
                start a grade here<span class="sr-only">, at end {{ end.k + 1 }}</span>
              </button>
              <button
                v-else-if="rampFrom !== end.endpoint"
                type="button"
                class="tx"
                @click="endRamp(end.endpoint)"
              >
                end the grade here<span class="sr-only">, at end {{ end.k + 1 }}</span>
              </button>
              <button v-else type="button" class="tx" @click="rampFrom = null">
                cancel the grade
              </button>
            </div>
            <p v-if="rampFrom" class="lb">
              a grade is started. set the height where it should end, then choose "end the grade
              here" on that end. the track between is sloped evenly.
            </p>
          </template>
          <p v-else class="lb">
            nothing selected. choose a part below to start, or select a piece on the plan.
          </p>
        </section>

        <section class="section" aria-labelledby="chk-h">
          <h2 id="chk-h" class="lb">checks</h2>
          <p v-if="shorted" role="alert" style="margin: 0; font-size: 15px" data-test="short">
            short circuit: the track joins the power pack's two terminals. gap both rails at each
            end of a loop that turns a train round.
          </p>
          <ul class="plain" data-test="checks">
            <li v-if="openEndCount > 0">
              {{ openEndCount }} open {{ openEndCount === 1 ? 'end' : 'ends' }}. press End in the
              plan to step through them.
            </li>
            <li v-for="p in problems" :key="p.key">
              {{ p.text }}
              <button
                v-if="p.id"
                type="button"
                class="tx"
                style="min-height: 24px"
                @click="editor?.select(p.id!)"
              >
                show<span class="sr-only">: {{ p.text }}</span>
              </button>
            </li>
            <li v-if="pieceCount > 0 && checks.length === 0">no problems found</li>
            <li v-if="pieceCount === 0" class="lb">nothing to check yet</li>
          </ul>
        </section>

        <section v-if="blocks.length" class="section" aria-labelledby="blk-h">
          <h2 id="blk-h" class="lb">blocks, by line</h2>
          <div
            v-for="(b, i) in blocks"
            :key="b.key"
            style="display: flex; align-items: center; gap: 12px; min-height: 32px; font-size: 15px"
          >
            <svg aria-hidden="true" width="44" height="10">
              <path
                d="M0 5H44"
                fill="none"
                stroke="currentColor"
                :stroke-width="b.style === 'heavy' ? 6 : 2.5"
                :stroke-dasharray="b.style === 'dashed' ? '9 6' : undefined"
              />
            </svg>
            block {{ i + 1 }} · {{ b.pieces }} pieces · {{ b.fed ? 'fed' : 'no feeder' }}
          </div>
        </section>

        <section class="section no-print" aria-labelledby="lim-h">
          <h2 id="lim-h" class="lb">limits the plan is checked against</h2>
          <div class="num-field">
            <label class="lb" for="rule-radius" style="flex: 1 1 140px">
              minimum radius, {{ unitName }}
            </label>
            <input
              id="rule-radius"
              type="number"
              min="0"
              :step="step"
              inputmode="decimal"
              :value="toDisplay(rules.minRadius, units)"
              :disabled="session.readOnly.value"
              @change="setRule('minRadius', ($event.target as HTMLInputElement).value)"
            />
          </div>
          <div class="num-field">
            <label class="lb" for="rule-grade" style="flex: 1 1 140px"
              >steepest grade, percent</label
            >
            <input
              id="rule-grade"
              type="number"
              min="0"
              step="0.5"
              inputmode="decimal"
              :value="rules.maxGrade"
              :disabled="session.readOnly.value"
              @change="setRule('maxGrade', ($event.target as HTMLInputElement).value)"
            />
          </div>
          <div class="num-field">
            <label class="lb" for="rule-clear" style="flex: 1 1 140px">
              clearance over a track, {{ unitName }}
            </label>
            <input
              id="rule-clear"
              type="number"
              min="0"
              :step="step"
              inputmode="decimal"
              :value="toDisplay(rules.clearance, units)"
              :disabled="session.readOnly.value"
              @change="setRule('clearance', ($event.target as HTMLInputElement).value)"
            />
          </div>
        </section>

        <section class="section no-print" aria-labelledby="lay-h">
          <h2 id="lay-h" class="lb">layout</h2>
          <div class="field">
            <label class="lb" for="layout-name">name</label>
            <input
              id="layout-name"
              v-model="name"
              type="text"
              maxlength="120"
              autocomplete="off"
              :disabled="session.readOnly.value"
              @change="rename(name)"
            />
          </div>
          <div class="row">
            <button type="button" class="tx" @click="exportLayout()">export a copy</button>
            <button type="button" class="tx" @click="fileInput?.click()">import</button>
            <button type="button" class="tx" @click="createLayout()">new layout</button>
          </div>
          <input
            ref="fileInput"
            class="sr-only"
            type="file"
            accept=".json,application/json"
            tabindex="-1"
            aria-label="import a layout file"
            @change="onFile"
          />
          <p class="lb" data-test="export-state">
            saved in this browser · {{ exported }}
            <template v-if="session.changesSinceExport.value >= EXPORT_NUDGE">
              <br />{{ session.changesSinceExport.value }} changes since then. export a copy to keep
              them safe.
            </template>
          </p>
          <div v-if="session.layouts.value.length > 1" class="field">
            <label class="lb" for="open-layout">open another layout</label>
            <select
              id="open-layout"
              :value="doc.id"
              @change="openLayout(($event.target as HTMLSelectElement).value)"
            >
              <option v-for="l in session.layouts.value" :key="l.id" :value="l.id">
                {{ l.name }}
              </option>
            </select>
          </div>
          <div v-if="session.versions.value.length > 0 && !session.readOnly.value" class="field">
            <label class="lb" for="restore">restore an earlier version</label>
            <select
              id="restore"
              value=""
              @change="
                (e) => {
                  const el = e.target as HTMLSelectElement
                  if (el.value) restoreVersion(Number(el.value))
                  el.value = ''
                }
              "
            >
              <option value="">choose a version</option>
              <option v-for="v in session.versions.value" :key="v.key" :value="v.key">
                {{ when(v.savedAt) }}
              </option>
            </select>
          </div>
        </section>

        <section class="section" aria-labelledby="keys-h">
          <h2 id="keys-h" class="lb">keyboard</h2>
          <p id="editor-keys" class="lb">
            choose a part, then Enter places it and F turns it. with flex track, F aims it at the
            next open end or a free end, and Alt with arrows moves a free end. Left and Right move
            along the track, Up and Down pick a route at a turnout, Home and End step through open
            ends. R turns a loose piece or a free flex end, Alt with arrows nudges it, Delete
            removes, Escape cancels. Ctrl or Command Z undoes. Plus, minus and 0 zoom.
          </p>
        </section>
      </div>
    </div>

    <div class="strip editor-only no-print" role="group" :aria-label="`parts, ${catalogName}`">
      <button
        v-for="part in palette"
        :key="part.id"
        type="button"
        class="pc"
        :aria-pressed="session.selection.value.armed === part.id"
        :disabled="session.readOnly.value"
        @click="editor?.arm(part.id)"
      >
        <b>{{ part.partNumber }}</b>{{ ' ' }}<span class="lb">{{ part.name }}</span>
      </button>
    </div>

    <section class="editor-only" style="margin-top: 20px" aria-labelledby="pieces-h">
      <div class="table-wrap">
        <table class="tbl">
          <caption id="pieces-h" class="lb">
            pieces,
            {{
              pieceCount
            }}
          </caption>
          <thead>
            <tr>
              <th scope="col">part number</th>
              <th scope="col">name</th>
              <th scope="col">joined</th>
              <th scope="col"><span class="sr-only">select</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.id">
              <td class="pn">{{ row.partNumber }}</td>
              <td>{{ row.name }}</td>
              <td>{{ row.joins }}</td>
              <td>
                <button
                  type="button"
                  class="tx"
                  :aria-pressed="session.selection.value.piece === row.id"
                  @click="editor?.select(row.id)"
                >
                  select<span class="sr-only"> {{ row.partNumber }}, piece {{ row.id }}</span>
                </button>
              </td>
            </tr>
            <tr v-if="rows.length === 0">
              <td colspan="4" class="lb">no pieces yet</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </AppFrame>
</template>
