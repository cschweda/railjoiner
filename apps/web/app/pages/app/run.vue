<script setup lang="ts">
import { addFeeder, routeOf, setRoster } from '@railjoiner/engine'
import { LOCOS, locoSpec, packSpec } from '@railjoiner/catalogs'
import { RunView } from '~/editor/RunView'
import { Runner, controls } from '~/lib/run'
import { showLayout } from '~/lib/scene3d'
import { announce, session, setTurnout } from '~/lib/session'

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

const roster = computed(() => doc.value.roster?.r1 ?? { loco: LOCOS[0]!.id, cars: 4 })
const loco = computed(() => locoSpec(roster.value.loco))
const pack = computed(() => {
  const first = Object.values(doc.value.wiring?.packs ?? {})[0]
  return first ? packSpec(first.part) : null
})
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

function placeTrain() {
  hasTrain.value = runner?.place() ?? false
  if (hasTrain.value) announce('the train is on the track, at the feeder.')
}

function feedFirst() {
  const first = pieces.value[0]
  if (!first || session.readOnly.value) return
  session.store.commit('added a feeder', addFeeder(doc.value, first.id))
  announce('power is fed at the first piece.')
}

function reset() {
  if (shorted.value) {
    announce('still shorted. gap the reverse loop or fix the feeder, then reset.')
    return
  }
  controls.throttle.value = 0
  controls.tripped.value = false
  announce('power pack reset.')
}

function setLoco(id: string) {
  if (session.readOnly.value) return
  session.store.commit('changed the train', setRoster(doc.value, id, roster.value.cars))
}
function setCars(value: string) {
  const n = Number(value)
  if (!Number.isFinite(n) || session.readOnly.value) return
  session.store.commit('changed the train', setRoster(doc.value, roster.value.loco, n))
}

onMounted(() => {
  if (!container.value) return
  view = new RunView(container.value, throwTurnout)
  runner = new Runner(
    view,
    () => loco.value,
    () => roster.value.cars,
    () => pack.value,
  )
  redraw()
  placeTrain()
  runner.start()
  // For the browser tests: step the simulation without waiting on the clock.
  ;(window as unknown as { __railjoinerRun?: unknown }).__railjoinerRun = {
    advance: (seconds: number) => {
      for (let t = 0; t < seconds; t += 0.1) runner?.advance(0.1)
    },
    where: () => runner?.where() ?? null,
    scene: () => scene3d?.stats() ?? null,
  }
})

// The track changed, a turnout was thrown, or another layout was opened.
watch([doc, session.circuit, session.turnouts], () => redraw(), { flush: 'post' })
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
  controls.throttle.value = 0
})

const mph = computed(() => Math.round(controls.readout.mph))
const sceneLabel = computed(
  () =>
    `${mode.value === 'cab' ? 'the view ahead from the locomotive cab, in daylight' : mode.value === 'trackside' ? 'the layout in 3D from the side' : 'the layout from above'}, with a train of one ${loco.value.name} and ${roster.value.cars} cars. ` +
    `${turnouts.value.length} turnouts. ${dead.value} of ${pieces.value.length} pieces have no power.`,
)
</script>

<template>
  <AppFrame>
    <div class="head">
      <h1 class="title">run</h1>
      <div class="head-side">
        <p class="lb">
          {{ loco.name }}, {{ roster.cars }} {{ roster.cars === 1 ? 'car' : 'cars' }}<br />
          DC, {{ pack ? 'one power pack' : 'no power pack yet' }}<br />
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
    <p v-if="controls.stopped.value" class="notice" data-test="stopped">
      {{
        controls.stopped.value === 'derailed'
          ? 'The train derailed at a turnout set against it.'
          : controls.stopped.value === 'bumper'
            ? 'The train reached the bumper.'
            : 'The train ran off the end of the track.'
      }}
      <button type="button" class="tx" style="min-height: 24px" @click="placeTrain">
        put the train back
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
        <section class="section" aria-labelledby="pack-h">
          <h2 id="pack-h" class="lb">power pack</h2>
          <div style="display: flex; align-items: flex-end; gap: 20px">
            <span class="big" style="font-size: 96px" data-test="mph">{{ mph }}</span>
            <span class="lb" style="padding-bottom: 6px">scale mph</span>
            <span
              class="nm"
              style="
                margin-left: auto;
                text-align: right;
                font-size: 20px;
                font-weight: 600;
                line-height: 1.3;
              "
            >
              <span data-test="volts">{{ controls.readout.volts.toFixed(1) }}</span>
              <span class="lb"> V</span><br />
              <span data-test="amps">{{ controls.readout.amps.toFixed(2) }}</span>
              <span class="lb"> A</span>
            </span>
          </div>
          <label class="lb" for="throttle">throttle</label>
          <input
            id="throttle"
            v-model.number="controls.throttle.value"
            class="throttle"
            type="range"
            min="0"
            max="100"
            step="1"
            :disabled="!pack || controls.tripped.value"
            :aria-valuetext="`${controls.throttle.value} percent`"
          />
          <div role="group" aria-labelledby="dir-h" class="row">
            <span id="dir-h" class="sr-only">direction</span>
            <button
              type="button"
              class="nv"
              :aria-pressed="controls.direction.value === 'forward'"
              @click="controls.direction.value = 'forward'"
            >
              forward
            </button>
            <button
              type="button"
              class="nv"
              :aria-pressed="controls.direction.value === 'reverse'"
              @click="controls.direction.value = 'reverse'"
            >
              reverse
            </button>
          </div>
          <p v-if="controls.tripped.value" style="margin: 0; font-size: 15px" data-test="tripped">
            the breaker has tripped.
            <button type="button" class="tx" style="min-height: 24px" @click="reset">reset</button>
          </p>
          <button type="button" class="tx" :disabled="pieces.length === 0" @click="placeTrain">
            put the train back at the start
          </button>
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

        <section class="section" aria-labelledby="train-h">
          <h2 id="train-h" class="lb">train</h2>
          <div class="field">
            <label class="lb" for="loco">locomotive</label>
            <select
              id="loco"
              :value="roster.loco"
              :disabled="session.readOnly.value"
              @change="setLoco(($event.target as HTMLSelectElement).value)"
            >
              <option v-for="l in LOCOS" :key="l.id" :value="l.id">{{ l.name }}</option>
            </select>
          </div>
          <div class="num-field">
            <label class="lb" for="cars" style="flex: 1 1 120px">cars</label>
            <input
              id="cars"
              type="number"
              min="0"
              max="40"
              step="1"
              inputmode="numeric"
              :value="roster.cars"
              :disabled="session.readOnly.value"
              @change="setCars(($event.target as HTMLInputElement).value)"
            />
          </div>
          <p class="lb">
            generic models with plausible figures, not measurements of any real locomotive.
          </p>
        </section>
      </div>
    </div>
  </AppFrame>
</template>
