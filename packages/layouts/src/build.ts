import { layPlan } from '@railjoiner/catalogs'
import {
  DEFAULT_PACK,
  EMPTY_WIRING,
  STYLES,
  boundsOf,
  buildGraph,
  compose,
  flatten,
  inward,
  newLayout,
  trackPathData,
  type LayoutDocument,
  type PartIndex,
  type Placement,
  type Point,
  type TrackGraph,
} from '@railjoiner/engine'
import type { PremadeDef, Shape } from './defs'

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
function trackBounds(graph: TrackGraph) {
  const points: Point[] = []
  for (const item of graph.items.values()) {
    if (!item.def) continue
    for (const path of item.def.paths) {
      const start = compose(item.placement, inward(item.def.connections[path.from]!))
      for (const p of flatten(start, path.parts, 1)) points.push([p.x, p.y])
    }
    for (const stub of item.def.stubs ?? []) {
      const start = compose(item.placement, inward(item.def.connections[stub.from]!))
      for (const p of flatten(start, stub.parts, 1)) points.push([p.x, p.y])
    }
  }
  return boundsOf(points)
}

const round = (n: number): number => Math.round(n * 1000) / 1000
const upToInch = (mm: number): number => Math.ceil(mm / IN - 1e-9) * IN

/** Lays a premade layout's track and puts a tabletop under it. */
export function buildPremade(
  def: PremadeDef,
  index: PartIndex,
): { doc: LayoutDocument; entry: PremadeEntry } {
  const laid = layPlan(index, def.steps)
  const track = trackBounds(laid.graph)

  // The table is the track plus a margin, rounded up to a whole inch and centered.
  const width = Math.max(upToInch(track.width + 2 * MARGIN), def.table?.minWidth ?? 0)
  const depth = Math.max(upToInch(track.depth + 2 * MARGIN), def.table?.minDepth ?? 0)
  const dx = (width - track.width) / 2 - track.minX
  const dy = (depth - track.depth) / 2 - track.minY
  const pieces: Record<string, Placement> = {}
  for (const [id, p] of Object.entries(laid.pieces)) {
    // Positions keep full precision: rounding them would open the joints.
    pieces[id] = { ...p, x: p.x + dx, y: p.y + dy }
  }
  const graph = buildGraph({ pieces, flex: {} }, index)
  const outline: Point[] = def.outline
    ? def.outline(graph, (width - track.width) / 2).map(([x, y]): Point => [round(x), round(y)])
    : [
        [0, 0],
        [width, 0],
        [width, depth],
        [0, depth],
      ]

  const doc = newLayout(`premade-${def.id}`, def.name)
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
  doc.catalogs = { [def.catalog]: index.catalogs.get(def.catalog)!.catalogVersion }
  // One feeder at the first piece and a short train, so the layout can be run as it comes.
  doc.wiring = {
    ...EMPTY_WIRING,
    packs: { [DEFAULT_PACK.id]: { part: DEFAULT_PACK.part } },
    feeders: { fd1: { at: 'p1', source: DEFAULT_PACK.id, via: null, flip: false } },
  }
  doc.roster = { r1: { loco: 'generic:four-axle-diesel', cars: 4 } }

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
      pieces: Object.keys(pieces).length,
      thumb: trackPathData(graph),
    },
  }
}
