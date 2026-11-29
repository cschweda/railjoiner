import { layPlan } from '@railjoiner/catalogs'
import {
  DEFAULT_PACK,
  EMPTY_WIRING,
  STYLES,
  boundsOf,
  buildGraph,
  catalogIdOf,
  fitFlex,
  newLayout,
  normalizeDeg,
  rampHeights,
  rulesOf,
  trackPathData,
  withHeights,
  type FlexRun,
  type LayoutDocument,
  type PartIndex,
  type Placement,
  type Point,
  type TrackGraph,
} from '@railjoiner/engine'
import type { PremadeDef, Shape } from './defs'
import { trackPoints } from './outline'
import { suggestScene } from './scene'

/** What the library screen needs to show a tile, without loading the layout itself. */
export interface PremadeEntry {
  id: string
  name: string
  shape: Shape
  catalog: string
  difficulty: string
  trains: number
  description: string
  /** Tabletop size in millimeters. */
  width: number
  depth: number
  outline: Point[]
  pieces: number
  /** SVG path data for the track, in the layout's own coordinates. */
  thumb: string
}

const IN = 25.4
/** Clear table between the track and the edge. */
const MARGIN = 2.5 * IN

/** The furthest the track itself reaches, curves included. */
const trackBounds = (graph: TrackGraph) => boundsOf(trackPoints(graph, 1))

const round = (n: number): number => Math.round(n * 1000) / 1000
const upToInch = (mm: number): number => Math.ceil(mm / IN - 1e-9) * IN

/** Lays a premade layout's track and puts a tabletop under it. */
export function buildPremade(
  def: PremadeDef,
  index: PartIndex,
): { doc: LayoutDocument; entry: PremadeEntry } {
  const laid = layPlan(index, def.steps)
  const base = newLayout(`premade-${def.id}`, def.name)
  const rules = { ...rulesOf(base), ...def.rules }

  // Flex runs join two open ends of the sectional track.
  const flexPart = [...(index.catalogs.get(def.catalog)?.parts ?? [])].find(
    (p) => p.kind === 'flex',
  )
  const laidFlex: Record<string, FlexRun> = {}
  def.flex?.forEach((run, i) => {
    const from = laid.graph.endpoints.get(run.from)
    const to = laid.graph.endpoints.get(run.to)
    if (!from || !to || !flexPart) throw new Error(`${def.id}: flex run ${i + 1} cannot be laid`)
    const fit = fitFlex(
      { x: from.x, y: from.y, rot: from.heading },
      { x: to.x, y: to.y, rot: normalizeDeg(to.heading + 180) },
      rules.minRadius,
    )
    if (!fit.ok) throw new Error(`${def.id}: flex run ${i + 1} does not fit (${fit.reason})`)
    laidFlex[`f${i + 1}`] = {
      part: flexPart.id,
      x: from.x,
      y: from.y,
      rot: from.heading,
      segments: fit.segments,
      z: [0, 0],
    }
  })
  const track = trackBounds(buildGraph({ pieces: laid.pieces, flex: laidFlex }, index))

  // The table is the track plus a margin, rounded up to a whole inch and centered.
  const width = Math.max(
    upToInch(track.width + 2 * (def.margin ?? MARGIN)),
    def.table?.minWidth ?? 0,
  )
  const depth = Math.max(
    upToInch(track.depth + 2 * (def.margin ?? MARGIN)),
    def.table?.minDepth ?? 0,
  )
  const dx = (width - track.width) / 2 - track.minX
  const dy = (depth - track.depth) / 2 - track.minY
  // Positions keep full precision: rounding them would open the joints.
  let pieces: Record<string, Placement> = {}
  for (const [id, p] of Object.entries(laid.pieces)) {
    const z = def.level === undefined ? p.z : p.z.map(() => def.level!)
    pieces[id] = { ...p, x: p.x + dx, y: p.y + dy, z }
  }
  let flex: Record<string, FlexRun> = {}
  for (const [id, run] of Object.entries(laidFlex)) {
    flex[id] = { ...run, x: run.x + dx, y: run.y + dy }
  }
  let graph = buildGraph({ pieces, flex }, index)
  for (const ramp of def.ramps ?? []) {
    const made = rampHeights(graph, ramp.from, ramp.to, ramp.z[0], ramp.z[1])
    if (!made) throw new Error(`${def.id}: no way from ${ramp.from} to ${ramp.to}`)
    const nextPieces = { ...pieces }
    const nextFlex = { ...flex }
    for (const [id, z] of withHeights(graph, made.heights)) {
      if (nextPieces[id]) nextPieces[id] = { ...nextPieces[id], z }
      else if (nextFlex[id]) nextFlex[id] = { ...nextFlex[id], z: [z[0]!, z[1]!] }
    }
    pieces = nextPieces
    flex = nextFlex
    graph = buildGraph({ pieces, flex }, index)
  }
  const outline: Point[] = def.outline
    ? def
        .outline(graph, (width - track.width) / 2, {
          minX: 0,
          minY: 0,
          maxX: width,
          maxY: depth,
          width,
          depth,
        })
        .map(([x, y]): Point => [round(x), round(y)])
    : [
        [0, 0],
        [width, 0],
        [width, depth],
        [0, depth],
      ]

  const doc = base
  if (def.rules) doc.rules = rules
  doc.benchwork = { ...doc.benchwork, outline }
  if (def.table) {
    const style = STYLES[def.table.type]
    doc.benchwork = {
      ...doc.benchwork,
      type: style.id,
      lumber: style.lumber,
      railHeight: style.railHeight,
      crossMemberSpacing: style.crossMemberSpacing,
      // A shelf is against a wall: only its front edge, the third, can be stood at.
      ...(style.id === 'shelf' ? { reachable: [2] } : {}),
    }
  }
  doc.track.pieces = pieces
  doc.track.flex = flex
  for (const end of def.gaps ?? []) doc.track.gaps[end] = { rails: 'both' }
  if (def.support) doc.track.support = def.support
  for (const part of [...Object.values(pieces), ...Object.values(flex)]) {
    const id = catalogIdOf(part.part)
    doc.catalogs[id] = index.catalogs.get(id)!.catalogVersion
  }
  // One feeder at the first piece and a short train, so the layout can be run as it comes.
  doc.wiring = {
    ...EMPTY_WIRING,
    packs: { [DEFAULT_PACK.id]: { part: DEFAULT_PACK.part } },
    feeders: { fd1: { at: 'p1', source: DEFAULT_PACK.id, via: null, flip: false } },
  }
  def.feeders?.forEach((f, i) => {
    doc.wiring!.feeders[`fd${i + 2}`] = {
      at: f.at,
      source: f.source ?? DEFAULT_PACK.id,
      via: f.via ?? null,
      flip: f.flip ?? false,
    }
  })
  if (def.switches) doc.wiring.switches = { ...def.switches }
  if (def.feeders?.some((f) => f.source === 'packB')) {
    doc.wiring.packs.packB = { part: DEFAULT_PACK.part }
  }
  doc.roster = { r1: { loco: 'generic:four-axle-diesel', cars: 4 } }
  for (let n = 2; n <= (def.roster ?? 1); n++) {
    doc.roster[`r${n}`] = { loco: 'generic:four-axle-diesel', cars: 3 }
  }

  // A starting scene in the open ground, which whoever opens the layout can leave behind.
  const scene = suggestScene(def.id, graph, outline)
  doc.terrain = scene.terrain
  doc.scenery = scene.scenery

  const size = boundsOf(outline)
  return {
    doc,
    entry: {
      id: def.id,
      name: def.name,
      shape: def.shape,
      catalog: def.catalog,
      difficulty: def.difficulty,
      trains: def.trains,
      description: def.description,
      width: round(size.width),
      depth: round(size.depth),
      outline,
      pieces: Object.keys(pieces).length + Object.keys(flex).length,
      thumb: trackPathData(graph),
    },
  }
}
