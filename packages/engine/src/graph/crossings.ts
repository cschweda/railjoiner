import { flatten, type PathPoint } from '../geometry'
import { inward } from '../pieces'
import { itemIdOf, type TrackGraph } from './index'

/** Two tracks that cross in plan without being one crossing piece. */
export interface Crossing {
  a: string
  b: string
  x: number
  y: number
  /** The height of each track where they cross. */
  za: number
  zb: number
  /** The height between them. */
  clearance: number
}

interface Edge {
  item: string
  x1: number
  y1: number
  x2: number
  y2: number
  z1: number
  z2: number
}

/** How close to a shared joint a touch is treated as the joint itself, in millimeters. */
const NEAR_JOINT = 3
/** The grid the chords are bucketed on, and so the longest chord allowed, in millimeters. */
const CELL = 40
/**
 * The most chords the search will take on. A real layout has a few thousand; past this the
 * search stops and says it could not finish, instead of stalling the page.
 */
export const MAX_EDGES = 200_000
/** The most pairs of chords compared, and the most crossings kept, before the search gives up. */
export const MAX_PAIRS = 2_000_000
const MAX_FOUND = 5_000

/**
 * Finds where track crosses other track. Crossings inside one piece (a crossing piece, a
 * turnout's legs) are that piece's business and are left out, as are joined pieces meeting
 * at their joint.
 */
export function findCrossings(graph: TrackGraph): Crossing[] {
  return crossingReport(graph).crossings
}

/**
 * The crossings, and whether the whole plan was searched. `complete` is false when the plan
 * has more track than the search will take on; the crossings found so far are still given.
 */
export function crossingReport(graph: TrackGraph): { crossings: Crossing[]; complete: boolean } {
  const edges: Edge[] = []
  let complete = true
  for (const item of graph.items.values()) {
    if (!item.def) continue
    for (const path of item.def.paths) {
      const start = inward(item.def.connections[path.from]!)
      const local: PathPoint[] = flatten(start, path.parts)
      const total = local.at(-1)!.s
      const z0 = item.placement.z[path.from] ?? 0
      const z1 = item.placement.z[path.to] ?? 0
      const world = local.map((p) => {
        // Local to layout: rotate by the piece's rotation, then move to its origin.
        const rot = (item.placement.rot * Math.PI) / 180
        return {
          x: item.placement.x + p.x * Math.cos(rot) - p.y * Math.sin(rot),
          y: item.placement.y + p.x * Math.sin(rot) + p.y * Math.cos(rot),
          z: total > 0 ? z0 + ((z1 - z0) * p.s) / total : z0,
        }
      })
      for (let i = 1; i < world.length; i++) {
        const p = world[i - 1]!
        const q = world[i]!
        if (![p.x, p.y, q.x, q.y].every(Number.isFinite)) continue
        // A long straight is one chord: cut it so that no chord spans more than a grid cell.
        const pieces = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / CELL))
        if (edges.length + pieces > MAX_EDGES) {
          complete = false
          break
        }
        for (let n = 0; n < pieces; n++) {
          const t0 = n / pieces
          const t1 = (n + 1) / pieces
          edges.push({
            item: item.id,
            x1: p.x + (q.x - p.x) * t0,
            y1: p.y + (q.y - p.y) * t0,
            x2: p.x + (q.x - p.x) * t1,
            y2: p.y + (q.y - p.y) * t1,
            z1: p.z + (q.z - p.z) * t0,
            z2: p.z + (q.z - p.z) * t1,
          })
        }
      }
      if (!complete) break
    }
    if (!complete) break
  }

  // Joint positions by the pair of pieces they join, so the test below looks at that
  // pair's own joints (one or two) and never scans every joint in the plan.
  const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`)
  const jointsByPair = new Map<string, { x: number; y: number }[]>()
  for (const j of graph.joints) {
    const e = graph.endpoints.get(j.a)!
    const key = pairKey(itemIdOf(j.a), itemIdOf(j.b))
    const list = jointsByPair.get(key)
    if (list) list.push({ x: e.x, y: e.y })
    else jointsByPair.set(key, [{ x: e.x, y: e.y }])
  }
  const atSharedJoint = (x: number, y: number, a: string, b: string): boolean =>
    (jointsByPair.get(pairKey(a, b)) ?? []).some((j) => Math.hypot(j.x - x, j.y - y) < NEAR_JOINT)

  // Bucket edges on a grid so only near neighbours are tested. No chord is longer than a
  // cell, so each lands in at most four.
  const cell = CELL
  const grid = new Map<string, number[]>()
  edges.forEach((e, i) => {
    const x0 = Math.floor(Math.min(e.x1, e.x2) / cell)
    const x1 = Math.floor(Math.max(e.x1, e.x2) / cell)
    const y0 = Math.floor(Math.min(e.y1, e.y2) / cell)
    const y1 = Math.floor(Math.max(e.y1, e.y2) / cell)
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const key = `${cx},${cy}`
        const bucket = grid.get(key)
        if (bucket) bucket.push(i)
        else grid.set(key, [i])
      }
    }
  })

  const found = new Map<string, Crossing>()
  // Every comparison counts toward the budget, so thousands of pieces piled on one spot
  // cannot turn this into hours of work. A pair sharing two cells is compared twice;
  // the result is keyed by place, so it is still recorded once.
  let pairs = 0
  search: for (const bucket of grid.values()) {
    for (let m = 0; m < bucket.length; m++) {
      for (let n = m + 1; n < bucket.length; n++) {
        if (++pairs > MAX_PAIRS || found.size >= MAX_FOUND) {
          complete = false
          break search
        }
        const p = edges[bucket[m]!]!
        const q = edges[bucket[n]!]!
        if (p.item === q.item) continue
        const rx = p.x2 - p.x1
        const ry = p.y2 - p.y1
        const sx = q.x2 - q.x1
        const sy = q.y2 - q.y1
        const det = rx * sy - ry * sx
        if (Math.abs(det) < 1e-12) continue
        const t = ((q.x1 - p.x1) * sy - (q.y1 - p.y1) * sx) / det
        const u = ((q.x1 - p.x1) * ry - (q.y1 - p.y1) * rx) / det
        if (t < 0 || t > 1 || u < 0 || u > 1) continue
        const x = p.x1 + t * rx
        const y = p.y1 + t * ry
        if (atSharedJoint(x, y, p.item, q.item)) continue
        const za = p.z1 + t * (p.z2 - p.z1)
        const zb = q.z1 + u * (q.z2 - q.z1)
        // One entry per place: neighbouring chords can each report the same crossing.
        const [a, b] = p.item < q.item ? [p.item, q.item] : [q.item, p.item]
        const key = `${a}|${b}|${Math.round(x / 5)}|${Math.round(y / 5)}`
        if (!found.has(key)) {
          found.set(key, {
            a,
            b,
            x,
            y,
            za: a === p.item ? za : zb,
            zb: a === p.item ? zb : za,
            clearance: Math.abs(za - zb),
          })
        }
      }
    }
  }
  return { crossings: [...found.values()], complete }
}
