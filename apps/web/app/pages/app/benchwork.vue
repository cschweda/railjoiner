<script setup lang="ts">
import {
  LUMBER,
  REACH,
  STYLES,
  STYLE_IDS,
  boundsOf,
  buildFrame,
  cutList,
  edgesOf,
  fitsIn,
  outlineFor,
  setBenchwork,
  shapeOf,
  trackPathData,
  type Benchwork,
  type OutlineShape,
  type StyleId,
  CLEAR_HEIGHT,
  shadowBox,
} from '@railjoiner/engine'
import { menuPoint, openMenu, underButton, type MenuItem } from '~/lib/menu'
import { announce, session } from '~/lib/session'
import { formatLength, fromDisplay, toDisplay } from '~/lib/units'

useHead({ title: 'benchwork · railjoiner' })

const doc = session.doc
const units = computed(() => session.settings.units)
const unitName = computed(() => (units.value === 'in' ? 'inches' : 'millimeters'))
const step = computed(() => (units.value === 'in' ? 0.5 : 10))
const fmt = (mm: number) => formatLength(mm, units.value)

const bench = computed(() => doc.value.benchwork as Benchwork)
const style = computed(() => STYLES[bench.value.type])
const frame = computed(() => buildFrame(bench.value))
const list = computed(() => cutList(bench.value, frame.value))
const bounds = computed(() => boundsOf(bench.value.outline))
const shape = computed(() => shapeOf(bench.value.outline))
const edges = computed(() => edgesOf(bench.value.outline))
const reachable = computed(() => new Set(bench.value.reachable ?? edges.value.map((_, i) => i)))

function commit(label: string, next: Benchwork) {
  if (session.readOnly.value) return
  session.store.commit(label, setBenchwork(doc.value, next))
}

function setStyle(id: StyleId) {
  const s = STYLES[id]
  const next: Benchwork = {
    ...bench.value,
    type: id,
    lumber: s.lumber,
    railHeight: s.railHeight,
    crossMemberSpacing: s.crossMemberSpacing,
  }
  commit('changed the benchwork style', next)
  announce(`${s.name}. ${s.summary}`)
}

/** Rebuilds the outline from the shape's numbers, keeping its top left corner where it is. */
function setShape(next: OutlineShape) {
  const b = bounds.value
  const outline = outlineFor(next).map(([x, y]): [number, number] => [x + b.minX, y + b.minY])
  // The edges are renumbered, so which ones can be stood at starts again as all of them.
  const changed: Benchwork = { ...bench.value, outline }
  delete changed.reachable
  commit('changed the tabletop', changed)
}

function setKind(kind: OutlineShape['kind']) {
  const { width, depth } = bounds.value
  if (kind === 'rectangle') return setShape({ kind, width, depth })
  setShape({ kind, width, depth, cutWidth: width / 2, cutDepth: depth / 2 })
}

function setDimension(key: 'width' | 'depth' | 'cutWidth' | 'cutDepth', value: string) {
  const mm = fromDisplay(value, units.value)
  const current = shape.value
  if (!current || mm === null || mm < 100) return
  setShape({ ...current, [key]: mm } as OutlineShape)
}

function setNumber(key: 'railHeight' | 'crossMemberSpacing', value: string) {
  const mm = fromDisplay(value, units.value)
  if (mm === null || mm < 50) return
  commit('changed the benchwork', { ...bench.value, [key]: mm })
}

function toggleEdge(i: number, on: boolean) {
  const next = new Set(reachable.value)
  if (on) next.add(i)
  else next.delete(i)
  commit('changed which edges can be reached', {
    ...bench.value,
    reachable: [...next].sort((a, b) => a - b),
  })
}

/**
 * The right-click menu on the top view: for the edge of the table nearest the pointer, and
 * for what the drawing shows.
 */
function onBenchMenu(e: MouseEvent) {
  const at = menuPoint(e)
  const svg = e.currentTarget as SVGSVGElement
  benchMenu(
    at,
    at.byKeyboard
      ? null
      : new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse()),
  )
}

/** The same menu, about a point on the drawing or, from the button, about the drawing. */
function benchMenu(at: { x: number; y: number }, p: { x: number; y: number } | null) {
  const items: MenuItem[] = []
  let title = 'the benchwork'
  if (p) {
    let nearest = -1
    let best = Math.max(bounds.value.width, bounds.value.depth) * 0.12
    edges.value.forEach(([[x1, y1], [x2, y2]], i) => {
      const vx = x2 - x1
      const vy = y2 - y1
      const len = vx * vx + vy * vy
      const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - x1) * vx + (p.y - y1) * vy) / len))
      const d = Math.hypot(p.x - x1 - t * vx, p.y - y1 - t * vy)
      if (d < best) {
        best = d
        nearest = i
      }
    })
    if (nearest >= 0) {
      const on = reachable.value.has(nearest)
      title = `edge ${nearest + 1} of the table`
      items.push({
        label: on ? 'I cannot stand at this edge' : 'I can stand at this edge',
        run: () => toggleEdge(nearest, !on),
        disabled: session.readOnly.value,
      })
    }
  }
  items.push(
    {
      label: showTrack.value ? 'hide the track' : 'show the track',
      run: () => (showTrack.value = !showTrack.value),
    },
    {
      label: showReach.value ? 'stop shading what is hard to reach' : 'shade what is hard to reach',
      run: () => (showReach.value = !showReach.value),
    },
    { label: 'print', run: print },
  )
  openMenu(at, title, items)
}

function setSpace(key: 'width' | 'depth', value: string) {
  const mm = fromDisplay(value, units.value)
  const now = bench.value.space ?? { width: bounds.value.width, depth: bounds.value.depth }
  if (mm === null || mm <= 0) {
    const next: Benchwork = { ...bench.value }
    delete next.space
    return commit('cleared the space to fit', next)
  }
  commit('changed the space to fit', { ...bench.value, space: { ...now, [key]: mm } })
}

const fits = computed(() =>
  bench.value.space ? fitsIn(bench.value.outline, bench.value.space) : null,
)

/** A plain name for an edge: which side of the table it is on, and how long. */
function edgeName(i: number): string {
  const [p, q] = edges.value[i]!
  const b = bounds.value
  const midX = (p[0] + q[0]) / 2
  const midY = (p[1] + q[1]) / 2
  const length = fmt(Math.hypot(q[0] - p[0], q[1] - p[1]))
  const horizontal = Math.abs(p[1] - q[1]) < 0.01
  let side = 'inner'
  if (horizontal && Math.abs(midY - b.minY) < 0.5) side = 'back'
  else if (horizontal && Math.abs(midY - b.maxY) < 0.5) side = 'front'
  else if (!horizontal && Math.abs(midX - b.minX) < 0.5) side = 'left'
  else if (!horizontal && Math.abs(midX - b.maxX) < 0.5) side = 'right'
  return `${side} edge, ${length}`
}

// ------------------------------------------------------------------ drawing

const showTrack = ref(true)
const showReach = ref(false)
const pad = computed(() => Math.max(bounds.value.width, bounds.value.depth) * 0.09)
const viewBox = computed(() => {
  const b = bounds.value
  const p = pad.value
  return `${b.minX - p * 1.6} ${b.minY - p * 0.6} ${b.width + p * 2.2} ${b.depth + p * 1.9}`
})
const points = computed(() => bench.value.outline.map((p) => p.join(',')).join(' '))
const track = computed(() => trackPathData(session.graph.value))
const thickness = computed(() => LUMBER[bench.value.lumber].thickness)
const cross = computed(() => frame.value.boards.filter((b) => b.role === 'cross member'))
const reachEdges = computed(() => edges.value.filter((_, i) => reachable.value.has(i)))
const text = computed(() => pad.value * 0.36)

const drawingLabel = computed(() => {
  const b = bounds.value
  const parts = [`top view of the frame: ${style.value.name}, ${fmt(b.width)} by ${fmt(b.depth)}`]
  if (style.value.frame) parts.push(`${cross.value.length} cross members`)
  if (frame.value.legs.length) parts.push(`${frame.value.legs.length} legs`)
  if (frame.value.brackets.length) parts.push(`${frame.value.brackets.length} brackets`)
  return parts.join(', ')
})

// Side view, drawn to scale: floor, legs, frame, plywood, foam.
const side = computed(() => {
  const s = style.value
  const railHeight = bench.value.railHeight
  const top = railHeight - s.foam - s.plywood
  const depth = LUMBER[bench.value.lumber].depth
  const width = bounds.value.width
  return { railHeight, top, depth, width, foam: s.foam, plywood: s.plywood, framed: s.frame }
})
const sideBox = computed(() => {
  const s = side.value
  const m = Math.max(s.width, s.railHeight) * 0.08
  return `${-m * 2.4} ${-m} ${s.width + m * 3.2} ${s.railHeight + m * 2}`
})
const sideText = computed(() => Math.max(side.value.width, side.value.railHeight) * 0.035)

const hardware = computed(() => {
  const l = list.value
  const rows: { name: string; quantity: number }[] = []
  for (const s of l.stock) {
    rows.push({ name: `${LUMBER[s.lumber].name}, 8 ft board`, quantity: s.boards })
  }
  if (l.plywoodSheets)
    rows.push({ name: `1/2 in plywood, 4 × 8 ft sheet`, quantity: l.plywoodSheets })
  if (l.foamSheets) {
    rows.push({
      name: `${fmt(style.value.foam)} foam board, 4 × 8 ft sheet`,
      quantity: l.foamSheets,
    })
  }
  if (l.brackets) rows.push({ name: 'heavy shelf bracket', quantity: l.brackets })
  if (l.casters) rows.push({ name: 'locking caster, 2 to 3 in', quantity: l.casters })
  if (l.foldingLegSets)
    rows.push({ name: 'folding banquet-table legs, set', quantity: l.foldingLegSets })
  if (l.levelers) rows.push({ name: 'leveling T-nut and bolt', quantity: l.levelers })
  return rows
})
/** The case and glass of a coffee table built from scratch. */
const box = computed(() => shadowBox(bench.value))
/** The tallest hill on the layout, to check it fits under the glass. */
const tallest = computed(() => {
  const terrain = doc.value.terrain
  if (!terrain) return 0
  return Math.max(0, ...Object.values(terrain.hills).map((h) => h.layers.length * terrain.sheet))
})
function setClear(value: string) {
  const mm = fromDisplay(value, units.value)
  if (mm === null) return
  const clearHeight = Math.max(CLEAR_HEIGHT.min, Math.min(CLEAR_HEIGHT.max, mm))
  commit('changed the height under the glass', { ...bench.value, clearHeight })
}
const tooLong = computed(() => list.value.stock.flatMap((s) => s.tooLong))

function print() {
  window.print()
}
</script>

<template>
  <AppFrame>
    <div class="head">
      <h1 class="title">benchwork</h1>
      <div class="head-side">
        <p class="lb">
          {{ style.name }}<br />
          <span class="nm" data-test="size">{{ fmt(bounds.width) }} × {{ fmt(bounds.depth) }}</span>
          · {{ fmt(bench.railHeight) }} to the rail
        </p>
        <div class="field no-print">
          <label class="lb" for="bw-style">style</label>
          <select
            id="bw-style"
            :value="bench.type"
            :disabled="session.readOnly.value"
            @change="setStyle(($event.target as HTMLSelectElement).value as StyleId)"
          >
            <option v-for="id in STYLE_IDS" :key="id" :value="id">{{ STYLES[id].name }}</option>
          </select>
        </div>
      </div>
    </div>

    <p v-if="session.ready.value && session.readOnly.value" class="notice">
      This layout is open in another tab, so it is read-only here.
    </p>

    <div class="work">
      <div class="stage">
        <div class="row no-print">
          <label class="check"><input v-model="showTrack" type="checkbox" />show the track</label>
          <label class="check">
            <input v-model="showReach" type="checkbox" />shade what is hard to reach
          </label>
          <button type="button" class="tx" @click="print">print</button>
          <button
            type="button"
            class="tx"
            aria-haspopup="menu"
            data-test="drawing-menu"
            @click="benchMenu(underButton($event), null)"
          >
            drawing menu
          </button>
        </div>

        <svg
          class="bw"
          role="img"
          :aria-label="drawingLabel"
          :viewBox="viewBox"
          @contextmenu.prevent="onBenchMenu"
        >
          <defs>
            <clipPath id="bw-clip"><polygon :points="points" /></clipPath>
            <mask
              id="bw-far"
              maskUnits="userSpaceOnUse"
              :x="bounds.minX"
              :y="bounds.minY"
              :width="bounds.width"
              :height="bounds.depth"
            >
              <rect
                :x="bounds.minX"
                :y="bounds.minY"
                :width="bounds.width"
                :height="bounds.depth"
                fill="white"
              />
              <line
                v-for="(e, i) in reachEdges"
                :key="i"
                :x1="e[0][0]"
                :y1="e[0][1]"
                :x2="e[1][0]"
                :y2="e[1][1]"
                stroke="black"
                stroke-linecap="round"
                :stroke-width="REACH.comfortable * 2"
              />
            </mask>
            <mask
              id="bw-too-far"
              maskUnits="userSpaceOnUse"
              :x="bounds.minX"
              :y="bounds.minY"
              :width="bounds.width"
              :height="bounds.depth"
            >
              <rect
                :x="bounds.minX"
                :y="bounds.minY"
                :width="bounds.width"
                :height="bounds.depth"
                fill="white"
              />
              <line
                v-for="(e, i) in reachEdges"
                :key="i"
                :x1="e[0][0]"
                :y1="e[0][1]"
                :x2="e[1][0]"
                :y2="e[1][1]"
                stroke="black"
                stroke-linecap="round"
                :stroke-width="REACH.maximum * 2"
              />
            </mask>
            <pattern
              id="bw-hatch"
              width="10"
              height="10"
              patternUnits="userSpaceOnUse"
              :patternTransform="`scale(${pad / 28}) rotate(45)`"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="10"
                class="bw-dim-line"
                style="vector-effect: none; stroke-width: 2"
              />
            </pattern>
          </defs>

          <g v-if="showReach" clip-path="url(#bw-clip)">
            <rect
              :x="bounds.minX"
              :y="bounds.minY"
              :width="bounds.width"
              :height="bounds.depth"
              class="bw-shade"
              opacity="0.14"
              mask="url(#bw-far)"
            />
            <rect
              :x="bounds.minX"
              :y="bounds.minY"
              :width="bounds.width"
              :height="bounds.depth"
              fill="url(#bw-hatch)"
              mask="url(#bw-too-far)"
            />
          </g>

          <g clip-path="url(#bw-clip)">
            <polygon
              :points="points"
              class="bw-board"
              :stroke-width="style.frame ? thickness * 2 : 0"
            />
            <line
              v-for="(b, i) in cross"
              :key="i"
              :x1="b.x1"
              :y1="b.y1"
              :x2="b.x2"
              :y2="b.y2"
              class="bw-board"
              :stroke-width="thickness"
            />
          </g>
          <path v-if="showTrack && track" :d="track" class="bw-track" />
          <polygon :points="points" class="bw-outline" />
          <rect
            v-for="(l, i) in frame.legs"
            :key="`l${i}`"
            :x="l.x - 19"
            :y="l.y - 19"
            width="38"
            height="38"
            class="bw-leg"
          />
          <circle
            v-for="(b, i) in frame.brackets"
            :key="`b${i}`"
            :cx="b.x"
            :cy="b.y"
            :r="pad * 0.12"
            class="bw-bracket"
          />

          <g aria-hidden="true">
            <line
              :x1="bounds.minX"
              :y1="bounds.maxY + pad * 0.55"
              :x2="bounds.maxX"
              :y2="bounds.maxY + pad * 0.55"
              class="bw-dim-line"
            />
            <text
              :x="bounds.minX + bounds.width / 2"
              :y="bounds.maxY + pad * 1.05"
              text-anchor="middle"
              class="bw-dim"
              :font-size="text"
            >
              {{ fmt(bounds.width) }}
            </text>
            <line
              :x1="bounds.minX - pad * 0.45"
              :y1="bounds.minY"
              :x2="bounds.minX - pad * 0.45"
              :y2="bounds.maxY"
              class="bw-dim-line"
            />
            <text
              :x="bounds.minX - pad * 0.6"
              :y="bounds.minY + bounds.depth / 2"
              text-anchor="end"
              dominant-baseline="middle"
              class="bw-dim"
              :font-size="text"
            >
              {{ fmt(bounds.depth) }}
            </text>
          </g>
        </svg>
        <p class="lb">
          top view.
          {{
            style.frame
              ? 'grey bands are the frame; squares are legs.'
              : 'this style has no built frame to draw.'
          }}
          <template v-if="showReach">
            shaded: more than 24 in from an edge you can stand at. hatched: more than 30 in.
          </template>
          <template v-if="frame.partial">
            the outline has sloping edges, so only the rails are laid out.
          </template>
        </p>

        <svg
          class="bw"
          role="img"
          :aria-label="`side view: ${fmt(side.railHeight)} from the floor to the rail, ${fmt(side.foam)} of foam on top`"
          :viewBox="sideBox"
          style="margin-top: 24px; max-height: 320px"
        >
          <line
            :x1="-sideText * 2"
            :y1="side.railHeight"
            :x2="side.width + sideText * 2"
            :y2="side.railHeight"
            class="bw-dim-line"
          />
          <template v-if="frame.legs.length">
            <rect
              x="0"
              :y="side.top"
              width="38"
              :height="side.railHeight - side.top"
              class="bw-fill"
            />
            <rect
              :x="side.width - 38"
              :y="side.top"
              width="38"
              :height="side.railHeight - side.top"
              class="bw-fill"
            />
          </template>
          <rect
            v-if="side.framed"
            x="0"
            :y="side.top"
            :width="side.width"
            :height="side.depth"
            class="bw-fill"
          />
          <rect
            v-if="side.plywood"
            x="0"
            :y="side.top - side.plywood"
            :width="side.width"
            :height="side.plywood"
            class="bw-leg"
          />
          <rect x="0" :y="0" :width="side.width" :height="side.foam" class="bw-outline" />
          <g aria-hidden="true">
            <line
              :x1="-sideText * 1.2"
              y1="0"
              :x2="-sideText * 1.2"
              :y2="side.railHeight"
              class="bw-dim-line"
            />
            <text
              :x="-sideText * 1.6"
              :y="side.railHeight / 2"
              text-anchor="end"
              dominant-baseline="middle"
              class="bw-dim"
              :font-size="sideText"
            >
              {{ fmt(side.railHeight) }}
            </text>
          </g>
        </svg>
        <p class="lb">
          side view, to scale. the outlined band is {{ fmt(side.foam) }} of foam; the floor is the
          line at the bottom.
        </p>
      </div>

      <div class="side" style="flex: 1 1 320px">
        <section class="section no-print" aria-labelledby="bw-top">
          <h2 id="bw-top" class="lb">tabletop, in {{ unitName }}</h2>
          <template v-if="shape">
            <div class="field">
              <label class="lb" for="bw-shape">shape</label>
              <select
                id="bw-shape"
                :value="shape.kind"
                :disabled="session.readOnly.value"
                @change="
                  setKind(($event.target as HTMLSelectElement).value as OutlineShape['kind'])
                "
              >
                <option value="rectangle">rectangle</option>
                <option value="L">L-shaped</option>
                <option value="U">U-shaped</option>
              </select>
            </div>
            <div class="num-field">
              <label class="lb" for="bw-w" style="flex: 1 1 120px">width</label>
              <input
                id="bw-w"
                type="number"
                :step="step"
                min="0"
                inputmode="decimal"
                :value="toDisplay(shape.width, units)"
                :disabled="session.readOnly.value"
                @change="setDimension('width', ($event.target as HTMLInputElement).value)"
              />
            </div>
            <div class="num-field">
              <label class="lb" for="bw-d" style="flex: 1 1 120px">depth</label>
              <input
                id="bw-d"
                type="number"
                :step="step"
                min="0"
                inputmode="decimal"
                :value="toDisplay(shape.depth, units)"
                :disabled="session.readOnly.value"
                @change="setDimension('depth', ($event.target as HTMLInputElement).value)"
              />
            </div>
            <template v-if="shape.kind !== 'rectangle'">
              <div class="num-field">
                <label class="lb" for="bw-cw" style="flex: 1 1 120px">width of the cut-out</label>
                <input
                  id="bw-cw"
                  type="number"
                  :step="step"
                  min="0"
                  inputmode="decimal"
                  :value="toDisplay(shape.cutWidth, units)"
                  :disabled="session.readOnly.value"
                  @change="setDimension('cutWidth', ($event.target as HTMLInputElement).value)"
                />
              </div>
              <div class="num-field">
                <label class="lb" for="bw-cd" style="flex: 1 1 120px">depth of the cut-out</label>
                <input
                  id="bw-cd"
                  type="number"
                  :step="step"
                  min="0"
                  inputmode="decimal"
                  :value="toDisplay(shape.cutDepth, units)"
                  :disabled="session.readOnly.value"
                  @change="setDimension('cutDepth', ($event.target as HTMLInputElement).value)"
                />
              </div>
            </template>
          </template>
          <p v-else class="lb">
            this tabletop has a custom outline, so its size cannot be changed here yet.
          </p>
          <div class="num-field">
            <label class="lb" for="bw-h" style="flex: 1 1 120px">floor to the rail</label>
            <input
              id="bw-h"
              type="number"
              :step="step"
              min="0"
              inputmode="decimal"
              :value="toDisplay(bench.railHeight, units)"
              :disabled="session.readOnly.value"
              @change="setNumber('railHeight', ($event.target as HTMLInputElement).value)"
            />
          </div>
          <div v-if="style.frame" class="num-field">
            <label class="lb" for="bw-s" style="flex: 1 1 120px">cross member spacing</label>
            <input
              id="bw-s"
              type="number"
              :step="step"
              min="0"
              inputmode="decimal"
              :value="toDisplay(bench.crossMemberSpacing, units)"
              :disabled="session.readOnly.value"
              @change="setNumber('crossMemberSpacing', ($event.target as HTMLInputElement).value)"
            />
          </div>
        </section>

        <section class="section no-print" aria-labelledby="bw-reach">
          <h2 id="bw-reach" class="lb">edges you can stand at</h2>
          <label v-for="(_, i) in edges" :key="i" class="check">
            <input
              type="checkbox"
              :checked="reachable.has(i)"
              :disabled="session.readOnly.value"
              @change="toggleEdge(i, ($event.target as HTMLInputElement).checked)"
            />
            {{ edgeName(i) }}
          </label>
          <p class="lb">
            untick an edge that is against a wall. reach is measured from the others.
          </p>
        </section>

        <section class="section no-print" aria-labelledby="bw-fit">
          <h2 id="bw-fit" class="lb">the space it has to fit, in {{ unitName }}</h2>
          <div class="num-field">
            <label class="lb" for="bw-sw" style="flex: 1 1 120px">width</label>
            <input
              id="bw-sw"
              type="number"
              :step="step"
              min="0"
              inputmode="decimal"
              :value="bench.space ? toDisplay(bench.space.width, units) : ''"
              :disabled="session.readOnly.value"
              @change="setSpace('width', ($event.target as HTMLInputElement).value)"
            />
          </div>
          <div class="num-field">
            <label class="lb" for="bw-sd" style="flex: 1 1 120px">depth</label>
            <input
              id="bw-sd"
              type="number"
              :step="step"
              min="0"
              inputmode="decimal"
              :value="bench.space ? toDisplay(bench.space.depth, units) : ''"
              :disabled="session.readOnly.value"
              @change="setSpace('depth', ($event.target as HTMLInputElement).value)"
            />
          </div>
          <p v-if="fits !== null" data-test="fit" style="margin: 0; font-size: 15px">
            {{
              fits
                ? 'the tabletop fits that space.'
                : 'the tabletop does not fit that space, either way round.'
            }}
          </p>
          <p v-else class="lb">enter a room, wall or furniture size to check the fit.</p>
        </section>

        <section class="section" aria-labelledby="bw-tips">
          <h2 id="bw-tips" class="lb">{{ style.name }}</h2>
          <p style="margin: 0; font-size: 15px">{{ style.summary }}</p>
          <ul class="plain">
            <li v-for="tip in style.tips" :key="tip">{{ tip }}</li>
          </ul>
          <p
            v-if="style.depthLimit && Math.min(bounds.width, bounds.depth) > style.depthLimit + 0.5"
            class="notice"
          >
            At {{ fmt(Math.min(bounds.width, bounds.depth)) }} deep this is past the
            {{ fmt(style.depthLimit) }} suggested for this style.
          </p>
        </section>
      </div>
    </div>

    <section style="margin-top: 20px" aria-labelledby="cut-h">
      <div class="table-wrap">
        <table class="tbl" data-test="cuts">
          <caption id="cut-h" class="lb">
            cut list. lengths are the actual cut, in
            {{
              unitName
            }}.
          </caption>
          <thead>
            <tr>
              <th scope="col">lumber</th>
              <th scope="col">piece</th>
              <th scope="col" class="num">length</th>
              <th scope="col" class="num">quantity</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in list.cuts" :key="`${c.lumber}-${c.role}-${c.length}`">
              <th scope="row" class="pn">{{ LUMBER[c.lumber].name }}</th>
              <td>{{ c.role }}</td>
              <td class="num">{{ fmt(c.length) }}</td>
              <td class="num">{{ c.quantity }}</td>
            </tr>
            <tr v-if="list.cuts.length === 0">
              <td colspan="4" class="lb">nothing to cut for this style</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="tooLong.length" class="notice">
        {{ tooLong.length }} {{ tooLong.length === 1 ? 'cut is' : 'cuts are' }} longer than an 8 ft
        board ({{ tooLong.map(fmt).join(', ') }}). Buy longer boards for those, or splice two.
      </p>
      <div class="table-wrap" style="margin-top: 20px">
        <table class="tbl" data-test="buy">
          <caption class="lb">
            what to buy for the benchwork
          </caption>
          <thead>
            <tr>
              <th scope="col">item</th>
              <th scope="col" class="num">quantity</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="h in hardware" :key="h.name">
              <th scope="row" style="font-weight: 400">{{ h.name }}</th>
              <td class="num">{{ h.quantity }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="lb">
        boards are counted as 8 ft lengths, cutting the longest pieces first. screws, glue and
        wiring are not listed.
      </p>
    </section>

    <section v-if="bench.type === 'coffee-table'" style="margin-top: 20px" aria-labelledby="box-h">
      <h2 id="box-h" class="lb">the case and the glass top</h2>
      <template v-if="box">
        <div class="num-field no-print" style="max-width: 420px">
          <label class="lb" for="clear-h" style="flex: 1 1 200px">
            clear height under the glass, {{ unitName }} (5 to 8 in)
          </label>
          <input
            id="clear-h"
            type="number"
            :step="units === 'in' ? 0.5 : 10"
            inputmode="decimal"
            :value="toDisplay(box.clear, units)"
            :disabled="session.readOnly.value"
            @change="setClear(($event.target as HTMLInputElement).value)"
          />
        </div>
        <p v-if="tallest > box.clear - 12" class="notice" role="alert" data-test="too-tall">
          The tallest hill is {{ fmt(tallest) }} high, which leaves no room under the glass at
          {{ fmt(box.clear) }}. Raise the clear height, or take a layer off the hill.
        </p>
        <div class="table-wrap">
          <table class="tbl" data-test="shadow-box">
            <caption class="sr-only">
              what to cut and order for the case and the glass
            </caption>
            <thead>
              <tr>
                <th scope="col">piece</th>
                <th scope="col">size</th>
                <th scope="col" class="num">quantity</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(s, i) in box.sides" :key="i">
                <th scope="row" style="font-weight: 400">
                  {{ i === 0 ? 'long side' : 'short side' }}, 3/4 in plywood or board
                </th>
                <td>{{ fmt(s.length) }} long, {{ fmt(box.sideHeight) }} tall</td>
                <td class="num">{{ s.quantity }}</td>
              </tr>
              <tr>
                <th scope="row" style="font-weight: 400">
                  ledge for the glass, 3/4 in square strip
                </th>
                <td>{{ fmt(box.ledge) }} in all, mitred to fit inside the sides</td>
                <td class="num">1</td>
              </tr>
              <tr>
                <th scope="row" style="font-weight: 400">
                  tempered glass, 1/4 in thick, polished edges
                </th>
                <td data-test="glass">{{ fmt(box.glass.width) }} × {{ fmt(box.glass.depth) }}</td>
                <td class="num">1</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p style="max-width: 640px; margin: 8px 0 0; font-size: 15px" data-test="box-how">
          Fix the four sides round the outside of the frame, flush with its bottom edge; the long
          sides cover the ends of the short ones. Fix the ledge inside them with its top
          {{ fmt(box.ledgeDrop) }} below their top edge, so the glass sits flush. That leaves
          {{ fmt(box.clear) }} from the ground of the layout to the glass, and puts the top of the
          glass {{ fmt(box.top) }} from the floor. The glass is sized 1/16 in short all round so it
          lifts out: measure the finished opening before you order it.
        </p>
      </template>
      <p v-else style="max-width: 640px; margin: 8px 0 0; font-size: 15px">
        The sides and the glass are worked out for a rectangular top. For another shape, build the
        sides round the frame and have the glass cut to a template of the finished opening.
      </p>
    </section>
  </AppFrame>
</template>
