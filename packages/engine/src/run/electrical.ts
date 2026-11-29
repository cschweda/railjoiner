import type { PartIndex } from '../catalog'
import { along, compose, follow, primitiveLength, rotate, sub, type Pose } from '../geometry'
import { connectionOf, endpointId, itemIdOf, type TrackGraph, type TrackItem } from '../graph'
import { inward, type PieceDef } from '../pieces'

/**
 * The electrical model for DC. Each rail is followed separately: rail `a` is on the left and
 * rail `b` on the right when travelling a path from its start. See "Electrical" in the design.
 */

export type Rail = 'a' | 'b'

export interface Feeder {
  /** The piece the feeder is soldered to. */
  at: string
  /** The power pack it comes from. */
  source: string
  /** A block or reversing switch between the pack and the track, or null. */
  via: string | null
  /** Swaps which rail gets which terminal. */
  flip: boolean
}

export interface Wiring {
  mode?: 'dc' | 'dcc'
  packs: Record<string, { part: string }>
  feeders: Record<string, Feeder>
  /** Names for blocks. A block is the stretch of track bounded by gaps; this only names it. */
  blocks: Record<string, { name: string; anchor: string; style: 'heavy' | 'thin' | 'dashed' }>
  switches: Record<string, { name: string; kind: 'block' | 'reverse' }>
}

/**
 * How each switch is set: for a block switch a pack id or `off`, for a reversing switch
 * `normal` or `reversed`. Session state, like turnout positions.
 */
export type SwitchStates = Readonly<Record<string, string>>

/** The positions a switch has, in the order they are offered. */
export function switchPositions(wiring: Wiring, id: string): string[] {
  const def = wiring.switches[id]
  if (!def) return []
  return def.kind === 'reverse' ? ['normal', 'reversed'] : [...Object.keys(wiring.packs), 'off']
}

/** Where a switch is set, falling back to what its feeders are wired for. */
export function switchPosition(wiring: Wiring, id: string, states: SwitchStates): string {
  const positions = switchPositions(wiring, id)
  const chosen = states[id]
  if (chosen && positions.includes(chosen)) return chosen
  if (wiring.switches[id]?.kind === 'reverse') return 'normal'
  const wired = Object.values(wiring.feeders).find((f) => f.via === id)?.source
  return wired && positions.includes(wired) ? wired : (positions[0] ?? 'off')
}

/** The pack a feeder is connected to through its switch, and which way round, or null if off. */
export function feederSupply(
  wiring: Wiring,
  feeder: Feeder,
  states: SwitchStates,
): { pack: string; flip: boolean } | null {
  const def = feeder.via ? wiring.switches[feeder.via] : undefined
  if (!def || !feeder.via) return { pack: feeder.source, flip: feeder.flip }
  const position = switchPosition(wiring, feeder.via, states)
  if (def.kind === 'reverse') {
    return { pack: feeder.source, flip: feeder.flip !== (position === 'reversed') }
  }
  return position === 'off' ? null : { pack: position, flip: feeder.flip }
}

export const EMPTY_WIRING: Wiring = { packs: {}, feeders: {}, blocks: {}, switches: {} }

/** Insulated joints, keyed by endpoint, as stored in `track.gaps`. */
export type Gaps = Readonly<Record<string, { rails: 'both' | Rail }>>

/** Which way each turnout is set: item id to route name. Absent means the default route. */
export type TurnoutStates = Readonly<Record<string, string>>

/** The route a turnout is set to. */
export function routeOf(item: TrackItem, states: TurnoutStates): string | undefined {
  const routes = item.def?.routes
  if (!routes) return undefined
  const chosen = states[item.id]
  return chosen && routes[chosen] ? chosen : (item.def?.defaultRoute ?? Object.keys(routes)[0])
}

/** Whether a connection point is where its paths start. A bumper's only point counts as a start. */
function isStart(def: PieceDef, k: number): boolean {
  return def.paths.some((p) => p.from === k) || !def.paths.some((p) => p.to === k)
}

/**
 * For paths that share a starting point (a turnout's two routes), the rail of each that
 * faces the other: the one that runs through the frog.
 */
function frogRails(def: PieceDef): Map<number, Rail> {
  const frog = new Map<number, Rail>()
  const byStart = new Map<number, number[]>()
  def.paths.forEach((p, i) => byStart.set(p.from, [...(byStart.get(p.from) ?? []), i]))
  for (const [start, paths] of byStart) {
    if (paths.length < 2) continue
    const origin = inward(def.connections[start]!)
    // How far to the right of the starting direction each path ends up.
    const right = (i: number): number => {
      const end = follow(origin, def.paths[i]!.parts)
      return rotate(sub(end, origin), -origin.rot).y
    }
    const sorted = [...paths].sort((m, n) => right(m) - right(n))
    sorted.forEach((i, rank) => {
      // The leftmost route's frog is on its right rail; the others' on their left.
      frog.set(i, rank === 0 ? 'b' : 'a')
    })
  }
  return frog
}

export interface Circuit {
  /** The electrical net a rail belongs to at an endpoint. */
  net(endpoint: string, rail: Rail): number
  /** The pack terminals feeding a net: +1 for the positive terminal, -1 for the negative. */
  feeds: Map<number, { pack: string; sign: 1 | -1 }[]>
  /** Packs whose two terminals are joined by the track: a short circuit. */
  shorted: Set<string>
  /** Blocks: the item ids in each stretch of track bounded by gaps. */
  blocks: string[][]
  /** Which pack powers a path, and which way round, or null if the track there is dead. */
  supply(item: string, path: number): { pack: string; sign: 1 | -1 } | null
}

/**
 * Works out which pack terminal reaches every rail. Walks out from each feeder, stopping at
 * gaps and at power-routing turnouts set the other way. Solve again only when something
 * changes: a turnout is thrown, a gap or feeder is added, a pack is rewired.
 */
export function solveCircuit(
  graph: TrackGraph,
  gaps: Gaps,
  wiring: Wiring,
  turnouts: TurnoutStates,
  index: PartIndex,
  switches: SwitchStates = {},
): Circuit {
  const ids = new Map<string, number>()
  const parent: number[] = []
  const node = (endpoint: string, rail: Rail): number => {
    const key = `${endpoint}:${rail}`
    let id = ids.get(key)
    if (id === undefined) {
      id = parent.length
      ids.set(key, id)
      parent.push(id)
    }
    return id
  }
  const find = (x: number): number => {
    let root = x
    while (parent[root] !== root) root = parent[root]!
    while (parent[x] !== root) {
      const next = parent[x]!
      parent[x] = root
      x = next
    }
    return root
  }
  const join = (x: number, y: number): void => {
    parent[find(x)] = find(y)
  }

  // Inside each piece: both rails run the length of every path, except that a power-routing
  // turnout feeds the frog rail of the route it is set to and leaves the other one dead.
  for (const item of graph.items.values()) {
    const def = item.def
    if (!def) continue
    const mode = index.part(item.placement.part)?.powerRouting
    const routing = mode === 'routing'
    const frog = routing ? frogRails(def) : new Map<number, Rail>()
    const route = routeOf(item, turnouts)
    const selected = new Set(route ? def.routes?.[route] : [])
    def.paths.forEach((path, i) => {
      // An isolating piece joins nothing along a path it is not set for.
      if (mode === 'isolating' && def.routes && !selected.has(i)) return
      for (const rail of ['a', 'b'] as const) {
        if (routing && frog.get(i) === rail && !selected.has(i)) continue
        join(node(endpointId(item.id, path.from), rail), node(endpointId(item.id, path.to), rail))
      }
    })
    for (let k = 0; k < def.connections.length; k++) {
      node(endpointId(item.id, k), 'a')
      node(endpointId(item.id, k), 'b')
    }
  }

  // Across each joint: the rails that physically meet are joined, unless gapped.
  const gapped = (endpoint: string, rail: Rail): boolean => {
    const gap = gaps[endpoint]
    return Boolean(gap && (gap.rails === 'both' || gap.rails === rail))
  }
  const blockParent = new Map<string, string>()
  const blockFind = (x: string): string => {
    let root = x
    while (blockParent.get(root) !== root) root = blockParent.get(root)!
    return root
  }
  for (const id of graph.items.keys()) blockParent.set(id, id)
  for (const joint of graph.joints) {
    const a = graph.items.get(itemIdOf(joint.a))?.def
    const b = graph.items.get(itemIdOf(joint.b))?.def
    if (!a || !b) continue
    // Rail `a` is on the right of a start's outward direction and on the left of an end's.
    // Two ends that face each other have left and right swapped, so like rails meet when
    // one is a start and the other an end.
    const straightThrough = isStart(a, connectionOf(joint.a)) !== isStart(b, connectionOf(joint.b))
    let open = 0
    for (const rail of ['a', 'b'] as const) {
      const other: Rail = straightThrough ? rail : rail === 'a' ? 'b' : 'a'
      if (gapped(joint.a, rail) || gapped(joint.b, other)) continue
      join(node(joint.a, rail), node(joint.b, other))
      open++
    }
    if (open === 2) blockParent.set(blockFind(itemIdOf(joint.a)), blockFind(itemIdOf(joint.b)))
  }

  // Each feeder puts its pack's terminals on the two rails of the piece it is soldered to.
  const feeds = new Map<number, { pack: string; sign: 1 | -1 }[]>()
  const put = (net: number, pack: string, sign: 1 | -1): void => {
    const list = feeds.get(net)
    if (!list) feeds.set(net, [{ pack, sign }])
    else if (!list.some((f) => f.pack === pack && f.sign === sign)) list.push({ pack, sign })
  }
  for (const feeder of Object.values(wiring.feeders)) {
    const item = graph.items.get(feeder.at)
    const supply = feederSupply(wiring, feeder, switches)
    if (!item?.def || !supply || !wiring.packs[supply.pack]) continue
    const k = item.def.paths[0]?.from ?? 0
    const end = endpointId(item.id, k)
    put(find(node(end, 'a')), supply.pack, supply.flip ? -1 : 1)
    put(find(node(end, 'b')), supply.pack, supply.flip ? 1 : -1)
  }

  const shorted = new Set<string>()
  // Two packs may share one rail (common-rail wiring). Sharing two is one pack feeding the
  // other: both trip.
  const shared = new Map<string, Set<number>>()
  for (const [net, list] of feeds) {
    for (const f of list) {
      if (list.some((g) => g.pack === f.pack && g.sign !== f.sign)) shorted.add(f.pack)
      for (const g of list) {
        if (g.pack <= f.pack) continue
        const key = `${f.pack}|${g.pack}`
        shared.set(key, (shared.get(key) ?? new Set()).add(net))
      }
    }
  }
  for (const [key, nets] of shared) {
    if (nets.size > 1) for (const pack of key.split('|')) shorted.add(pack)
  }

  const groups = new Map<string, string[]>()
  for (const id of graph.items.keys()) {
    const root = blockFind(id)
    groups.set(root, [...(groups.get(root) ?? []), id])
  }

  const net = (endpoint: string, rail: Rail): number => find(node(endpoint, rail))
  return {
    net,
    feeds,
    shorted,
    blocks: [...groups.values()],
    supply(itemId, pathIndex) {
      const path = graph.items.get(itemId)?.def?.paths[pathIndex]
      if (!path) return null
      const end = endpointId(itemId, path.from)
      const onA = feeds.get(net(end, 'a')) ?? []
      const onB = feeds.get(net(end, 'b')) ?? []
      for (const f of onA) {
        if (onB.some((g) => g.pack === f.pack && g.sign === -f.sign)) return f
      }
      return null
    },
  }
}

/** The pose of a point a distance along a path, in layout coordinates. */
export function poseOnPath(item: TrackItem, pathIndex: number, s: number): Pose {
  const def = item.def!
  const path = def.paths[pathIndex]!
  let pose = compose(item.placement, inward(def.connections[path.from]!))
  let left = Math.max(0, s)
  for (const part of path.parts) {
    const length = primitiveLength(part)
    if (left <= length) return along(pose, part, length === 0 ? 0 : left / length)
    pose = along(pose, part)
    left -= length
  }
  return pose
}

/** The height of the track a distance along a path: the two ends' heights, sloped evenly. */
export function heightOnPath(item: TrackItem, pathIndex: number, s: number): number {
  const def = item.def!
  const path = def.paths[pathIndex]!
  const length = path.parts.reduce((sum, p) => sum + primitiveLength(p), 0)
  const from = item.placement.z[path.from] ?? 0
  const to = item.placement.z[path.to] ?? 0
  return length > 0 ? from + ((to - from) * Math.max(0, Math.min(length, s))) / length : from
}
