<script setup lang="ts">
import {
  EMPTY_WIRING,
  WIRING_LIMITS,
  addFeeder,
  addPack,
  nextId,
  removePack,
  routeOf,
  setTrain,
  setWiringMode,
  switchPosition,
  switchPositions,
} from '@railjoiner/engine'
import { DCC_STATION, LOCOS, PACKS, locoSpec } from '@railjoiner/catalogs'
import { RunView } from '~/editor/RunView'
import { menuPoint, openMenu, underButton, type MenuItem } from '~/lib/menu'
import { Runner, controls, stopText } from '~/lib/run'
import { showLayout } from '~/lib/scene3d'
import { announce, session, setSwitch, setTurnout } from '~/lib/session'

useHead({ title: 'run · railjoiner' })

const doc = session.doc
const graph = session.graph
const container = ref<HTMLElement | null>(null)
let view: RunView | null = null
let runner: Runner | null = null
/** The 3D scene, once it has been asked for. Its code is fetched on first use. */
let scene3d: import('@railjoiner/render3d').Scene3D | null = null

type Mode = 'plan' | 'overhead' | 'trackside' | 'cab'
const mode = ref<Mode>('plan')
const loading3d = ref(false)
const problem3d = ref<string | null>(null)
/** True when the layout has more track than the 3D view will draw. */
const partial3d = ref(false)
const modes: { id: Mode; name: string }[] = [
  { id: 'plan', name: 'plan' },
  { id: 'overhead', name: 'overhead, 3D' },
  { id: 'trackside', name: 'trackside' },
  { id: 'cab', name: 'cab' },
]
const hasTrain = ref(false)

const wiring = computed(() => doc.value.wiring ?? EMPTY_WIRING)
const dcc = computed(() => wiring.value.mode === 'dcc')
/** The trains on the layout: at least one, even before the layout has a roster. */
interface Train {
  loco: string
  cars: number
  address?: number
  accel?: number
  decel?: number
}
const trains = computed(() => {
  const entries: [string, Train][] = Object.entries(doc.value.roster ?? {})
  const list = entries.length ? entries : [['r1', { loco: LOCOS[0]!.id, cars: 4 }] as const]
  return list.map(([id, t]) => ({ id, ...(t as Train), spec: locoSpec(t.loco) }))
})
const packCount = computed(() => Object.keys(wiring.value.packs).length)
/** Block and reversing switches, with where each is set. */
const switches = computed(() =>
  Object.entries(wiring.value.switches).map(([id, def]) => ({
    id,
    ...def,
    position: switchPosition(wiring.value, id, session.switches.value),
    positions: switchPositions(wiring.value, id),
  })),
)
const positionName = (position: string): string => {
  const n = Object.keys(wiring.value.packs).indexOf(position)
  return n >= 0 ? (controls.packs[n]?.name ?? position) : position
}
const feeders = computed(() => Object.keys(doc.value.wiring?.feeders ?? {}).length)
const shorted = computed(() => session.circuit.value.shorted.size > 0)
const pieces = computed(() => [...graph.value.items.values()].filter((i) => i.def?.paths.length))
const dead = computed(
  () =>
    pieces.value.filter((i) =>
      i.def!.paths.every((_, k) => session.circuit.value.supply(i.id, k) === null),
    ).length,
)

/** Every turnout, with the way it is set and a name to tell them apart. */
const turnouts = computed(() =>
  [...graph.value.items.values()]
    .filter((i) => i.def?.routes)
    .map((item, n) => {
      const part = session.index.value.part(item.placement.part)
      return {
        id: item.id,
        name: `turnout ${n + 1}, ${part?.partNumber ?? ''}`,
        route: routeOf(item, session.turnouts.value) ?? 'straight',
        routes: Object.keys(item.def!.routes!),
      }
    }),
)

function throwTurnout(id: string) {
  const t = turnouts.value.find((x) => x.id === id)
  if (!t) return
  const next = t.routes[(t.routes.indexOf(t.route) + 1) % t.routes.length]!
  setTurnout(id, next)
  announce(`${t.name} set to ${next === 'diverge' ? 'diverging' : next}`)
}

/** Rebuilds the 3D scene from the layout. A failure here falls back to the plan view. */
function build3d(): boolean {
  if (!scene3d) return true
  try {
    showLayout(scene3d, doc.value, graph.value)
    partial3d.value = !scene3d.stats().complete
    return true
  } catch (error) {
    problem3d.value =
      'The 3D view could not draw this layout, so the plan view is shown instead. ' +
      (error instanceof Error ? error.message : '')
    scene3d.destroy()
    scene3d = null
    partial3d.value = false
    return false
  }
}

function redraw() {
  // A photo in progress owns the 3D scene.
  if (photoRunning) return
  if (!build3d() && container.value && runner) {
    view = new RunView(container.value, throwTurnout)
    mode.value = 'plan'
    runner.setView(view)
  }
  view?.draw({
    doc: doc.value,
    graph: graph.value,
    circuit: session.circuit.value,
    turnouts: session.turnouts.value,
  })
}

/** Switches between the 2D plan and the three 3D cameras. */
async function setMode(next: Mode) {
  photoPanel.value?.cancel()
  if (!container.value || !runner || loading3d.value) return
  problem3d.value = null
  if (next === 'plan') {
    scene3d?.destroy()
    scene3d = null
    if (!view) view = new RunView(container.value, throwTurnout)
    mode.value = next
    redraw()
    runner.setView(view)
    return
  }
  if (!scene3d) {
    loading3d.value = true
    try {
      const { Scene3D } = await import('@railjoiner/render3d')
      view?.destroy()
      view = null
      scene3d = new Scene3D(container.value)
    } catch (error) {
      problem3d.value =
        'The 3D view could not start in this browser, so the plan view is shown instead. ' +
        (error instanceof Error ? error.message : '')
      loading3d.value = false
      if (!view) view = new RunView(container.value, throwTurnout)
      mode.value = 'plan'
      redraw()
      runner.setView(view)
      return
    }
    loading3d.value = false
  }
  if (!build3d()) {
    view = new RunView(container.value, throwTurnout)
    mode.value = 'plan'
    redraw()
    runner.setView(view)
    return
  }
  mode.value = next
  scene3d!.setCamera(next)
  runner.setView(scene3d!)
  announce(`${modes.find((m) => m.id === next)?.name} view`)
}

/** The right-click menu on the run view: the turnout pointed at, the trains and the views. */
function onRunMenu(e: MouseEvent) {
  runMenu(
    menuPoint(e),
    (e.target as Element).closest<SVGElement>('[data-turnout]')?.dataset.turnout ?? null,
  )
}

/** The same menu, about a turnout or, from the button, about the layout and all its turnouts. */
function runMenu(at: { x: number; y: number }, id: string | null) {
  const turnout = turnouts.value.find((t) => t.id === id)
  const items: MenuItem[] = []
  if (turnout) items.push({ label: `throw ${turnout.name}`, run: () => throwTurnout(turnout.id) })
  for (const t of controls.trains) {
    items.push({
      label:
        trains.value.length > 1
          ? `put ${t.name} back at its feeder`
          : 'put the train back at the start',
      run: () => placeTrain(trains.value.length > 1 ? t.id : undefined),
    })
  }
  for (const m of modes) {
    if (m.id !== mode.value) items.push({ label: `${m.name} view`, run: () => void setMode(m.id) })
  }
  openMenu(at, turnout ? turnout.name : 'the layout', items)
}

const photoPanel = ref<{ take(passes?: number): Promise<void>; cancel(): void } | null>(null)
let photoRunning = false
/** The trains hold still while a photo of them is made, and carry on afterwards. */
function pauseForPhoto(on: boolean) {
  photoRunning = on
  if (on) runner?.stop()
  else {
    runner?.start()
    redraw()
  }
}

function orbit(change: { azimuth?: number; elevation?: number; zoom?: number }) {
  scene3d?.moveOrbit(change)
}

// Dragging turns the trackside camera; the wheel moves it in and out.
let dragFrom: { x: number; y: number } | null = null
function onPointerDown(e: PointerEvent) {
  if (mode.value !== 'trackside') return
  dragFrom = { x: e.clientX, y: e.clientY }
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function onPointerMove(e: PointerEvent) {
  if (!dragFrom || mode.value !== 'trackside') return
  orbit({ azimuth: -(e.clientX - dragFrom.x) * 0.008, elevation: (e.clientY - dragFrom.y) * 0.006 })
  dragFrom = { x: e.clientX, y: e.clientY }
}
function onPointerUp() {
  dragFrom = null
}
function onWheel(e: WheelEvent) {
  if (mode.value !== 'trackside') return
  e.preventDefault()
  orbit({ zoom: Math.exp(e.deltaY * 0.0012) })
}

function placeTrain(only?: string) {
  hasTrain.value = runner?.place(only) ?? false
  const off = controls.trains.filter((t) => !t.placed)
  if (off.length) {
    announce(
      `${off.map((t) => t.name).join(' and ')} could not be put on the track: each train stands at its own feeder, clear of the others.`,
    )
  } else if (hasTrain.value) {
    announce(
      trains.value.length > 1
        ? 'the trains are on the track.'
        : 'the train is on the track, at the feeder.',
    )
  }
}

function feedFirst() {
  const first = pieces.value[0]
  if (!first || session.readOnly.value) return
  session.store.commit('added a feeder', addFeeder(doc.value, first.id))
  announce('power is fed at the first piece.')
}

function reset(n: number) {
  const pack = controls.packs[n]
  if (!pack) return
  if (session.circuit.value.shorted.has(pack.id)) {
    announce('still shorted. gap the reverse loop or fix the feeder, then reset.')
    return
  }
  pack.throttle = 0
  pack.tripped = false
  announce(`${pack.name} reset.`)
}

const commit = (label: string, patches: ReturnType<typeof setTrain>) => {
  if (!session.readOnly.value && patches.length) session.store.commit(label, patches)
}
function changeTrain(id: string, change: Record<string, string | number | undefined>) {
  const now = trains.value.find((t) => t.id === id)
  if (!now) return
  const next: Record<string, string | number | undefined> = {
    loco: now.loco,
    cars: now.cars,
    address: now.address,
    accel: now.accel,
    decel: now.decel,
    ...change,
  }
  for (const key of ['cars', 'address', 'accel', 'decel']) {
    const value = next[key]
    if (value === undefined) delete next[key]
    else if (!Number.isFinite(Number(value))) return
    else next[key] = Number(value)
  }
  commit('changed a train', setTrain(doc.value, id, next as unknown as Train))
}
function addTrain() {
  const roster = doc.value.roster ?? {}
  const id = nextId(roster, 'r')
  const patches = Object.keys(roster).length
    ? setTrain(doc.value, id, { loco: LOCOS[0]!.id, cars: 3 })
    : [
        {
          path: ['roster'],
          value: { r1: { loco: LOCOS[0]!.id, cars: 4 }, r2: { loco: LOCOS[0]!.id, cars: 3 } },
        },
      ]
  commit('added a train', patches)
  announce('train added. it stands at the next feeder: add one on the plan if there is none.')
}
function removeTrain(id: string) {
  commit('removed a train', setTrain(doc.value, id, undefined))
}
function setMode2(mode: 'dc' | 'dcc') {
  commit('changed the control system', setWiringMode(doc.value, mode))
  announce(
    mode === 'dcc'
      ? 'DCC: the track is always live and each train has its own throttle.'
      : 'DC: each power pack drives whatever is on the track it feeds.',
  )
}
function addSecondPack() {
  commit('added a power pack', addPack(doc.value, PACKS[0]!.id))
  announce('power pack added. on the plan, choose which pack each feeder comes from.')
}
function dropPack(id: string) {
  commit('removed a power pack', removePack(doc.value, id))
}
function moveSwitch(id: string, position: string) {
  setSwitch(id, position)
  const sw = switches.value.find((x) => x.id === id)
  announce(`${sw?.name ?? 'switch'} set to ${positionName(position)}`)
}

onMounted(() => {
  if (!container.value) return
  view = new RunView(container.value, throwTurnout)
  runner = new Runner(view)
  redraw()
  placeTrain()
  runner.start()
  // For the browser tests: step the simulation without waiting on the clock.
  ;(window as unknown as { __railjoinerRun?: unknown }).__railjoinerRun = {
    advance: (seconds: number) => {
      for (let t = 0; t < seconds; t += 0.1) runner?.advance(0.1)
    },
    where: (n = 0) => runner?.where(n) ?? null,
    scene: () => scene3d?.stats() ?? null,
    photo: (passes: number) => photoPanel.value?.take(passes),
  }
})

// The track changed, a turnout was thrown, or another layout was opened.
watch(
  [doc, session.circuit, session.turnouts],
  () => {
    runner?.sync()
    redraw()
  },
  { flush: 'post' },
)
// A train added to the roster goes on the track; the others stay where they are.
watch(
  () => trains.value.map((t) => t.id).join(),
  () => {
    runner?.sync()
    for (const t of controls.trains) if (!t.placed) runner?.place(t.id)
  },
  { flush: 'post' },
)
watch(
  () => controls.cab,
  () => runner?.setView(scene3d ?? view!),
)
watch(
  () => doc.value.id,
  () => placeTrain(),
  { flush: 'post' },
)
watch(feeders, () => {
  if (!runner?.hasTrain()) placeTrain()
})

onBeforeUnmount(() => {
  runner?.stop()
  view?.destroy()
  scene3d?.destroy()
  scene3d = null
  for (const pack of controls.packs) pack.throttle = 0
  for (const train of controls.trains) train.throttle = 0
})

const shown = computed(() => (dcc.value ? controls.trains : controls.packs))
const mphOf = (n: number): number =>
  Math.round(dcc.value ? (controls.trains[n]?.mph ?? 0) : Math.max(0, ...packMph(n)))
/** The speeds of the trains a pack is driving: with one pack, every train. */
function packMph(n: number): number[] {
  const id = controls.packs[n]?.id
  return controls.trains
    .filter((_, i) => {
      const where = runner?.where(i)
      const supply = where ? session.circuit.value.supply(where.item, 0) : null
      return controls.packs.length === 1 || supply?.pack === id
    })
    .map((t) => t.mph)
}
const stoppedTrains = computed(() => controls.trains.filter((t) => t.stopped))
const trainText = computed(() =>
  trains.value
    .map((t) => `one ${t.spec.name} and ${t.cars} ${t.cars === 1 ? 'car' : 'cars'}`)
    .join('; '),
)
const sceneLabel = computed(
  () =>
    `${mode.value === 'cab' ? 'the view ahead from the locomotive cab, in daylight' : mode.value === 'trackside' ? 'the layout in 3D from the side' : 'the layout from above'}, with ${trains.value.length === 1 ? 'a train of' : `${trains.value.length} trains:`} ${trainText.value}. ` +
    `${turnouts.value.length} turnouts. ${dead.value} of ${pieces.value.length} pieces have no power.`,
)
</script>

<template>
  <AppFrame>
    <div class="head">
      <h1 class="title">run</h1>
      <div class="head-side">
        <p class="lb">
          {{ trainText }}<br />
          {{ dcc ? 'DCC' : 'DC' }},
          {{
            packCount === 0
              ? 'no power pack yet'
              : dcc
                ? 'one command station'
                : packCount === 1
                  ? 'one power pack'
                  : `${packCount} power packs`
          }}<br />
          <span data-test="power">
            {{ feeders }} {{ feeders === 1 ? 'feeder' : 'feeders' }} ·
            {{ dead === 0 ? 'all track live' : `${dead} pieces with no power` }}
          </span>
        </p>
      </div>
    </div>

    <p v-if="pieces.length === 0" class="notice">
      There is no track to run on yet. <NuxtLink to="/app/layouts">Pick a layout</NuxtLink> or
      <NuxtLink to="/app/plan">lay some track</NuxtLink> first.
    </p>
    <p v-else-if="feeders === 0" class="notice">
      No power reaches the track yet. A feeder connects the power pack to the rails.
      <button type="button" class="tx" style="min-height: 24px" @click="feedFirst">
        feed power at the first piece
      </button>
      , or select a piece on the plan and choose "feed power here".
    </p>
    <p v-if="shorted" class="notice" role="alert" data-test="short">
      Short circuit: the track joins the pack's two terminals. A loop that turns a train round needs
      gaps in both rails at each end, and a feeder put on backwards will do it too.
    </p>
    <p v-for="t in stoppedTrains" :key="t.id" class="notice" data-test="stopped">
      {{ trains.length > 1 ? `${t.name} ` : 'The train ' }}{{ stopText[t.stopped!] }}.
      <button type="button" class="tx" style="min-height: 24px" @click="placeTrain(t.id)">
        {{ trains.length > 1 ? `put ${t.name} back` : 'put the train back' }}
      </button>
    </p>

    <div class="work">
      <div class="stage">
        <div role="group" aria-labelledby="view-h" class="row no-print">
          <span id="view-h" class="sr-only">view</span>
          <button
            v-for="m in modes"
            :key="m.id"
            type="button"
            class="nv"
            :aria-pressed="mode === m.id"
            :disabled="loading3d"
            @click="setMode(m.id)"
          >
            {{ m.name }}
          </button>
        </div>
        <button
          type="button"
          class="tx no-print"
          aria-haspopup="menu"
          data-test="drawing-menu"
          @click="runMenu(underButton($event), null)"
        >
          view menu
        </button>
        <p v-if="loading3d" class="lb" role="status">loading the 3D view…</p>
        <p v-if="problem3d" class="notice" role="alert">{{ problem3d }}</p>
        <p v-if="partial3d && mode !== 'plan'" class="notice">
          This layout has more track than the 3D view draws, so some of it is missing here. The plan
          view shows all of it.
        </p>
        <div
          ref="container"
          class="rn"
          :class="{ 'is-3d': mode !== 'plan' }"
          role="img"
          :aria-label="sceneLabel"
          :data-mode="mode"
          @contextmenu.prevent="onRunMenu"
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
          @pointerup="onPointerUp"
          @pointercancel="onPointerUp"
          @wheel="onWheel"
        ></div>
        <div v-if="mode === 'trackside'" class="row no-print" role="group" aria-label="camera">
          <button type="button" class="tx" @click="orbit({ azimuth: -0.25 })">turn left</button>
          <button type="button" class="tx" @click="orbit({ azimuth: 0.25 })">turn right</button>
          <button type="button" class="tx" @click="orbit({ elevation: 0.12 })">higher</button>
          <button type="button" class="tx" @click="orbit({ elevation: -0.12 })">lower</button>
          <button type="button" class="tx" @click="orbit({ zoom: 0.8 })">closer</button>
          <button type="button" class="tx" @click="orbit({ zoom: 1.25 })">further</button>
        </div>
        <PhotoPanel
          v-if="mode !== 'plan'"
          ref="photoPanel"
          :scene="() => scene3d"
          :name="doc.name"
          @start="pauseForPhoto(true)"
          @end="pauseForPhoto(false)"
        />
        <p v-if="mode === 'plan'" class="lb">
          solid track has power; thin broken track has none. the filled block is the locomotive.
          select a turnout's ring, or use the list, to throw it.
        </p>
        <p v-else class="lb">
          the 3D views are always in daylight. the locomotive has the bright hood.
          <template v-if="mode === 'trackside'">
            drag to look round the table, scroll to move in and out.
          </template>
          use the turnout list to throw turnouts.
        </p>
      </div>

      <div class="side" style="flex: 1 1 300px">
        <section
          v-for="(c, n) in shown"
          :key="c.id"
          class="section"
          :aria-labelledby="`pack-h-${n}`"
        >
          <h2 :id="`pack-h-${n}`" class="lb">
            {{ dcc ? c.name : shown.length > 1 ? `power ${c.name}` : 'power pack' }}
          </h2>
          <div style="display: flex; align-items: flex-end; gap: 20px">
            <span
              class="big"
              :style="{ fontSize: shown.length > 1 ? '64px' : '96px' }"
              :data-test="n === 0 ? 'mph' : `mph-${n}`"
              >{{ mphOf(n) }}</span
            >
            <span class="lb" style="padding-bottom: 6px">scale mph</span>
            <span
              v-if="!dcc"
              class="nm"
              style="
                margin-left: auto;
                text-align: right;
                font-size: 20px;
                font-weight: 600;
                line-height: 1.3;
              "
            >
              <span :data-test="n === 0 ? 'volts' : `volts-${n}`">{{
                controls.packs[n]!.volts.toFixed(1)
              }}</span>
              <span class="lb"> V</span><br />
              <span :data-test="n === 0 ? 'amps' : `amps-${n}`">{{
                controls.packs[n]!.amps.toFixed(2)
              }}</span>
              <span class="lb"> A</span>
            </span>
          </div>
          <label class="lb" :for="n === 0 ? 'throttle' : `throttle-${n}`">
            {{ shown.length > 1 ? `throttle, ${c.name}` : 'throttle' }}
          </label>
          <input
            :id="n === 0 ? 'throttle' : `throttle-${n}`"
            v-model.number="c.throttle"
            class="throttle"
            type="range"
            min="0"
            max="100"
            step="1"
            :disabled="
              packCount === 0 ||
              (dcc ? controls.packs.some((p) => p.tripped) : controls.packs[n]!.tripped)
            "
            :aria-valuetext="`${c.throttle} percent`"
          />
          <div role="group" :aria-labelledby="`dir-h-${n}`" class="row">
            <span :id="`dir-h-${n}`" class="sr-only">direction, {{ c.name }}</span>
            <button
              v-for="d in ['forward', 'reverse'] as const"
              :key="d"
              type="button"
              class="nv"
              :aria-pressed="c.direction === d"
              @click="c.direction = d"
            >
              {{ d }}<span v-if="shown.length > 1" class="sr-only">, {{ c.name }}</span>
            </button>
          </div>
          <p
            v-if="!dcc && controls.packs[n]!.tripped"
            style="margin: 0; font-size: 15px"
            data-test="tripped"
          >
            the breaker has tripped.
            <button type="button" class="tx" style="min-height: 24px" @click="reset(n)">
              reset
            </button>
          </p>
          <button
            v-if="dcc && trains.length > 1"
            type="button"
            class="tx"
            :aria-pressed="controls.cab === n"
            @click="controls.cab = n"
          >
            ride in this cab
          </button>
        </section>

        <section class="section" aria-labelledby="power-h">
          <h2 id="power-h" class="lb">power</h2>
          <template v-if="dcc">
            <p style="margin: 0; font-size: 15px">
              command station:
              <span data-test="dcc-amps">{{
                controls.packs.reduce((sum, p) => sum + p.amps, 0).toFixed(2)
              }}</span>
              A of
              {{ DCC_STATION.breakerAmps.toFixed(1) }}
            </p>
            <p
              v-if="controls.packs.some((p) => p.tripped)"
              style="margin: 0; font-size: 15px"
              data-test="tripped"
            >
              the command station has shut down.
              <button
                type="button"
                class="tx"
                style="min-height: 24px"
                @click="controls.packs.forEach((_, i) => reset(i))"
              >
                reset
              </button>
            </p>
          </template>
          <div role="group" aria-labelledby="sys-h" class="row">
            <span id="sys-h" class="sr-only">control system</span>
            <button
              type="button"
              class="nv"
              :aria-pressed="!dcc"
              :disabled="session.readOnly.value"
              @click="setMode2('dc')"
            >
              DC
            </button>
            <button
              type="button"
              class="nv"
              :aria-pressed="dcc"
              :disabled="session.readOnly.value"
              @click="setMode2('dcc')"
            >
              DCC
            </button>
          </div>
          <div v-if="!dcc" class="row">
            <button
              v-if="packCount > 0 && packCount < 2"
              type="button"
              class="tx"
              :disabled="session.readOnly.value"
              @click="addSecondPack"
            >
              add a second power pack
            </button>
            <button
              v-if="packCount > 1"
              type="button"
              class="tx"
              :disabled="session.readOnly.value"
              @click="dropPack(controls.packs[packCount - 1]!.id)"
            >
              remove {{ controls.packs[packCount - 1]?.name }}
            </button>
          </div>
          <button type="button" class="tx" :disabled="pieces.length === 0" @click="placeTrain()">
            {{
              trains.length > 1
                ? 'put the trains back at the start'
                : 'put the train back at the start'
            }}
          </button>
        </section>

        <section v-if="switches.length" class="section" aria-labelledby="sw-h">
          <h2 id="sw-h" class="lb">switches</h2>
          <div v-for="sw in switches" :key="sw.id" class="field">
            <label class="lb" :for="`sw-${sw.id}`">{{ sw.name }}</label>
            <select
              :id="`sw-${sw.id}`"
              :value="sw.position"
              @change="moveSwitch(sw.id, ($event.target as HTMLSelectElement).value)"
            >
              <option v-for="pos in sw.positions" :key="pos" :value="pos">
                {{ positionName(pos) }}
              </option>
            </select>
          </div>
        </section>

        <section v-if="turnouts.length" class="section" aria-labelledby="to-h">
          <h2 id="to-h" class="lb">turnouts</h2>
          <button
            v-for="t in turnouts"
            :key="t.id"
            type="button"
            class="tx"
            style="justify-content: space-between; width: 100%; text-decoration: none"
            @click="throwTurnout(t.id)"
          >
            <span style="text-decoration: underline; text-underline-offset: 4px">
              throw {{ t.name }}
            </span>
            <span class="lb" :data-test="`route-${t.id}`">
              set {{ t.route === 'diverge' ? 'diverging' : t.route }}
            </span>
          </button>
        </section>

        <section
          v-for="(t, n) in trains"
          :key="t.id"
          class="section"
          :aria-labelledby="`train-h-${t.id}`"
        >
          <h2 :id="`train-h-${t.id}`" class="lb">
            {{ trains.length > 1 ? `train ${n + 1}` : 'train' }}
          </h2>
          <div class="field">
            <label class="lb" :for="n === 0 ? 'loco' : `loco-${t.id}`">locomotive</label>
            <select
              :id="n === 0 ? 'loco' : `loco-${t.id}`"
              :value="t.loco"
              :disabled="session.readOnly.value"
              @change="changeTrain(t.id, { loco: ($event.target as HTMLSelectElement).value })"
            >
              <option v-for="l in LOCOS" :key="l.id" :value="l.id">{{ l.name }}</option>
            </select>
          </div>
          <div class="num-field">
            <label class="lb" :for="n === 0 ? 'cars' : `cars-${t.id}`" style="flex: 1 1 120px">
              cars
            </label>
            <input
              :id="n === 0 ? 'cars' : `cars-${t.id}`"
              type="number"
              min="0"
              max="40"
              step="1"
              inputmode="numeric"
              :value="t.cars"
              :disabled="session.readOnly.value"
              @change="changeTrain(t.id, { cars: ($event.target as HTMLInputElement).value })"
            />
          </div>
          <template v-if="dcc">
            <div
              v-for="f in [
                {
                  key: 'address',
                  label: 'decoder address',
                  min: 1,
                  max: 9999,
                  step: 1,
                  fallback: n + 3,
                },
                {
                  key: 'accel',
                  label: 'seconds to speed up',
                  min: 0,
                  max: 30,
                  step: 0.5,
                  fallback: 0,
                },
                {
                  key: 'decel',
                  label: 'seconds to slow down',
                  min: 0,
                  max: 30,
                  step: 0.5,
                  fallback: 0,
                },
              ] as const"
              :key="f.key"
              class="num-field"
            >
              <label class="lb" :for="`${f.key}-${t.id}`" style="flex: 1 1 120px">
                {{ f.label }}
              </label>
              <input
                :id="`${f.key}-${t.id}`"
                type="number"
                :min="f.min"
                :max="f.max"
                :step="f.step"
                inputmode="decimal"
                :value="t[f.key] ?? f.fallback"
                :disabled="session.readOnly.value"
                @change="changeTrain(t.id, { [f.key]: ($event.target as HTMLInputElement).value })"
              />
            </div>
          </template>
          <button
            v-if="trains.length > 1"
            type="button"
            class="tx"
            :disabled="session.readOnly.value"
            @click="removeTrain(t.id)"
          >
            remove train {{ n + 1 }}
          </button>
        </section>
        <section class="section" aria-label="more trains">
          <button
            v-if="trains.length < WIRING_LIMITS.trains"
            type="button"
            class="tx"
            :disabled="session.readOnly.value"
            @click="addTrain"
          >
            add a train
          </button>
          <p class="lb">
            generic models with plausible figures, not measurements of any real locomotive.
            {{
              dcc
                ? 'DCC here is the idea, not a command station: addresses are labels, and there are no functions or sound.'
                : 'two trains need two packs, a gap between their tracks and a feeder each.'
            }}
          </p>
        </section>
      </div>
    </div>
  </AppFrame>
</template>
