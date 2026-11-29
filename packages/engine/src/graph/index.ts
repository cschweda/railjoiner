import type { PartIndex } from '../catalog'
import {
  EPS,
  EPS_ANGLE,
  JOIN_SLACK,
  angleDiff,
  dist,
  follow,
  normalizeDeg,
  rotate,
  toWorld,
  type Primitive,
} from '../geometry'
import type { PieceDef } from '../pieces'

/** Where a piece sits: the pose of its connection point 0, and a height per connection point. */
export interface Placement {
  part: string
  x: number
  y: number
  rot: number
  z: number[]
}

/** One connection point of one placed piece, in layout coordinates. Its id is `piece.index`. */
export interface Endpoint {
  id: string
  piece: string
  index: number
  x: number
  y: number
  /** The direction pointing out of the piece. */
  heading: number
  z: number
}

/** Two endpoints that meet. Derived from geometry, never stored. */
export interface Joint {
  a: string
  b: string
  gap: number
  angle: number
  /** False when the joint relies on join slack rather than closing within EPS. */
  exact: boolean
}

export const endpointId = (piece: string, index: number): string => `${piece}.${index}`

export function pieceEndpoints(id: string, placement: Placement, def: PieceDef): Endpoint[] {
  return def.connections.map((c, index) => {
    const p = toWorld(placement, c)
    return {
      id: endpointId(id, index),
      piece: id,
      index,
      x: p.x,
      y: p.y,
      heading: normalizeDeg(placement.rot + c.heading),
      z: placement.z[index] ?? 0,
    }
  })
}

/** How far apart two endpoints are as a joint, or null if they cannot be one. */
function measure(a: Endpoint, b: Endpoint): { gap: number; angle: number } | null {
  if (a.piece === b.piece) return null
  const gap = dist(a, b)
  if (gap > JOIN_SLACK.gap) return null
  if (Math.abs(a.z - b.z) > JOIN_SLACK.height) return null
  const angle = Math.abs(angleDiff(a.heading, b.heading + 180))
  if (angle > JOIN_SLACK.heading) return null
  return { gap, angle }
}

/** Pairs up endpoints that coincide with opposed headings and matching heights. */
export function deriveJoints(endpoints: readonly Endpoint[]): Joint[] {
  // Bucket by position so only near neighbours are compared.
  const cell = JOIN_SLACK.gap * 2
  const grid = new Map<string, Endpoint[]>()
  const key = (cx: number, cy: number) => `${cx},${cy}`
  for (const e of endpoints) {
    const k = key(Math.floor(e.x / cell), Math.floor(e.y / cell))
    const bucket = grid.get(k)
    if (bucket) bucket.push(e)
    else grid.set(k, [e])
  }
  const candidates: (Joint & { ea: Endpoint; eb: Endpoint })[] = []
  for (const a of endpoints) {
    const cx = Math.floor(a.x / cell)
    const cy = Math.floor(a.y / cell)
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const b of grid.get(key(cx + dx, cy + dy)) ?? []) {
          if (a.id >= b.id) continue
          const m = measure(a, b)
          if (!m) continue
          candidates.push({
            a: a.id,
            b: b.id,
            gap: m.gap,
            angle: m.angle,
            exact: m.gap <= EPS && m.angle <= EPS_ANGLE,
            ea: a,
            eb: b,
          })
        }
      }
    }
  }
  // Closest pairs win; an endpoint joins at most one other.
  candidates.sort((p, q) => p.gap - q.gap || p.a.localeCompare(q.a) || p.b.localeCompare(q.b))
  const taken = new Set<string>()
  const joints: Joint[] = []
  for (const c of candidates) {
    if (taken.has(c.a) || taken.has(c.b)) continue
    taken.add(c.a)
    taken.add(c.b)
    joints.push({ a: c.a, b: c.b, gap: c.gap, angle: c.angle, exact: c.exact })
  }
  return joints
}

/** A flex run as stored: where it starts, the chain of segments it follows, a height at each end. */
export interface FlexRun {
  part: string
  x: number
  y: number
  rot: number
  segments: Primitive[]
  z: [number, number]
}

/** The track part of a layout document: sectional pieces and flex runs. */
export interface TrackItems {
  pieces: Readonly<Record<string, Placement>>
  flex: Readonly<Record<string, FlexRun>>
}

/** A piece or a flex run, resolved against the catalogs so both can be treated alike. */
export interface TrackItem {
  id: string
  kind: 'piece' | 'flex'
  placement: Placement
  /** Undefined when the part is not in any loaded catalog. */
  def: PieceDef | undefined
}

const flexDefs = new WeakMap<readonly Primitive[], PieceDef>()

/** A flex run seen as a piece: two connection points and one path along its segments. */
export function flexDef(segments: readonly Primitive[]): PieceDef {
  let def = flexDefs.get(segments)
  if (!def) {
    const end = follow({ x: 0, y: 0, rot: 0 }, segments)
    def = {
      connections: [
        { x: 0, y: 0, heading: 180 },
        { x: end.x, y: end.y, heading: end.rot },
      ],
      paths: [{ from: 0, to: 1, parts: [...segments] }],
    }
    flexDefs.set(segments, def)
  }
  return def
}

/** Every piece and flex run in the track, in a stable order. */
export function trackItems(track: TrackItems, index: PartIndex): TrackItem[] {
  const items: TrackItem[] = []
  for (const [id, placement] of Object.entries(track.pieces)) {
    items.push({ id, kind: 'piece', placement, def: index.def(placement.part) })
  }
  for (const [id, run] of Object.entries(track.flex)) {
    items.push({
      id,
      kind: 'flex',
      placement: { part: run.part, x: run.x, y: run.y, rot: run.rot, z: run.z },
      def: run.segments.length > 0 ? flexDef(run.segments) : undefined,
    })
  }
  return items
}

export interface TrackGraph {
  /** Every piece and flex run by id. */
  items: Map<string, TrackItem>
  endpoints: Map<string, Endpoint>
  joints: Joint[]
  /** Endpoint id to the endpoint it is joined to. */
  partner: Map<string, string>
  openEnds: Endpoint[]
  /** Joints that close only because of join slack. */
  slackJoints: Joint[]
  /** The number of independent closed loops in the plan. */
  loops: number
  /** Ids of pieces whose part is not in any loaded catalog. */
  unknownPieces: string[]
}

/** Derives everything the views need to know about how the track connects. */
export function buildGraph(track: TrackItems, index: PartIndex): TrackGraph {
  const items = new Map<string, TrackItem>()
  const endpoints = new Map<string, Endpoint>()
  const unknownPieces: string[] = []
  const pathEdges: [string, string][] = []
  for (const item of trackItems(track, index)) {
    items.set(item.id, item)
    if (!item.def) {
      unknownPieces.push(item.id)
      continue
    }
    for (const e of pieceEndpoints(item.id, item.placement, item.def)) endpoints.set(e.id, e)
    for (const p of item.def.paths) {
      pathEdges.push([endpointId(item.id, p.from), endpointId(item.id, p.to)])
    }
  }
  const joints = deriveJoints([...endpoints.values()])
  const partner = new Map<string, string>()
  for (const j of joints) {
    partner.set(j.a, j.b)
    partner.set(j.b, j.a)
  }
  const openEnds = [...endpoints.values()].filter((e) => !partner.has(e.id))

  // Independent cycles = edges - vertices + components, counted with a union-find.
  const parent = new Map<string, string>()
  const find = (x: string): string => {
    let root = x
    while (parent.get(root) !== root) root = parent.get(root)!
    parent.set(x, root)
    return root
  }
  for (const id of endpoints.keys()) parent.set(id, id)
  let loops = 0
  for (const [a, b] of [...pathEdges, ...joints.map((j): [string, string] => [j.a, j.b])]) {
    const ra = find(a)
    const rb = find(b)
    if (ra === rb) loops++
    else parent.set(ra, rb)
  }

  return {
    items,
    endpoints,
    joints,
    partner,
    openEnds,
    slackJoints: joints.filter((j) => !j.exact),
    loops,
    unknownPieces,
  }
}

/** The piece or flex run an endpoint id belongs to. */
export const itemIdOf = (endpoint: string): string => endpoint.slice(0, endpoint.lastIndexOf('.'))
/** The connection index an endpoint id names. */
export const connectionOf = (endpoint: string): number =>
  Number(endpoint.slice(endpoint.lastIndexOf('.') + 1))

/**
 * Where to put a piece so that its connection point `k` meets `target` exactly, facing it.
 * The new piece sits flat at the target's height.
 */
export function attachPlacement(
  part: string,
  def: PieceDef,
  k: number,
  target: Pick<Endpoint, 'x' | 'y' | 'heading' | 'z'>,
): Placement {
  const c = def.connections[k]
  if (!c) throw new Error(`piece has no connection point ${k}`)
  const rot = normalizeDeg(target.heading + 180 - c.heading)
  const offset = rotate(c, rot)
  return {
    part,
    x: target.x - offset.x,
    y: target.y - offset.y,
    rot,
    z: def.connections.map(() => target.z),
  }
}

export interface Snap {
  moving: Endpoint
  target: Endpoint
  distance: number
}

/**
 * The best pairing of a dragged piece's endpoints with open ends nearby, or null.
 * `maxDistance` is in millimeters: the caller converts the on-screen snap distance.
 */
export function findSnap(
  moving: readonly Endpoint[],
  targets: readonly Endpoint[],
  maxDistance: number,
  maxHeading: number,
): Snap | null {
  let best: Snap | null = null
  for (const m of moving) {
    for (const t of targets) {
      if (t.piece === m.piece) continue
      const distance = dist(m, t)
      if (distance > maxDistance) continue
      if (Math.abs(angleDiff(m.heading, t.heading + 180)) > maxHeading) continue
      if (!best || distance < best.distance) best = { moving: m, target: t, distance }
    }
  }
  return best
}

export * from './heights'
export * from './crossings'
export * from './checks'
export * from './draw'
