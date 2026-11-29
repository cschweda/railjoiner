import { compose, flatten, inward, type TrackGraph } from '@railjoiner/engine'

/**
 * Track as raw triangles, with no dependency on a renderer. Layout coordinates map to the
 * 3D scene as X = x, Z = y and Y = height, in millimeters, so the plan lies on the ground
 * with "up the screen" pointing away from the viewer.
 */

/** N scale dimensions, in millimeters. */
export const TRACK = {
  /** Between the rail centers. */
  gauge: 9,
  railWidth: 0.9,
  railHeight: 1.4,
  roadbedTop: 16,
  roadbedBottom: 22,
  roadbedHeight: 2.2,
  tieLength: 14.5,
  tieWidth: 1.6,
  tieSpacing: 4.2,
} as const

export interface Mesh {
  positions: number[]
  indices: number[]
}

export interface TiePlacement {
  x: number
  y: number
  z: number
  /** Heading of the track here, in degrees, in layout terms. */
  rot: number
}

export interface TrackMeshes {
  roadbed: Mesh
  rails: Mesh
  ties: TiePlacement[]
  /** What holds raised track up: a foam incline under it, or a pier at each joint. */
  support: Mesh
  /** False when the plan has more track than is drawn: the budget below ran out. */
  complete: boolean
}

interface Sample {
  x: number
  y: number
  /** Height of the track base. */
  h: number
  /** Unit normal pointing to the right of travel, in the layout plane. */
  nx: number
  ny: number
  rot: number
  s: number
}

/** The most ties drawn. A large layout has a few thousand. */
export const MAX_TIES = 30_000
/**
 * The most points sampled along all the track together. A large real layout uses a few
 * thousand; a file made to be enormous stops here instead of exhausting memory, and the
 * scene says the drawing is incomplete.
 */
export const MAX_POINTS = 150_000

function sample(graph: TrackGraph): { runs: Sample[][]; complete: boolean } {
  const runs: Sample[][] = []
  let budget = MAX_POINTS
  for (const item of graph.items.values()) {
    if (!item.def) continue
    const chains = [
      ...item.def.paths.map((p) => ({
        ...p,
        z0: item.placement.z[p.from] ?? 0,
        z1: item.placement.z[p.to] ?? 0,
      })),
      ...(item.def.stubs ?? []).map((s) => ({
        ...s,
        z0: item.placement.z[s.from] ?? 0,
        z1: item.placement.z[s.from] ?? 0,
      })),
    ]
    for (const chain of chains) {
      const start = compose(item.placement, inward(item.def.connections[chain.from]!))
      const points = flatten(start, chain.parts, 0.15)
      const total = points.at(-1)?.s ?? 0
      if (points.length < 2 || total <= 0) continue
      if (points.length > budget) return { runs, complete: false }
      budget -= points.length
      const run: Sample[] = points.map((p, i) => {
        // The direction at a point is taken across its neighbours, so corners stay smooth.
        const a = points[Math.max(0, i - 1)]!
        const b = points[Math.min(points.length - 1, i + 1)]!
        const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
        const dx = (b.x - a.x) / length
        const dy = (b.y - a.y) / length
        return {
          x: p.x,
          y: p.y,
          h: chain.z0 + ((chain.z1 - chain.z0) * p.s) / total,
          nx: -dy,
          ny: dx,
          rot: (Math.atan2(dy, dx) * 180) / Math.PI,
          s: p.s,
        }
      })
      runs.push(run)
    }
  }
  return { runs, complete: true }
}

/**
 * Adds a strip to a mesh: a band that follows the run, between two lines each a sideways
 * offset and a height above the track base.
 */
function strip(
  mesh: Mesh,
  run: readonly Sample[],
  left: { offset: number; up: number },
  right: { offset: number; up: number },
): void {
  const base = mesh.positions.length / 3
  for (const p of run) {
    mesh.positions.push(p.x + p.nx * left.offset, p.h + left.up, p.y + p.ny * left.offset)
    mesh.positions.push(p.x + p.nx * right.offset, p.h + right.up, p.y + p.ny * right.offset)
  }
  for (let i = 0; i + 1 < run.length; i++) {
    const a = base + i * 2
    // Two triangles per step, wound so the face points up when left is to the left.
    mesh.indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
}

/** Track lower than this needs nothing under it, in millimeters. */
const RAISED = 0.5
/** A foam incline: a little wider than the roadbed, and wider again at its foot. */
const INCLINE = { top: 26, splay: 0.18 }
/** A pier: its size along and across the track. */
const PIER = { along: 9, across: 28 }

/** A wall and a deck under every stretch of a run that is off the table. */
function incline(mesh: Mesh, run: readonly Sample[]): void {
  let from = -1
  const flush = (to: number): void => {
    if (from < 0 || to - from < 1) return
    const base = mesh.positions.length / 3
    for (let i = from; i <= to; i++) {
      const p = run[i]!
      const half = INCLINE.top / 2
      const foot = half + p.h * INCLINE.splay
      // Four points across: the foot and the top of each side.
      for (const [offset, y] of [
        [-foot, 0],
        [-half, p.h],
        [half, p.h],
        [foot, 0],
      ] as const) {
        mesh.positions.push(p.x + p.nx * offset, y, p.y + p.ny * offset)
      }
    }
    for (let i = 0; i < to - from; i++) {
      const a = base + i * 4
      for (const k of [0, 1, 2]) {
        mesh.indices.push(a + k, a + k + 1, a + k + 4, a + k + 1, a + k + 5, a + k + 4)
      }
    }
  }
  run.forEach((p, i) => {
    if (p.h > RAISED) {
      if (from < 0) from = Math.max(0, i - 1)
    } else if (from >= 0) {
      flush(i)
      from = -1
    }
  })
  flush(run.length - 1)
}

/** A block from the table up to the track at a joint. */
function pier(mesh: Mesh, x: number, y: number, height: number, rot: number): void {
  const base = mesh.positions.length / 3
  const cos = Math.cos((rot * Math.PI) / 180)
  const sin = Math.sin((rot * Math.PI) / 180)
  for (const top of [0, height]) {
    for (const [a, c] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      const along = (a * PIER.along) / 2
      const across = (c * PIER.across) / 2
      mesh.positions.push(x + along * cos - across * sin, top, y + along * sin + across * cos)
    }
  }
  for (let k = 0; k < 4; k++) {
    const n = (k + 1) % 4
    mesh.indices.push(base + k, base + n, base + 4 + k, base + n, base + 4 + n, base + 4 + k)
  }
  mesh.indices.push(base + 4, base + 5, base + 6, base + 4, base + 6, base + 7)
}

/** The most piers drawn. */
export const MAX_PIERS = 5000

/**
 * Builds the roadbed, the rails and the tie positions for all the track in the plan, and
 * what stands under the raised parts of it.
 */
export function buildTrack(graph: TrackGraph, support: 'foam' | 'piers' = 'foam'): TrackMeshes {
  const held: Mesh = { positions: [], indices: [] }
  const roadbed: Mesh = { positions: [], indices: [] }
  const rails: Mesh = { positions: [], indices: [] }
  const ties: TiePlacement[] = []
  const t = TRACK
  const top = t.roadbedHeight
  const railTop = top + t.railHeight
  const sampled = sample(graph)
  if (support === 'piers') {
    let piers = 0
    for (const joint of graph.joints) {
      const end = graph.endpoints.get(joint.a)
      if (!end || end.z <= 2 || piers >= MAX_PIERS) continue
      pier(held, end.x, end.y, end.z, end.heading)
      piers++
    }
  }
  for (const run of sampled.runs) {
    if (support === 'foam') incline(held, run)
    // Roadbed: a flat top with a sloped shoulder each side.
    strip(
      roadbed,
      run,
      { offset: -t.roadbedTop / 2, up: top },
      { offset: t.roadbedTop / 2, up: top },
    )
    strip(
      roadbed,
      run,
      { offset: -t.roadbedBottom / 2, up: 0 },
      { offset: -t.roadbedTop / 2, up: top },
    )
    strip(
      roadbed,
      run,
      { offset: t.roadbedTop / 2, up: top },
      { offset: t.roadbedBottom / 2, up: 0 },
    )
    // Each rail: a top and two sides.
    for (const side of [-1, 1]) {
      const inner = side * (t.gauge / 2 - t.railWidth / 2)
      const outer = side * (t.gauge / 2 + t.railWidth / 2)
      const [l, r] = side < 0 ? [outer, inner] : [inner, outer]
      strip(rails, run, { offset: l, up: railTop }, { offset: r, up: railTop })
      strip(rails, run, { offset: l, up: top }, { offset: l, up: railTop })
      strip(rails, run, { offset: r, up: railTop }, { offset: r, up: top })
    }
    // Ties at an even spacing along the run.
    const total = run.at(-1)!.s
    const count = Math.max(1, Math.round(total / t.tieSpacing))
    let at = 0
    for (let k = 0; k < count && ties.length < MAX_TIES; k++) {
      const s = ((k + 0.5) * total) / count
      while (at + 2 < run.length && run[at + 1]!.s < s) at++
      const a = run[at]!
      const b = run[at + 1]!
      const f = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0
      ties.push({
        x: a.x + (b.x - a.x) * f,
        y: a.y + (b.y - a.y) * f,
        z: a.h + (b.h - a.h) * f + top,
        rot: a.rot,
      })
    }
  }
  return {
    roadbed,
    rails,
    ties,
    support: held,
    complete: sampled.complete && ties.length < MAX_TIES,
  }
}
