import { flatten, type PathPoint } from '../geometry'
import { inward } from '../pieces'
import type { TrackGraph } from './index'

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
/** The most grid cells one chord of track may cover. */
const MAX_CELLS = 64

/**
 * Finds where track crosses other track. Crossings inside one piece (a crossing piece, a
 * turnout's legs) are that piece's business and are left out, as are joined pieces meeting
 * at their joint.
 */
export function findCrossings(graph: TrackGraph): Crossing[] {
  const edges: Edge[] = []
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
        edges.push({ item: item.id, x1: p.x, y1: p.y, x2: q.x, y2: q.y, z1: p.z, z2: q.z })
      }
    }
  }

  const joints = graph.joints.map((j) => {
    const e = graph.endpoints.get(j.a)!
    return {
      x: e.x,
      y: e.y,
      a: j.a.slice(0, j.a.lastIndexOf('.')),
      b: j.b.slice(0, j.b.lastIndexOf('.')),
    }
  })
  const atSharedJoint = (x: number, y: number, a: string, b: string): boolean =>
    joints.some(
      (j) =>
        ((j.a === a && j.b === b) || (j.a === b && j.b === a)) &&
        Math.hypot(j.x - x, j.y - y) < NEAR_JOINT,
    )

  // Bucket edges on a grid so only near neighbours are tested.
  const cell = 40
  const grid = new Map<string, number[]>()
  edges.forEach((e, i) => {
    if (![e.x1, e.y1, e.x2, e.y2].every(Number.isFinite)) return
    const x0 = Math.floor(Math.min(e.x1, e.x2) / cell)
    const x1 = Math.floor(Math.max(e.x1, e.x2) / cell)
    const y0 = Math.floor(Math.min(e.y1, e.y2) / cell)
    const y1 = Math.floor(Math.max(e.y1, e.y2) / cell)
    // A chord is a few millimeters long. One spanning many cells is bad data: leave it out.
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > MAX_CELLS) return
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
  const tested = new Set<number>()
  for (const bucket of grid.values()) {
    for (let m = 0; m < bucket.length; m++) {
      for (let n = m + 1; n < bucket.length; n++) {
        const i = bucket[m]!
        const j = bucket[n]!
        const p = edges[i]!
        const q = edges[j]!
        if (p.item === q.item) continue
        const pairKey = i * edges.length + j
        if (tested.has(pairKey)) continue
        tested.add(pairKey)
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
  return [...found.values()]
}
