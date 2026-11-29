<script setup lang="ts">
import {
  EMPTY_SCENERY,
  EMPTY_TERRAIN,
  SCENERY_LIMITS,
  addTrees,
  blob,
  boundsOf,
  clearTrees,
  foamSheets,
  gradeCrossingsReport,
  hillFromOutline,
  makeHill,
  moveHill,
  onRoad,
  raisedTrack,
  roadLength,
  nearTrack,
  nextId,
  pointInOutline,
  rulesOf,
  scatterTrees,
  sceneryChecks,
  setFoamSheet,
  setHill,
  setRoad,
  setStructure,
  setSupport,
  setWater,
  trackCrossings,
  trackPathData,
  type HillRecipe,
  type Point,
} from '@railjoiner/engine'
import { STRUCTURES, structureSpec } from '@railjoiner/catalogs'
import { menuPoint, openMenu, type MenuItem } from '~/lib/menu'
import { showLayout, tunnelMouths } from '~/lib/scene3d'
import { announce, session, slug } from '~/lib/session'
import { formatLength, fromDisplay, toDisplay } from '~/lib/units'

useHead({ title: 'scenery · railjoiner' })

const IN = 25.4
const doc = session.doc
const graph = session.graph
const units = computed(() => session.settings.units)
const unitName = computed(() => (units.value === 'in' ? 'inches' : 'millimeters'))
const step = computed(() => (units.value === 'in' ? 0.5 : 10))
const fmt = (mm: number) => formatLength(mm, units.value)

const terrain = computed(() => doc.value.terrain ?? EMPTY_TERRAIN)
const scenery = computed(() => doc.value.scenery ?? EMPTY_SCENERY)
const rules = computed(() => rulesOf(doc.value))
const bounds = computed(() => boundsOf(doc.value.benchwork.outline))
const track = computed(() => trackPathData(graph.value))
const crossings = computed(() => trackCrossings(graph.value, terrain.value, rules.value.clearance))
const foam = computed(() => foamSheets(terrain.value))

const hills = computed(() =>
  Object.entries(terrain.value.hills).map(([id, hill]) => ({ id, hill })),
)
const lakes = computed(() => Object.entries(terrain.value.water).map(([id, w]) => ({ id, ...w })))
const structures = computed(() =>
  Object.entries(scenery.value.structures).map(([id, s]) => ({
    id,
    ...s,
    spec: structureSpec(s.part),
  })),
)
const trees = computed(() => Object.values(scenery.value.trees))
const roads = computed(() =>
  Object.entries(scenery.value.roads ?? {}).map(([id, road]) => ({ id, ...road })),
)
const roadReport = computed(() => gradeCrossingsReport(graph.value, scenery.value.roads ?? {}))
const roadCrossings = computed(() => roadReport.value.crossings)
const raised = computed(() => raisedTrack(graph.value))
const support = computed(() => doc.value.track.support ?? 'foam')

/** How many separate tunnels or bridges: stretches in the same hill or lake count once. */
const count = (kind: 'tunnel' | 'bridge' | 'cut') =>
  new Set(crossings.value.filter((c) => c.kind === kind).map((c) => c.feature)).size

const checks = computed(() =>
  sceneryChecks(graph.value, terrain.value, scenery.value, structureSpec, rules.value.clearance),
)
const problems = computed(() => {
  const out: string[] = []
  const low = checks.value.filter((c) => c.kind === 'tunnel-low')
  if (low.length) {
    out.push(
      `a hill covers the track with only ${fmt(low[0]!.value)} of foam over it. a tunnel needs ` +
        `${fmt(rules.value.clearance + terrain.value.sheet)}: add layers, or move the hill off the track.`,
    )
  }
  if (checks.value.some((c) => c.kind === 'unchecked')) {
    out.push(
      'this layout has too much track and scenery to check all of it for tunnels and bridges.',
    )
  }
  if (!roadReport.value.complete) {
    out.push('this layout has too many roads and too much track to find every grade crossing.')
  }
  const foul = checks.value.filter((c) => c.kind === 'structure-foul')
  if (foul.length) out.push('a structure stands too close to the track for a train to pass.')
  return out
})

/** Makes a change. Returns false if there was nothing to do: read-only, or a limit reached. */
function commit(label: string, patches: ReturnType<typeof setHill>): boolean {
  if (session.readOnly.value || patches.length === 0) return false
  session.store.commit(label, patches)
  return true
}
const full = (what: string, most: number) =>
  announce(`a layout can hold ${most} ${what}, and this one is full. remove one to add another.`)

// ------------------------------------------------------------------ where new things go

/** The marked point: set by clicking the drawing or by typing. New things are added here. */
const mark = reactive({ x: 0, y: 0 })
watch(
  () => doc.value.id,
  () => {
    mark.x = bounds.value.minX + bounds.value.width / 2
    mark.y = bounds.value.minY + bounds.value.depth / 2
  },
  { immediate: true },
)
function setMark(key: 'x' | 'y', value: string) {
  const mm = fromDisplay(value, units.value)
  if (mm !== null) mark[key] = mm
}
function onDrawingClick(e: MouseEvent) {
  const svg = e.currentTarget as SVGSVGElement
  const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse())
  mark.x = Math.round(point.x)
  mark.y = Math.round(point.y)
  if (sketching.value) addSketchPoint()
}

/**
 * The right-click menu on the drawing. On a hill, a lake, a road or a structure it selects
 * that thing and offers what can be done with it; on open ground it moves the marked point
 * there and offers what can be added.
 */
function onDrawingMenu(e: MouseEvent) {
  const at = menuPoint(e)
  const svg = e.currentTarget as SVGSVGElement
  const point = at.byKeyboard
    ? { x: mark.x, y: mark.y }
    : new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse())
  const { x, y } = point
  const locked = session.readOnly.value
  const structure = structures.value.find((s) => {
    const turn = (-s.rot * Math.PI) / 180
    const lx = (x - s.x) * Math.cos(turn) - (y - s.y) * Math.sin(turn)
    const ly = (x - s.x) * Math.sin(turn) + (y - s.y) * Math.cos(turn)
    return (
      Math.abs(lx) <= (s.spec?.width ?? 20) / 2 + 4 && Math.abs(ly) <= (s.spec?.depth ?? 20) / 2 + 4
    )
  })
  const road = roads.value.find((r) => onRoad({ r }, x, y, 3))
  const hillAt = [...hills.value].reverse().find((h) => pointInOutline(x, y, h.hill.layers[0]!))
  const lake = lakes.value.find((l) => pointInOutline(x, y, l.outline))
  const found = structure
    ? ({ kind: 'structure', id: structure.id, name: structure.spec?.name ?? 'structure' } as const)
    : road
      ? ({ kind: 'road', id: road.id, name: `road ${roads.value.indexOf(road) + 1}` } as const)
      : hillAt
        ? ({
            kind: 'hill',
            id: hillAt.id,
            name: `hill ${hills.value.indexOf(hillAt) + 1}`,
          } as const)
        : lake
          ? ({ kind: 'lake', id: lake.id, name: `lake ${lakes.value.indexOf(lake) + 1}` } as const)
          : null
  if (!found) {
    mark.x = Math.round(x)
    mark.y = Math.round(y)
    openMenu(at, 'add here', [
      { label: 'add a hill here', run: addHill, disabled: locked },
      { label: 'add a lake here', run: addLake, disabled: locked },
      { label: 'add trees here', run: addClump, disabled: locked },
      {
        label: `add a ${structureSpec(structurePart.value)?.name ?? 'structure'} here`,
        run: addStructure,
        disabled: locked,
      },
      { label: 'add this point to the sketch', run: addSketchPoint },
    ])
    return
  }
  selected.value = { kind: found.kind, id: found.id }
  const items: MenuItem[] = []
  if (found.kind === 'hill' && hillAt) {
    const layers = hillAt.hill.layers.length
    const setLayers = (n: number) =>
      hillAt.hill.made ? setRecipe('layers', String(n)) : setDrawnLayers(String(n))
    items.push(
      {
        label: 'add a layer of foam',
        run: () => setLayers(layers + 1),
        disabled: locked || layers >= 16,
      },
      {
        label: 'take a layer off',
        run: () => setLayers(layers - 1),
        disabled: locked || layers <= 1,
      },
    )
  }
  if (found.kind === 'structure' && structure) {
    items.push({
      label: 'turn it a quarter turn',
      run: () => setStructureField('rot', String((structure.rot + 90) % 360)),
      disabled: locked,
    })
  }
  items.push(
    { label: 'move it to the marked point', run: moveSelected, disabled: locked },
    { label: 'remove it', run: removeSelected, disabled: locked },
  )
  openMenu(at, found.name, items)
}

// ------------------------------------------------------------------ the sketch

/**
 * A line of marked points, drawn by clicking or by typing each position. It becomes a road,
 * or the outline of a hill.
 */
const sketch = ref<Point[]>([])
const sketching = ref(false)
function addSketchPoint() {
  if (sketch.value.length >= SCENERY_LIMITS.roadPoints) {
    announce(`a sketch can have ${SCENERY_LIMITS.roadPoints} points, and this one is full.`)
    return
  }
  sketch.value = [...sketch.value, [mark.x, mark.y]]
  announce(`point ${sketch.value.length} added to the sketch`)
}
function undoSketchPoint() {
  sketch.value = sketch.value.slice(0, -1)
  announce(`${sketch.value.length} points in the sketch`)
}
function clearSketch() {
  sketch.value = []
  sketching.value = false
}
/** The sketch as plain arrays: what goes into the layout must not be reactive. */
const plainSketch = (): Point[] => sketch.value.map(([x, y]): Point => [x, y])
/** A two-lane road, 24 scale feet wide. */
const ROAD_WIDTH = (24 * 304.8) / 160
function roadFromSketch() {
  if (sketch.value.length < 2) return
  const id = nextId(scenery.value.roads ?? {}, 'rd')
  if (
    !commit('added a road', setRoad(doc.value, id, { points: plainSketch(), width: ROAD_WIDTH }))
  ) {
    return full('roads', SCENERY_LIMITS.roads)
  }
  selected.value = { kind: 'road', id }
  clearSketch()
  announce('the sketch is now a road')
}
function hillFromSketch() {
  if (sketch.value.length < 3) return
  const id = nextId(terrain.value.hills, 'h')
  if (!commit('added a hill', setHill(doc.value, id, hillFromOutline(plainSketch(), 3)))) {
    return full('hills', SCENERY_LIMITS.hills)
  }
  selected.value = { kind: 'hill', id }
  clearSketch()
  announce('the sketch is now a hill of 3 layers')
}

// ------------------------------------------------------------------ hills

const selected = ref<{ kind: 'hill' | 'lake' | 'structure' | 'road'; id: string } | null>(null)
const selectedHill = computed(() =>
  selected.value?.kind === 'hill' ? (terrain.value.hills[selected.value.id] ?? null) : null,
)
const recipe = computed(() => selectedHill.value?.made ?? null)

function addHill() {
  const id = nextId(terrain.value.hills, 'h')
  const made: HillRecipe = {
    x: mark.x,
    y: mark.y,
    width: 14 * IN,
    depth: 9 * IN,
    rot: 0,
    layers: 3,
    taper: 0.22,
    seed: Math.floor(Math.random() * 1e6),
  }
  if (!commit('added a hill', setHill(doc.value, id, makeHill(made)))) {
    return full('hills', SCENERY_LIMITS.hills)
  }
  selected.value = { kind: 'hill', id }
  announce(`added a hill of 3 layers at the marked point`)
}

function setRecipe(key: keyof HillRecipe, value: string) {
  const made = recipe.value
  if (!made || selected.value?.kind !== 'hill') return
  const lengths: (keyof HillRecipe)[] = ['x', 'y', 'width', 'depth']
  const n = lengths.includes(key) ? fromDisplay(value, units.value) : Number(value)
  if (n === null || !Number.isFinite(n)) return
  if ((key === 'width' || key === 'depth') && n < 40) return
  commit('reshaped a hill', setHill(doc.value, selected.value.id, makeHill({ ...made, [key]: n })))
}

/** A hill drawn by hand has no recipe: its layer count is changed by drawing it in again. */
function setDrawnLayers(value: string) {
  const hill = selectedHill.value
  const n = Number(value)
  if (!hill || hill.made || selected.value?.kind !== 'hill' || !Number.isFinite(n)) return
  commit(
    'reshaped a hill',
    setHill(doc.value, selected.value.id, hillFromOutline(hill.layers[0]!, n)),
  )
}

const selectedRoad = computed(() =>
  selected.value?.kind === 'road'
    ? (roads.value.find((r) => r.id === selected.value!.id) ?? null)
    : null,
)
function setRoadWidth(value: string) {
  const road = selectedRoad.value
  const mm = fromDisplay(value, units.value)
  if (!road || mm === null || mm < 5) return
  commit('changed a road', setRoad(doc.value, road.id, { points: road.points, width: mm }))
}

/** The selected hill's layers, top first, with the size of each piece of foam. */
const layerRows = computed(() =>
  (selectedHill.value?.layers ?? [])
    .map((outline, k) => {
      const b = boundsOf(outline)
      return { level: k + 1, width: Math.max(b.width, b.depth), depth: Math.min(b.width, b.depth) }
    })
    .reverse(),
)
/** A side view of the stack: one bar per layer, to scale with the bottom layer. */
const profile = computed(() => {
  const rows = [...layerRows.value].reverse()
  const widest = rows[0]?.width ?? 1
  return rows.map((r, k) => ({
    x: 135 - (r.width / widest) * 130,
    y: 56 - (k + 1) * (52 / Math.max(rows.length, 3)),
    width: (r.width / widest) * 260,
    height: 52 / Math.max(rows.length, 3),
  }))
})

// ------------------------------------------------------------------ lakes, structures, trees

function addLake() {
  const id = nextId(terrain.value.water, 'w')
  const outline = blob(mark.x, mark.y, 9 * IN, 6 * IN, 0, Math.floor(Math.random() * 1e6))
  if (!commit('added a lake', setWater(doc.value, id, { outline }))) {
    return full('lakes', SCENERY_LIMITS.lakes)
  }
  selected.value = { kind: 'lake', id }
  announce('added a lake at the marked point')
}

const structurePart = ref(STRUCTURES[0]!.id)
function addStructure() {
  const id = nextId(scenery.value.structures, 's')
  const spec = structureSpec(structurePart.value)
  const added = commit(
    'added a structure',
    setStructure(doc.value, id, { part: structurePart.value, x: mark.x, y: mark.y, rot: 0 }),
  )
  if (!added) return full('structures', SCENERY_LIMITS.structures)
  selected.value = { kind: 'structure', id }
  announce(`added a ${spec?.name ?? 'structure'} at the marked point`)
}
const selectedStructure = computed(() =>
  selected.value?.kind === 'structure'
    ? (structures.value.find((s) => s.id === selected.value!.id) ?? null)
    : null,
)
function setStructureField(key: 'x' | 'y' | 'rot', value: string) {
  const s = selectedStructure.value
  if (!s) return
  const n = key === 'rot' ? Number(value) : fromDisplay(value, units.value)
  if (n === null || !Number.isFinite(n)) return
  commit(
    'moved a structure',
    setStructure(doc.value, s.id, { part: s.part, x: s.x, y: s.y, rot: s.rot, [key]: n }),
  )
}

function addClump() {
  const blocked = nearTrack(graph.value)
  const lakesNow = lakes.value
  const roadsNow = scenery.value.roads ?? {}
  const placed = scatterTrees(
    Math.floor(Math.random() * 1e6),
    mark,
    5 * IN,
    10,
    (x, y) =>
      blocked(x, y) ||
      !pointInOutline(x, y, doc.value.benchwork.outline) ||
      lakesNow.some((l) => pointInOutline(x, y, l.outline)) ||
      onRoad(roadsNow, x, y, 6),
  )
  if (placed.length === 0) {
    announce(
      'no room for trees there: the marked point is on the track, on a road, in water or off the table.',
    )
    return
  }
  const before = trees.value.length
  if (!commit('added trees', addTrees(doc.value, placed)))
    return full('trees', SCENERY_LIMITS.trees)
  announce(`added ${trees.value.length - before} trees round the marked point`)
}

function removeSelected() {
  const s = selected.value
  if (!s) return
  if (s.kind === 'hill') commit('removed a hill', setHill(doc.value, s.id, undefined))
  else if (s.kind === 'lake') commit('removed a lake', setWater(doc.value, s.id, undefined))
  else if (s.kind === 'road') commit('removed a road', setRoad(doc.value, s.id, undefined))
  else commit('removed a structure', setStructure(doc.value, s.id, undefined))
  selected.value = null
  announce('removed')
}

/** Moves the selected hill, lake or structure to the marked point. */
function moveSelected() {
  const s = selected.value
  if (!s) return
  if (s.kind === 'hill' && recipe.value) {
    commit(
      'moved a hill',
      setHill(doc.value, s.id, makeHill({ ...recipe.value, x: mark.x, y: mark.y })),
    )
  } else if (s.kind === 'hill' && selectedHill.value) {
    const b = boundsOf(selectedHill.value.layers[0]!)
    const moved = moveHill(
      selectedHill.value,
      mark.x - (b.minX + b.width / 2),
      mark.y - (b.minY + b.depth / 2),
    )
    commit('moved a hill', setHill(doc.value, s.id, moved))
  } else if (s.kind === 'road' && selectedRoad.value) {
    const road = selectedRoad.value
    const b = boundsOf(road.points)
    const dx = mark.x - (b.minX + b.width / 2)
    const dy = mark.y - (b.minY + b.depth / 2)
    const points = road.points.map(([x, y]): Point => [x + dx, y + dy])
    commit('moved a road', setRoad(doc.value, road.id, { points, width: road.width }))
  } else if (s.kind === 'lake') {
    const lake = terrain.value.water[s.id]
    if (!lake) return
    const b = boundsOf(lake.outline)
    const dx = mark.x - (b.minX + b.width / 2)
    const dy = mark.y - (b.minY + b.depth / 2)
    const outline = lake.outline.map(([x, y]): Point => [x + dx, y + dy])
    commit('moved a lake', setWater(doc.value, s.id, { outline }))
  } else if (selectedStructure.value) {
    const st = selectedStructure.value
    commit(
      'moved a structure',
      setStructure(doc.value, st.id, { part: st.part, x: mark.x, y: mark.y, rot: st.rot }),
    )
  }
  announce('moved to the marked point')
}

watch([hills, lakes, structures, roads], () => {
  const s = selected.value
  if (!s) return
  const exists =
    s.kind === 'hill'
      ? terrain.value.hills[s.id]
      : s.kind === 'lake'
        ? terrain.value.water[s.id]
        : s.kind === 'road'
          ? scenery.value.roads?.[s.id]
          : scenery.value.structures[s.id]
  if (!exists) selected.value = null
})

// ------------------------------------------------------------------ drawing

const pad = computed(() => Math.max(bounds.value.width, bounds.value.depth) * 0.04)
const viewBox = computed(() => {
  const b = bounds.value
  const p = pad.value
  return `${b.minX - p} ${b.minY - p} ${b.width + 2 * p} ${b.depth + 2 * p}`
})
const pts = (outline: readonly Point[]) => outline.map((p) => p.join(',')).join(' ')
const unit = computed(() => Math.max(bounds.value.width, bounds.value.depth) / 200)
const portals = computed(() => tunnelMouths(graph.value, terrain.value, rules.value.clearance))
const drawingLabel = computed(
  () =>
    `the layout from above with its scenery: ${hills.value.length} hills, ${lakes.value.length} lakes, ` +
    `${count('tunnel')} tunnels, ${count('bridge')} bridges, ${roads.value.length} roads with ${roadCrossings.value.length} grade crossings, ` +
    `${structures.value.length} structures and ${trees.value.length} trees`,
)

// ------------------------------------------------------------------ 3D

const view = ref<'drawing' | '3d'>('drawing')
const finished = ref(true)
const loading3d = ref(false)
const problem3d = ref<string | null>(null)
const stage = ref<HTMLElement | null>(null)
let scene3d: import('@railjoiner/render3d').Scene3D | null = null

function draw3d() {
  // A photo in progress owns the scene; the layout is drawn again when it ends.
  if (!scene3d || photoBusy.value) return
  try {
    showLayout(scene3d, doc.value, graph.value, finished.value)
  } catch (error) {
    problem3d.value =
      'The 3D view could not draw this layout. ' + (error instanceof Error ? error.message : '')
    scene3d.destroy()
    scene3d = null
    view.value = 'drawing'
  }
}

// ------------------------------------------------------------------ render a photo

const photoPasses = ref(24)
const photoBusy = ref(false)
const photoStatus = ref('')
const photo = ref<{ url: string; size: string } | null>(null)
let photoJob: import('@railjoiner/render3d').PhotoJob | null = null

function dropPhoto() {
  if (photo.value) URL.revokeObjectURL(photo.value.url)
  photo.value = null
}

/** Path-traces the 3D view as it is now and offers the picture as a PNG. */
async function takePhoto(passes = photoPasses.value) {
  if (!scene3d || photoBusy.value) return
  photoBusy.value = true
  photoStatus.value = 'loading the photo renderer…'
  dropPhoto()
  try {
    const { renderPhoto } = await import('@railjoiner/render3d')
    let told = -1
    photoJob = renderPhoto(scene3d, {
      passes,
      // Said in tenths, so a screen reader is not told about every pass.
      onProgress: (done, total) => {
        const tenth = Math.floor((done / total) * 10)
        if (tenth === told) return
        told = tenth
        photoStatus.value = `rendering: pass ${done} of ${total}`
      },
    })
    const blob = await photoJob.done
    if (blob) {
      photo.value = {
        url: URL.createObjectURL(blob),
        size: `${Math.max(1, Math.round(blob.size / 1024))} KB`,
      }
      photoStatus.value = 'the photo is ready.'
    } else {
      photoStatus.value = 'stopped.'
    }
  } catch (error) {
    photoStatus.value =
      'The photo could not be rendered in this browser. ' +
      (error instanceof Error ? error.message : '')
  }
  photoJob = null
  photoBusy.value = false
  draw3d()
}

async function setView(next: 'drawing' | '3d') {
  photoJob?.cancel()
  problem3d.value = null
  if (next === 'drawing') {
    scene3d?.destroy()
    scene3d = null
    view.value = next
    return
  }
  view.value = next
  loading3d.value = true
  await nextTick()
  try {
    const { Scene3D } = await import('@railjoiner/render3d')
    if (!stage.value) throw new Error('nowhere to draw')
    scene3d = new Scene3D(stage.value)
    scene3d.setCamera('trackside')
    draw3d()
  } catch (error) {
    problem3d.value =
      'The 3D view could not start in this browser, so the drawing is shown instead. ' +
      (error instanceof Error ? error.message : '')
    view.value = 'drawing'
  }
  loading3d.value = false
}
function orbit(change: { azimuth?: number; elevation?: number; zoom?: number }) {
  scene3d?.moveOrbit(change)
}
let dragFrom: { x: number; y: number } | null = null
function onPointerDown(e: PointerEvent) {
  dragFrom = { x: e.clientX, y: e.clientY }
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function onPointerMove(e: PointerEvent) {
  if (!dragFrom) return
  orbit({ azimuth: -(e.clientX - dragFrom.x) * 0.008, elevation: (e.clientY - dragFrom.y) * 0.006 })
  dragFrom = { x: e.clientX, y: e.clientY }
}
function onWheel(e: WheelEvent) {
  e.preventDefault()
  orbit({ zoom: Math.exp(e.deltaY * 0.0012) })
}
watch([doc, graph, finished], () => draw3d(), { flush: 'post' })
onBeforeUnmount(() => {
  photoJob?.cancel()
  dropPhoto()
  scene3d?.destroy()
  scene3d = null
})
onMounted(() => {
  ;(window as unknown as { __railjoinerScenery?: unknown }).__railjoinerScenery = {
    scene: () => scene3d?.stats() ?? null,
    photo: (passes: number) => takePhoto(passes),
  }
})

const sheetChoice = computed(() => (terrain.value.sheet > 30 ? '2' : '1'))
function setTrackSupport(value: string) {
  commit(
    'changed what holds the track up',
    setSupport(doc.value, value === 'piers' ? 'piers' : 'foam'),
  )
}
function setSheet(value: string) {
  commit('changed the foam thickness', setFoamSheet(doc.value, value === '2' ? 2 * IN : IN))
}
</script>

<template>
  <AppFrame>
    <div class="head">
      <h1 class="title">scenery</h1>
      <div class="head-side no-print">
        <div role="group" aria-labelledby="sc-view" class="row">
          <span id="sc-view" class="sr-only">view</span>
          <button
            type="button"
            class="nv"
            :aria-pressed="view === 'drawing'"
            @click="setView('drawing')"
          >
            drawing
          </button>
          <button
            type="button"
            class="nv"
            :aria-pressed="view === '3d'"
            :disabled="loading3d"
            @click="setView('3d')"
          >
            3D
          </button>
        </div>
      </div>
    </div>

    <p v-if="session.ready.value && session.readOnly.value" class="notice">
      This layout is open in another tab, so it is read-only here.
    </p>
    <p v-if="problem3d" class="notice" role="alert">{{ problem3d }}</p>

    <div class="work">
      <div class="stage">
        <template v-if="view === 'drawing'">
          <svg
            class="bw"
            role="img"
            :aria-label="drawingLabel"
            :viewBox="viewBox"
            style="cursor: crosshair"
            @click="onDrawingClick"
            @contextmenu.prevent="onDrawingMenu"
          >
            <polygon :points="pts(doc.benchwork.outline)" class="dg-outline" />
            <polygon
              v-for="l in lakes"
              :key="l.id"
              :points="pts(l.outline)"
              class="sc-water"
              :class="{ 'is-selected': selected?.kind === 'lake' && selected.id === l.id }"
            />
            <polyline
              v-for="r in roads"
              :key="r.id"
              :points="pts(r.points)"
              :stroke-width="r.width"
              class="sc-road"
              :class="{ 'is-selected': selected?.kind === 'road' && selected.id === r.id }"
            />
            <g
              v-for="h in hills"
              :key="h.id"
              class="sc-hill"
              :class="{ 'is-selected': selected?.kind === 'hill' && selected.id === h.id }"
            >
              <polygon v-for="(layer, k) in h.hill.layers" :key="k" :points="pts(layer)" />
            </g>
            <path :d="track" class="sc-track" />
            <rect
              v-for="p in portals"
              :key="`${p.x}-${p.y}`"
              :x="-unit * 1.2"
              :y="-unit * 2.2"
              :width="unit * 2.4"
              :height="unit * 4.4"
              :transform="`translate(${p.x} ${p.y}) rotate(${p.rot})`"
              class="sc-portal"
            />
            <rect
              v-for="s in structures"
              :key="s.id"
              :x="-(s.spec?.width ?? 20) / 2"
              :y="-(s.spec?.depth ?? 20) / 2"
              :width="s.spec?.width ?? 20"
              :height="s.spec?.depth ?? 20"
              :transform="`translate(${s.x} ${s.y}) rotate(${s.rot})`"
              class="sc-structure"
              :class="{ 'is-selected': selected?.kind === 'structure' && selected.id === s.id }"
            />
            <circle
              v-for="(t, i) in trees"
              :key="i"
              :cx="t.x"
              :cy="t.y"
              :r="6 * t.size"
              class="sc-tree"
            />
            <rect
              v-for="c in roadCrossings"
              :key="`x-${c.x}-${c.y}`"
              :x="c.x - unit * 1.6"
              :y="c.y - unit * 1.6"
              :width="unit * 3.2"
              :height="unit * 3.2"
              class="sc-crossing"
            />
            <polyline v-if="sketch.length" :points="pts(sketch)" class="sc-sketch" />
            <circle
              v-for="(p, i) in sketch"
              :key="`sk-${i}`"
              :cx="p[0]"
              :cy="p[1]"
              :r="unit * 1.1"
              class="sc-sketch-point"
            />
            <path
              :d="`M${mark.x - unit * 3} ${mark.y}H${mark.x + unit * 3}M${mark.x} ${mark.y - unit * 3}V${mark.y + unit * 3}`"
              class="sc-mark"
            />
          </svg>
          <p class="lb">
            lines are hill layers, like contours; grey bands are roads, and a square marks each
            grade crossing. the cross is the marked point, where new things go. click the drawing to
            move it, or type its position. right-click anything for what can be done with it.
          </p>
        </template>
        <template v-else>
          <p v-if="loading3d" class="lb" role="status">loading the 3D view…</p>
          <div
            ref="stage"
            class="rn is-3d"
            role="img"
            :aria-label="drawingLabel"
            @pointerdown="onPointerDown"
            @pointermove="onPointerMove"
            @pointerup="dragFrom = null"
            @pointercancel="dragFrom = null"
            @wheel="onWheel"
          ></div>
          <div class="row no-print" role="group" aria-label="camera">
            <button type="button" class="tx" @click="orbit({ azimuth: -0.25 })">turn left</button>
            <button type="button" class="tx" @click="orbit({ azimuth: 0.25 })">turn right</button>
            <button type="button" class="tx" @click="orbit({ elevation: 0.12 })">higher</button>
            <button type="button" class="tx" @click="orbit({ elevation: -0.12 })">lower</button>
            <button type="button" class="tx" @click="orbit({ zoom: 0.8 })">closer</button>
            <button type="button" class="tx" @click="orbit({ zoom: 1.25 })">further</button>
          </div>
          <div class="row no-print" role="group" aria-label="photo">
            <label class="lb" for="photo-q" style="align-self: center">photo quality</label>
            <select id="photo-q" v-model.number="photoPasses" :disabled="photoBusy">
              <option :value="24">quick: 24 passes</option>
              <option :value="96">good: 96 passes</option>
              <option :value="400">fine: 400 passes</option>
            </select>
            <button type="button" class="tx" :disabled="photoBusy" @click="takePhoto()">
              render a photo
            </button>
            <button v-if="photoBusy" type="button" class="tx" @click="photoJob?.cancel()">
              stop
            </button>
          </div>
          <p v-if="photoStatus" class="lb" role="status" data-test="photo-status">
            {{ photoStatus }}
          </p>
          <template v-if="photo">
            <a
              class="tx no-print"
              :href="photo.url"
              :download="`${slug(doc.name)}-photo.png`"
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
            a photo traces the light in the scene from where you are looking. it takes from a few
            seconds to a few minutes, and the view cannot be moved while it runs.
          </p>
          <div role="group" aria-labelledby="sc-hills" class="row no-print">
            <span id="sc-hills" class="lb" style="align-self: center">show hills as</span>
            <button type="button" class="nv" :aria-pressed="!finished" @click="finished = false">
              bare foam
            </button>
            <button type="button" class="nv" :aria-pressed="finished" @click="finished = true">
              finished
            </button>
          </div>
        </template>
      </div>

      <div class="side" style="flex: 1 1 320px">
        <section class="section no-print" aria-labelledby="sc-add">
          <h2 id="sc-add" class="lb">add at the marked point, in {{ unitName }}</h2>
          <div class="num-field">
            <label class="lb" for="mark-x" style="flex: 1 1 100px">from the left</label>
            <input
              id="mark-x"
              type="number"
              :step="step"
              inputmode="decimal"
              :value="toDisplay(mark.x - bounds.minX, units)"
              @change="
                setMark(
                  'x',
                  String(
                    Number(($event.target as HTMLInputElement).value) +
                      toDisplay(bounds.minX, units),
                  ),
                )
              "
            />
          </div>
          <div class="num-field">
            <label class="lb" for="mark-y" style="flex: 1 1 100px">from the back</label>
            <input
              id="mark-y"
              type="number"
              :step="step"
              inputmode="decimal"
              :value="toDisplay(mark.y - bounds.minY, units)"
              @change="
                setMark(
                  'y',
                  String(
                    Number(($event.target as HTMLInputElement).value) +
                      toDisplay(bounds.minY, units),
                  ),
                )
              "
            />
          </div>
          <div class="row">
            <button type="button" class="tx" :disabled="session.readOnly.value" @click="addHill">
              add a hill
            </button>
            <button type="button" class="tx" :disabled="session.readOnly.value" @click="addLake">
              add a lake
            </button>
            <button type="button" class="tx" :disabled="session.readOnly.value" @click="addClump">
              add trees
            </button>
          </div>
          <div class="field">
            <label class="lb" for="st-part">structure</label>
            <select id="st-part" v-model="structurePart">
              <option v-for="s in STRUCTURES" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select>
          </div>
          <button type="button" class="tx" :disabled="session.readOnly.value" @click="addStructure">
            add this structure
          </button>
        </section>

        <section class="section no-print" aria-labelledby="sc-sketch">
          <h2 id="sc-sketch" class="lb">draw a road or a hill</h2>
          <p style="margin: 0; font-size: 15px" data-test="sketch">
            {{
              sketch.length === 0
                ? 'mark a point and add it, then the next. two points make a road; three or more can be the outline of a hill.'
                : `${sketch.length} ${sketch.length === 1 ? 'point' : 'points'} in the sketch`
            }}
          </p>
          <div class="row">
            <button type="button" class="tx" @click="addSketchPoint">add the marked point</button>
            <button
              type="button"
              class="tx"
              :aria-pressed="sketching"
              @click="sketching = !sketching"
            >
              add a point with each click
            </button>
          </div>
          <div v-if="sketch.length" class="row">
            <button
              type="button"
              class="tx"
              :disabled="session.readOnly.value || sketch.length < 2"
              @click="roadFromSketch"
            >
              make it a road
            </button>
            <button
              type="button"
              class="tx"
              :disabled="session.readOnly.value || sketch.length < 3"
              @click="hillFromSketch"
            >
              make it a hill
            </button>
            <button type="button" class="tx" @click="undoSketchPoint">take back a point</button>
            <button type="button" class="tx" @click="clearSketch">clear the sketch</button>
          </div>
        </section>

        <section class="section" aria-labelledby="sc-list">
          <h2 id="sc-list" class="lb">on the layout</h2>
          <ul class="plain" data-test="things">
            <li v-for="(h, i) in hills" :key="h.id">
              <button
                type="button"
                class="tx"
                style="min-height: 32px"
                :aria-pressed="selected?.kind === 'hill' && selected.id === h.id"
                @click="selected = { kind: 'hill', id: h.id }"
              >
                hill {{ i + 1 }}, {{ h.hill.layers.length }} layers
              </button>
            </li>
            <li v-for="(l, i) in lakes" :key="l.id">
              <button
                type="button"
                class="tx"
                style="min-height: 32px"
                :aria-pressed="selected?.kind === 'lake' && selected.id === l.id"
                @click="selected = { kind: 'lake', id: l.id }"
              >
                lake {{ i + 1 }}
              </button>
            </li>
            <li v-for="s in structures" :key="s.id">
              <button
                type="button"
                class="tx"
                style="min-height: 32px"
                :aria-pressed="selected?.kind === 'structure' && selected.id === s.id"
                @click="selected = { kind: 'structure', id: s.id }"
              >
                {{ s.spec?.name ?? s.part }}
              </button>
            </li>
            <li v-for="(r, i) in roads" :key="r.id">
              <button
                type="button"
                class="tx"
                style="min-height: 32px"
                :aria-pressed="selected?.kind === 'road' && selected.id === r.id"
                @click="selected = { kind: 'road', id: r.id }"
              >
                road {{ i + 1 }}, {{ fmt(roadLength(r)) }}
              </button>
            </li>
            <li
              v-if="hills.length + lakes.length + structures.length + roads.length === 0"
              class="lb"
            >
              nothing yet. mark a point and add a hill, a lake or a structure.
            </li>
          </ul>
          <div v-if="selected" class="row no-print">
            <button
              type="button"
              class="tx"
              :disabled="session.readOnly.value"
              @click="moveSelected"
            >
              move it to the marked point
            </button>
            <button
              type="button"
              class="tx"
              :disabled="session.readOnly.value"
              @click="removeSelected"
            >
              remove it
            </button>
          </div>
          <button
            v-if="trees.length"
            type="button"
            class="tx no-print"
            :disabled="session.readOnly.value"
            @click="commit('removed the trees', clearTrees(doc))"
          >
            remove all {{ trees.length }} trees
          </button>
        </section>

        <section v-if="selectedStructure" class="section no-print" aria-labelledby="sc-st">
          <h2 id="sc-st" class="lb">{{ selectedStructure.spec?.name }}</h2>
          <div class="num-field">
            <label class="lb" for="st-rot" style="flex: 1 1 100px">turned, degrees</label>
            <input
              id="st-rot"
              type="number"
              step="15"
              inputmode="numeric"
              :value="selectedStructure.rot"
              :disabled="session.readOnly.value"
              @change="setStructureField('rot', ($event.target as HTMLInputElement).value)"
            />
          </div>
        </section>

        <section v-if="selectedRoad" class="section no-print" aria-labelledby="sc-rd">
          <h2 id="sc-rd" class="lb">road</h2>
          <div class="num-field">
            <label class="lb" for="rd-width" style="flex: 1 1 100px">width, {{ unitName }}</label>
            <input
              id="rd-width"
              type="number"
              :step="units === 'in' ? 0.25 : 5"
              inputmode="decimal"
              :value="toDisplay(selectedRoad.width, units)"
              :disabled="session.readOnly.value"
              @change="setRoadWidth(($event.target as HTMLInputElement).value)"
            />
          </div>
          <p class="lb">
            a two-lane road is about {{ fmt(ROAD_WIDTH) }} wide in N scale. roads lie flat on the
            table: they do not climb hills yet.
          </p>
        </section>

        <section v-if="selectedHill" class="section" aria-labelledby="sc-foam">
          <h2 id="sc-foam" class="lb">foam terrain</h2>
          <div style="display: flex; align-items: flex-end; gap: 16px">
            <span class="big" data-test="layers">{{ selectedHill.layers.length }}</span>
            <span style="font-size: 17px; line-height: 1.3">
              layers of {{ fmt(terrain.sheet) }}<br />foam board
            </span>
          </div>
          <svg
            viewBox="0 0 270 60"
            role="img"
            :aria-label="`side view of the hill: ${selectedHill.layers.length} foam layers stacked, each smaller than the one below`"
            style="width: 100%; height: auto; margin: 8px 0 4px"
          >
            <rect
              v-for="(p, k) in profile"
              :key="k"
              :x="p.x"
              :y="p.y"
              :width="p.width"
              :height="p.height"
              class="sc-layer"
            />
            <path d="M0 57H270" class="sc-layer" />
          </svg>
          <div class="table-wrap">
            <table class="tbl" data-test="layer-table">
              <thead>
                <tr>
                  <th scope="col">layer</th>
                  <th scope="col" class="num">piece of foam</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in layerRows" :key="row.level">
                  <th scope="row" style="font-weight: 400">
                    layer {{ row.level }}{{ row.level === layerRows.length ? ', the summit' : '' }}
                  </th>
                  <td class="num">{{ fmt(row.depth) }} × {{ fmt(row.width) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-if="!recipe" class="num-field no-print">
            <label class="lb" for="drawn-layers" style="flex: 1 1 100px">layers</label>
            <input
              id="drawn-layers"
              type="number"
              min="1"
              max="16"
              step="1"
              inputmode="numeric"
              :value="selectedHill.layers.length"
              :disabled="session.readOnly.value"
              @change="setDrawnLayers(($event.target as HTMLInputElement).value)"
            />
          </div>
          <p v-if="!recipe" class="lb">
            drawn by hand: the bottom layer is your outline, and each layer above is the same shape
            drawn in toward its middle.
          </p>
          <template v-if="recipe">
            <div class="num-field no-print">
              <label class="lb" for="h-layers" style="flex: 1 1 120px">layers</label>
              <input
                id="h-layers"
                type="number"
                min="1"
                max="16"
                step="1"
                inputmode="numeric"
                :value="recipe.layers"
                :disabled="session.readOnly.value"
                @change="setRecipe('layers', ($event.target as HTMLInputElement).value)"
              />
            </div>
            <div class="num-field no-print">
              <label class="lb" for="h-width" style="flex: 1 1 120px">length, {{ unitName }}</label>
              <input
                id="h-width"
                type="number"
                min="0"
                :step="step"
                inputmode="decimal"
                :value="toDisplay(recipe.width, units)"
                :disabled="session.readOnly.value"
                @change="setRecipe('width', ($event.target as HTMLInputElement).value)"
              />
            </div>
            <div class="num-field no-print">
              <label class="lb" for="h-depth" style="flex: 1 1 120px">width, {{ unitName }}</label>
              <input
                id="h-depth"
                type="number"
                min="0"
                :step="step"
                inputmode="decimal"
                :value="toDisplay(recipe.depth, units)"
                :disabled="session.readOnly.value"
                @change="setRecipe('depth', ($event.target as HTMLInputElement).value)"
              />
            </div>
            <div class="num-field no-print">
              <label class="lb" for="h-rot" style="flex: 1 1 120px">turned, degrees</label>
              <input
                id="h-rot"
                type="number"
                step="15"
                inputmode="numeric"
                :value="recipe.rot"
                :disabled="session.readOnly.value"
                @change="setRecipe('rot', ($event.target as HTMLInputElement).value)"
              />
            </div>
          </template>
        </section>

        <section class="section" aria-labelledby="sc-buy">
          <h2 id="sc-buy" class="lb">foam for the hills</h2>
          <div class="field no-print">
            <label class="lb" for="sheet">sheet thickness</label>
            <select
              id="sheet"
              :value="sheetChoice"
              :disabled="session.readOnly.value"
              @change="setSheet(($event.target as HTMLSelectElement).value)"
            >
              <option value="1">1 in foam board</option>
              <option value="2">2 in foam board</option>
            </select>
          </div>
          <p style="margin: 0; font-size: 15px" data-test="foam">
            {{ foam.sheets }} {{ foam.sheets === 1 ? 'sheet' : 'sheets' }} of
            {{ fmt(terrain.sheet) }} foam, 4 × 8 ft, for {{ foam.pieces }}
            {{ foam.pieces === 1 ? 'piece' : 'pieces' }}
          </p>
          <NuxtLink v-if="hills.length" class="tx no-print" to="/app/templates">
            print cutting templates
          </NuxtLink>
        </section>

        <section v-if="raised.length > 0" class="section" aria-labelledby="sc-up">
          <h2 id="sc-up" class="lb">raised track</h2>
          <p style="margin: 0; font-size: 15px" data-test="raised">
            {{ fmt(raised.length) }} of track is off the table, up to {{ fmt(raised.top) }} high.
          </p>
          <div class="field no-print">
            <label class="lb" for="support">it stands on</label>
            <select
              id="support"
              :value="support"
              :disabled="session.readOnly.value"
              @change="setTrackSupport(($event.target as HTMLSelectElement).value)"
            >
              <option value="foam">a foam incline</option>
              <option value="piers">the maker's piers, one at each joint</option>
            </select>
          </div>
          <p class="lb">
            {{
              support === 'piers'
                ? 'piers are counted in the parts list where the track system has them.'
                : 'cut the incline from foam board, or buy ready-made foam risers of the same grade.'
            }}
          </p>
        </section>

        <section class="section" aria-labelledby="sc-chk">
          <h2 id="sc-chk" class="lb">checks</h2>
          <ul class="plain" data-test="scenery-checks">
            <li v-for="p in problems" :key="p">{{ p }}</li>
            <li v-if="problems.length === 0">no problems found</li>
          </ul>
        </section>
      </div>
    </div>

    <dl class="strip counts" data-test="counts">
      <div class="pc">
        <dt class="lb">hills</dt>
        <dd>{{ hills.length }}</dd>
      </div>
      <div class="pc">
        <dt class="lb">lakes</dt>
        <dd>{{ lakes.length }}</dd>
      </div>
      <div class="pc">
        <dt class="lb">tunnels</dt>
        <dd>{{ count('tunnel') }}</dd>
      </div>
      <div class="pc">
        <dt class="lb">bridges</dt>
        <dd>{{ count('bridge') }}</dd>
      </div>
      <div class="pc">
        <dt class="lb">roads</dt>
        <dd>{{ roads.length }}</dd>
      </div>
      <div class="pc">
        <dt class="lb">grade crossings</dt>
        <dd>{{ roadCrossings.length }}</dd>
      </div>
      <div class="pc">
        <dt class="lb">structures</dt>
        <dd>{{ structures.length }}</dd>
      </div>
      <div class="pc">
        <dt class="lb">trees</dt>
        <dd>{{ trees.length }}</dd>
      </div>
    </dl>
  </AppFrame>
</template>
