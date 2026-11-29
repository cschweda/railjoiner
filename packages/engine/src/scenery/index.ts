import { areaOf, boundsOf, pointInOutline, type Point } from '../benchwork'
import { SHEET } from '../benchwork/styles'
import { compose, flatten } from '../geometry'
import type { Check } from '../graph/checks'
import type { TrackGraph } from '../graph'
import { inward } from '../pieces'

/**
 * Terrain and scenery. Foam is the terrain method: a hill is a stack of foam board layers,
 * stored as one outline polygon per layer, bottom first. See section 7 of the design.
 */

/** The numbers a hill was generated from, kept so it can be reshaped. The layers are the truth. */
export interface HillRecipe {
  x: number
  y: number
  width: number
  depth: number
  rot: number
  layers: number
  /** How much smaller each layer is than the one below, as a share of the bottom layer. */
  taper: number
  seed: number
}

export interface Hill {
  /** One outline per foam layer, bottom first. Every layer has the same number of points. */
  layers: Point[][]
  made?: HillRecipe
}

export interface Terrain {
  method: 'foam'
  /** Thickness of the foam board the hills are cut from. */
  sheet: number
  /** Thickness of the foam base under everything. */
  base: number
  hills: Record<string, Hill>
  water: Record<string, { outline: Point[] }>
}

/** A road: a line of points down its middle, and how wide it is. It lies flat on the table. */
export interface Road {
  points: Point[]
  width: number
}

export interface Scenery {
  structures: Record<string, { part: string; x: number; y: number; rot: number }>
  trees: Record<string, { x: number; y: number; size: number }>
  /** Absent in layouts saved before roads existed. */
  roads?: Record<string, Road>
}

export const EMPTY_TERRAIN: Terrain = {
  method: 'foam',
  sheet: 25.4,
  base: 50.8,
  hills: {},
  water: {},
}
export const EMPTY_SCENERY: Scenery = { structures: {}, trees: {} }

/**
 * How much scenery a layout may hold. The tunnel search tests track against terrain outlines,
 * so these keep it quick. The schema refuses a file past them, and so do the commands that
 * add scenery: the app must never save a layout it would then refuse to open.
 */
export const SCENERY_LIMITS = {
  hills: 30,
  lakes: 30,
  structures: 300,
  trees: 2000,
  outlinePoints: 80,
  roads: 40,
  roadPoints: 40,
} as const

/** Points round each generated outline. Every layer has the same count so layers can be lofted. */
export const OUTLINE_POINTS = 40
export const MAX_LAYERS = 16

/** A small repeatable random number generator, so a seed always gives the same shape. */
export function random(seed: number): () => number {
  let state = (Math.floor(seed) || 1) >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** An irregular closed outline: an ellipse with a gentle, repeatable wobble. */
export function blob(
  x: number,
  y: number,
  width: number,
  depth: number,
  rot: number,
  seed: number,
  scale = 1,
): Point[] {
  const next = random(seed)
  const p1 = next() * Math.PI * 2
  const p2 = next() * Math.PI * 2
  const turn = (rot * Math.PI) / 180
  const points: Point[] = []
  for (let i = 0; i < OUTLINE_POINTS; i++) {
    const a = (i / OUTLINE_POINTS) * Math.PI * 2
    const r = scale * (1 + 0.07 * Math.sin(3 * a + p1) + 0.045 * Math.sin(5 * a + p2))
    const lx = (width / 2) * r * Math.cos(a)
    const ly = (depth / 2) * r * Math.sin(a)
    points.push([
      x + lx * Math.cos(turn) - ly * Math.sin(turn),
      y + lx * Math.sin(turn) + ly * Math.cos(turn),
    ])
  }
  return points
}

/** Makes a hill from a recipe: each layer the same shape, a step smaller than the one below. */
export function makeHill(recipe: HillRecipe): Hill {
  const count = Math.max(1, Math.min(MAX_LAYERS, Math.round(recipe.layers)))
  const taper = Math.max(0.02, Math.min(0.9, recipe.taper))
  const layers: Point[][] = []
  for (let k = 0; k < count; k++) {
    // The top layer never shrinks to nothing.
    const scale = Math.max(0.12, 1 - k * taper)
    layers.push(
      blob(recipe.x, recipe.y, recipe.width, recipe.depth, recipe.rot, recipe.seed, scale),
    )
  }
  return { layers, made: { ...recipe, layers: count, taper } }
}

/**
 * A hill from an outline drawn by hand. The outline is the bottom layer; each layer above is
 * the same outline drawn in toward its middle. That keeps every layer on top of the one
 * below for any outline whose middle can see all of its edge, which is most shapes a hill
 * would have; a deeply notched outline can leave a layer overhanging.
 */
export function hillFromOutline(outline: readonly Point[], layers: number, taper = 0.22): Hill {
  const count = Math.max(1, Math.min(MAX_LAYERS, Math.round(layers)))
  const step = Math.max(0.02, Math.min(0.9, taper))
  const base = outline.slice(0, SCENERY_LIMITS.outlinePoints)
  // The middle is the centroid of the area, not the average of the corners, so a side with
  // many points does not pull it over.
  let area = 0
  let cx = 0
  let cy = 0
  base.forEach(([x1, y1], i) => {
    const [x2, y2] = base[(i + 1) % base.length]!
    const cross = x1 * y2 - x2 * y1
    area += cross
    cx += (x1 + x2) * cross
    cy += (y1 + y2) * cross
  })
  if (Math.abs(area) < 1e-6) {
    cx = base.reduce((sum, p) => sum + p[0], 0) / base.length
    cy = base.reduce((sum, p) => sum + p[1], 0) / base.length
  } else {
    cx /= 3 * area
    cy /= 3 * area
  }
  const made: Point[][] = []
  for (let k = 0; k < count; k++) {
    const scale = Math.max(0.12, 1 - k * step)
    made.push(base.map(([x, y]): Point => [cx + (x - cx) * scale, cy + (y - cy) * scale]))
  }
  return { layers: made }
}

/** The same hill somewhere else. A generated hill keeps its recipe. */
export function moveHill(hill: Hill, dx: number, dy: number): Hill {
  return {
    layers: hill.layers.map((layer) => layer.map(([x, y]): Point => [x + dx, y + dy])),
    ...(hill.made ? { made: { ...hill.made, x: hill.made.x + dx, y: hill.made.y + dy } } : {}),
  }
}

const hillBounds = new WeakMap<Hill, ReturnType<typeof boundsOf>>()

/** The bounding box of a hill's bottom layer, worked out once. */
function boundsOf0(hill: Hill): ReturnType<typeof boundsOf> {
  let b = hillBounds.get(hill)
  if (!b) {
    b = boundsOf(hill.layers[0] ?? [])
    hillBounds.set(hill, b)
  }
  return b
}

/** How many of a hill's layers lie under a point: the height of the hill there, in layers. */
export function layersAt(hill: Hill, x: number, y: number): number {
  // Most points are nowhere near the hill: its bottom layer's bounding box settles those.
  const b = boundsOf0(hill)
  if (x < b.minX || x > b.maxX || y < b.minY || y > b.maxY) return 0
  let count = 0
  for (const layer of hill.layers) {
    if (!pointInOutline(x, y, layer)) break
    count++
  }
  return count
}

/** The height of the ground above the foam base at a point. */
export function groundHeight(terrain: Terrain, x: number, y: number): number {
  let layers = 0
  for (const hill of Object.values(terrain.hills)) layers = Math.max(layers, layersAt(hill, x, y))
  return layers * terrain.sheet
}

export interface FoamNeed {
  /** Whole 4 x 8 ft sheets of the hill thickness. */
  sheets: number
  /** How many layer pieces are cut from them. */
  pieces: number
  /** The area of foam in the pieces, in square millimeters. */
  area: number
}

/**
 * Counts the foam sheets the hills need, laying each layer's bounding rectangle in rows
 * across standard sheets, largest first. Simple, and never an undercount.
 */
export function foamSheets(terrain: Terrain): FoamNeed {
  const boxes: { w: number; h: number }[] = []
  let area = 0
  for (const hill of Object.values(terrain.hills)) {
    for (const layer of hill.layers) {
      const b = boundsOf(layer)
      // The longer side runs along the sheet.
      boxes.push({ w: Math.max(b.width, b.depth), h: Math.min(b.width, b.depth) })
      area += areaOf(layer)
    }
  }
  boxes.sort((a, b) => b.h - a.h)
  const kerf = 6
  let sheets = 0
  let rowX = SHEET.length
  let rowY = SHEET.width
  let rowHeight = 0
  for (const box of boxes) {
    // A piece bigger than a sheet is cut from several, butted together.
    const w = Math.min(box.w, SHEET.length)
    const h = Math.min(box.h, SHEET.width)
    const extra = Math.ceil((box.w * box.h) / (SHEET.length * SHEET.width) - 1e-9) - 1
    if (rowX + w > SHEET.length) {
      rowY += rowHeight + kerf
      rowX = 0
      rowHeight = 0
    }
    if (rowY + h > SHEET.width) {
      sheets++
      rowX = 0
      rowY = 0
      rowHeight = 0
    }
    rowX += w + kerf
    rowHeight = Math.max(rowHeight, h)
    sheets += Math.max(0, extra)
  }
  return { sheets, pieces: boxes.length, area }
}

/** A stretch of track under a hill or over water. */
export interface Crossing3D {
  kind: 'tunnel' | 'cut' | 'bridge'
  /** The hill or the water it passes through. */
  feature: string
  item: string
  /** Where it goes in and comes out, with the heading of the track there, in degrees. */
  from: { x: number; y: number; rot: number }
  to: { x: number; y: number; rot: number }
  length: number
  /** For a tunnel or a cut: the most foam the hill puts over the track anywhere along it. */
  cover: number
}

/** How far apart the track is sampled when looking for hills and water, in millimeters. */
const STEP = 6
/** The most samples taken along all the track, so an enormous plan cannot stall this. */
const MAX_SAMPLES = 60_000

interface TrackSample {
  item: string
  x: number
  y: number
  rot: number
  z: number
  s: number
}

/** Points along every path of the track, a few millimeters apart. */
function sampleTrack(graph: TrackGraph): TrackSample[][] {
  const runs: TrackSample[][] = []
  let budget = MAX_SAMPLES
  for (const item of graph.items.values()) {
    if (!item.def) continue
    for (const path of item.def.paths) {
      const start = compose(item.placement, inward(item.def.connections[path.from]!))
      const points = flatten(start, path.parts, 0.5)
      const total = points.at(-1)?.s ?? 0
      if (total <= 0) continue
      const count = Math.max(2, Math.ceil(total / STEP) + 1)
      if (count > budget) return runs
      budget -= count
      const z0 = item.placement.z[path.from] ?? 0
      const z1 = item.placement.z[path.to] ?? 0
      const run: TrackSample[] = []
      let at = 0
      for (let k = 0; k < count; k++) {
        const s = (total * k) / (count - 1)
        while (at + 2 < points.length && points[at + 1]!.s < s) at++
        const a = points[at]!
        const b = points[at + 1]!
        const f = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0
        run.push({
          item: item.id,
          x: a.x + (b.x - a.x) * f,
          y: a.y + (b.y - a.y) * f,
          rot: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
          z: z0 + ((z1 - z0) * s) / total,
          s,
        })
      }
      runs.push(run)
    }
  }
  return runs
}

/**
 * Finds where the track runs under a hill or over water. A tunnel is foam above the track
 * with room for a train and a layer of roof; with less foam than that it is an open cut.
 * Tunnels and bridges are derived from the plan, never stored.
 */
export function trackCrossings(
  graph: TrackGraph,
  terrain: Terrain,
  clearance: number,
): Crossing3D[] {
  return crossingsReport(graph, terrain, clearance).crossings
}

/** The most point-in-outline tests made, counted in outline points, before the search stops. */
export const MAX_SCENERY_WORK = 20_000_000
/** The most stretches of tunnel, cut and bridge reported. A real layout has a handful. */
export const MAX_CROSSINGS = 2000

/**
 * The crossings, and whether all the track was searched. `complete` is false when the plan
 * and its scenery are together too large to finish; what was found so far is still given.
 */
export function crossingsReport(
  graph: TrackGraph,
  terrain: Terrain,
  clearance: number,
): { crossings: Crossing3D[]; complete: boolean } {
  const found: Crossing3D[] = []
  let work = 0
  let complete = true
  const features: { id: string; kind: 'hill' | 'water'; inside: (s: TrackSample) => number }[] = [
    ...Object.entries(terrain.hills).map(([id, hill]) => ({
      id,
      kind: 'hill' as const,
      // Foam above the track base at this point, or 0 when the track is clear of the hill.
      inside: (s: TrackSample) => {
        const b = boundsOf0(hill)
        if (s.x < b.minX || s.x > b.maxX || s.y < b.minY || s.y > b.maxY) return 0
        // Charge every outline point actually looked at, including the test that fails.
        let layers = 0
        for (const layer of hill.layers) {
          work += layer.length
          if (!pointInOutline(s.x, s.y, layer)) break
          layers++
        }
        return Math.max(0, layers * terrain.sheet - s.z)
      },
    })),
    ...Object.entries(terrain.water).map(([id, water]) => {
      const b = boundsOf(water.outline)
      return {
        id,
        kind: 'water' as const,
        inside: (s: TrackSample) => {
          if (s.x < b.minX || s.x > b.maxX || s.y < b.minY || s.y > b.maxY) return 0
          work += water.outline.length
          return pointInOutline(s.x, s.y, water.outline) ? 1 : 0
        },
      }
    }),
  ]
  if (features.length === 0) return { crossings: found, complete }
  search: for (const run of sampleTrack(graph)) {
    for (const feature of features) {
      if (work > MAX_SCENERY_WORK || found.length >= MAX_CROSSINGS) {
        complete = false
        break search
      }
      let start: TrackSample | null = null
      let cover = Infinity
      const close = (end: TrackSample): void => {
        if (!start) return
        found.push({
          kind: feature.kind === 'water' ? 'bridge' : 'cut',
          feature: feature.id,
          item: start.item,
          from: { x: start.x, y: start.y, rot: start.rot },
          to: { x: end.x, y: end.y, rot: end.rot },
          length: end.s - start.s,
          cover: feature.kind === 'water' ? 0 : cover,
        })
        start = null
        cover = Infinity
      }
      run.forEach((sample, i) => {
        // Past the budget, the rest of the track counts as clear of everything.
        const depth = work > MAX_SCENERY_WORK ? 0 : feature.inside(sample)
        if (depth > 0) {
          start ??= sample
          cover = Math.max(cover === Infinity ? 0 : cover, depth)
          if (i === run.length - 1) close(sample)
        } else {
          close(run[i - 1] ?? sample)
        }
      })
    }
  }
  // A hill is a tunnel if, somewhere along the track, it has room for a train and a layer of
  // roof over it. The track goes in where the foam starts, so every stretch under that hill
  // is part of the tunnel. A hill that never gets that deep is an open cut.
  const deepest = new Map<string, number>()
  for (const c of found) {
    if (c.kind !== 'bridge') deepest.set(c.feature, Math.max(deepest.get(c.feature) ?? 0, c.cover))
  }
  for (const c of found) {
    if (c.kind === 'bridge') continue
    c.cover = deepest.get(c.feature) ?? 0
    if (c.cover >= clearance + terrain.sheet - 1e-6) c.kind = 'tunnel'
  }
  return { crossings: found, complete }
}

/** A structure's size on the ground and its height, from the structure catalog. */
export interface Footprint {
  width: number
  depth: number
  height: number
}

/** Half a car's width plus a little: nothing may stand closer to the track's centerline. */
export const TRACK_CLEARANCE = 12

/**
 * Checks on the scenery: a structure standing too close to the track, and a hill that covers
 * the track without leaving room for a tunnel.
 */
export function sceneryChecks(
  graph: TrackGraph,
  terrain: Terrain,
  scenery: Scenery,
  footprintOf: (part: string) => Footprint | undefined,
  clearance: number,
): Check[] {
  const checks: Check[] = []
  const report = crossingsReport(graph, terrain, clearance)
  if (!report.complete) checks.push({ kind: 'unchecked', items: [], value: 0 })
  for (const crossing of report.crossings) {
    if (crossing.kind === 'cut') {
      checks.push({ kind: 'tunnel-low', items: [crossing.item], value: crossing.cover })
    }
  }
  const structures = Object.values(scenery.structures)
    .map((s) => ({ s, f: footprintOf(s.part) }))
    .filter((e): e is { s: Scenery['structures'][string]; f: Footprint } => Boolean(e.f))
  if (structures.length === 0) return checks
  const fouled = new Set<string>()
  for (const run of sampleTrack(graph)) {
    for (const point of run) {
      for (const { s, f } of structures) {
        // The track point in the structure's own frame, then its distance to the rectangle.
        const dx = point.x - s.x
        const dy = point.y - s.y
        // Nothing further away than the building's corner plus the clearance can foul it.
        if (Math.abs(dx) + Math.abs(dy) > f.width + f.depth + TRACK_CLEARANCE) continue
        const turn = (-s.rot * Math.PI) / 180
        const lx = Math.abs(dx * Math.cos(turn) - dy * Math.sin(turn)) - f.width / 2
        const ly = Math.abs(dx * Math.sin(turn) + dy * Math.cos(turn)) - f.depth / 2
        const distance = Math.hypot(Math.max(lx, 0), Math.max(ly, 0))
        if (distance < TRACK_CLEARANCE) fouled.add(point.item)
      }
    }
  }
  for (const item of fouled) checks.push({ kind: 'structure-foul', items: [item], value: 0 })
  return checks
}

/**
 * Places for a clump of trees round a point: repeatable for a seed, and never where `blocked`
 * says, so they stay off the track and out of the water.
 */
export function scatterTrees(
  seed: number,
  center: { x: number; y: number },
  radius: number,
  count: number,
  blocked: (x: number, y: number) => boolean,
): { x: number; y: number; size: number }[] {
  const next = random(seed)
  const trees: { x: number; y: number; size: number }[] = []
  const wanted = Math.max(0, Math.min(200, Math.round(count)))
  for (let tries = 0; trees.length < wanted && tries < wanted * 20; tries++) {
    const angle = next() * Math.PI * 2
    const reach = Math.sqrt(next()) * radius
    const x = center.x + Math.cos(angle) * reach
    const y = center.y + Math.sin(angle) * reach
    const size = 0.7 + next() * 0.7
    if (!blocked(x, y)) trees.push({ x, y, size })
  }
  return trees
}

/** Whether a point is too close to the track for a tree or a building. */
export function nearTrack(
  graph: TrackGraph,
  margin = TRACK_CLEARANCE,
): (x: number, y: number) => boolean {
  // Track points bucketed on a grid, so each question looks only at the points nearby.
  const cell = Math.max(margin, STEP) * 2
  const grid = new Map<string, TrackSample[]>()
  for (const p of sampleTrack(graph).flat()) {
    const key = `${Math.floor(p.x / cell)},${Math.floor(p.y / cell)}`
    const bucket = grid.get(key)
    if (bucket) bucket.push(p)
    else grid.set(key, [p])
  }
  return (x, y) => {
    const cx = Math.floor(x / cell)
    const cy = Math.floor(y / cell)
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const p of grid.get(`${cx + dx},${cy + dy}`) ?? []) {
          if (Math.hypot(p.x - x, p.y - y) < margin) return true
        }
      }
    }
    return false
  }
}

export interface TemplateTile {
  /** Column and row, from 0. */
  col: number
  row: number
  /** The part of the layout this page shows, in millimeters. */
  x: number
  y: number
  width: number
  height: number
  /** "B2": a letter for the column and a number for the row. */
  name: string
}

/**
 * Splits a layer's outline into pages for a full-size cutting template. Pages overlap by a
 * margin so they can be lined up on their registration marks.
 */
export function templateTiles(
  outline: readonly Point[],
  page: { width: number; height: number },
  overlap = 10,
): TemplateTile[] {
  const b = boundsOf(outline)
  const stepX = page.width - overlap
  const stepY = page.height - overlap
  const cols = Math.min(40, Math.max(1, Math.ceil((b.width - overlap) / stepX)))
  const rows = Math.min(40, Math.max(1, Math.ceil((b.depth - overlap) / stepY)))
  const tiles: TemplateTile[] = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      tiles.push({
        col,
        row,
        x: b.minX + col * stepX,
        y: b.minY + row * stepY,
        width: page.width,
        height: page.height,
        name: `${String.fromCharCode(65 + (col % 26))}${row + 1}`,
      })
    }
  }
  return tiles
}

// ------------------------------------------------------------------ roads and raised track

function distanceToSegment(x: number, y: number, [x1, y1]: Point, [x2, y2]: Point): number {
  const vx = x2 - x1
  const vy = y2 - y1
  const len = vx * vx + vy * vy
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((x - x1) * vx + (y - y1) * vy) / len))
  return Math.hypot(x - x1 - t * vx, y - y1 - t * vy)
}

/** Whether a point is on a road, or within `margin` of its edge. */
export function onRoad(
  roads: Readonly<Record<string, Road>>,
  x: number,
  y: number,
  margin = 0,
): boolean {
  for (const road of Object.values(roads)) {
    for (let i = 0; i + 1 < road.points.length; i++) {
      if (distanceToSegment(x, y, road.points[i]!, road.points[i + 1]!) < road.width / 2 + margin)
        return true
    }
  }
  return false
}

/** The length of a road along its middle. */
export const roadLength = (road: Road): number =>
  road.points.reduce(
    (sum, p, i) =>
      i === 0 ? 0 : sum + Math.hypot(p[0] - road.points[i - 1]![0], p[1] - road.points[i - 1]![1]),
    0,
  )

/** Track lower than this is on the table and a road can cross it on the level. */
const AT_GRADE = 5

/** The most grade crossings reported. A real layout has a handful. */
export const MAX_GRADE_CROSSINGS = 500

/**
 * Where roads cross the track on the level: grade crossings. Like tunnels and bridges they
 * are worked out, never stored. Each place is given once, however many rails cross there.
 *
 * The search has the same work budget as the tunnel search, because the roads and the track
 * both come from a file anyone can hand you. `complete` is false when it ran out.
 */
export function gradeCrossingsReport(
  graph: TrackGraph,
  roads: Readonly<Record<string, Road>>,
): { crossings: { x: number; y: number; road: string }[]; complete: boolean } {
  const found: { x: number; y: number; road: string }[] = []
  const list = Object.entries(roads)
  if (list.length === 0) return { crossings: found, complete: true }
  // Each run of track with the box it lies in, so a road is only tested against track near it.
  const runs = sampleTrack(graph).map((run) => {
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const p of run) {
      minX = Math.min(minX, p.x)
      minY = Math.min(minY, p.y)
      maxX = Math.max(maxX, p.x)
      maxY = Math.max(maxY, p.y)
    }
    return { run, minX, minY, maxX, maxY }
  })
  let work = 0
  for (const [id, road] of list) {
    // Places already found on this road, bucketed on a 20 mm grid, so the same crossing is
    // not listed twice and each new one is compared only with those beside it.
    const seen = new Map<string, { x: number; y: number }[]>()
    for (let i = 0; i + 1 < road.points.length; i++) {
      const [ax, ay] = road.points[i]!
      const [bx, by] = road.points[i + 1]!
      for (const { run, minX, minY, maxX, maxY } of runs) {
        // Every run looked at is charged, whether or not the road comes near it.
        work++
        if (work > MAX_SCENERY_WORK) return { crossings: found, complete: false }
        if (
          Math.max(ax, bx) < minX ||
          Math.min(ax, bx) > maxX ||
          Math.max(ay, by) < minY ||
          Math.min(ay, by) > maxY
        ) {
          continue
        }
        work += run.length
        if (work > MAX_SCENERY_WORK) return { crossings: found, complete: false }
        for (let k = 0; k + 1 < run.length; k++) {
          const p = run[k]!
          const q = run[k + 1]!
          if (Math.abs(p.z) > AT_GRADE) continue
          const d = (bx - ax) * (q.y - p.y) - (by - ay) * (q.x - p.x)
          if (Math.abs(d) < 1e-9) continue
          const t = ((p.x - ax) * (q.y - p.y) - (p.y - ay) * (q.x - p.x)) / d
          const u = ((p.x - ax) * (by - ay) - (p.y - ay) * (bx - ax)) / d
          if (t < 0 || t > 1 || u < 0 || u >= 1) continue
          const x = ax + (bx - ax) * t
          const y = ay + (by - ay) * t
          const cx = Math.round(x / 20)
          const cy = Math.round(y / 20)
          let known = false
          for (let dx = -1; dx <= 1 && !known; dx++) {
            for (let dy = -1; dy <= 1 && !known; dy++) {
              const bucket = seen.get(`${cx + dx},${cy + dy}`) ?? []
              // Looking for a duplicate is work too, and is charged like the rest.
              work += 1 + bucket.length
              known = bucket.some((f) => Math.hypot(f.x - x, f.y - y) < 20)
            }
          }
          if (work > MAX_SCENERY_WORK) return { crossings: found, complete: false }
          if (known) continue
          const key = `${cx},${cy}`
          seen.set(key, [...(seen.get(key) ?? []), { x, y }])
          found.push({ x, y, road: id })
          if (found.length >= MAX_GRADE_CROSSINGS) return { crossings: found, complete: false }
        }
      }
    }
  }
  return { crossings: found, complete: true }
}

/** The grade crossings found. See `gradeCrossingsReport` for whether the search finished. */
export const gradeCrossings = (
  graph: TrackGraph,
  roads: Readonly<Record<string, Road>>,
): { x: number; y: number; road: string }[] => gradeCrossingsReport(graph, roads).crossings

/**
 * How much of the track is raised off the table, and how high it gets: the length of foam
 * incline or the run of piers a layout needs.
 */
export function raisedTrack(graph: TrackGraph): { length: number; top: number } {
  let length = 0
  let top = 0
  for (const run of sampleTrack(graph)) {
    for (let k = 0; k + 1 < run.length; k++) {
      const p = run[k]!
      const q = run[k + 1]!
      top = Math.max(top, p.z, q.z)
      if ((p.z + q.z) / 2 > 2) length += Math.hypot(q.x - p.x, q.y - p.y)
    }
  }
  return { length, top }
}
