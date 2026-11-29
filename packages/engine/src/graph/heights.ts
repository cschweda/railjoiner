import { primitiveLength } from '../geometry'
import type { PieceDef } from '../pieces'
import { connectionOf, endpointId, itemIdOf, type TrackGraph, type TrackItem } from './index'

/** The length of one path through a piece. */
export const pathLength = (def: PieceDef, pathIndex: number): number =>
  (def.paths[pathIndex]?.parts ?? []).reduce((sum, p) => sum + primitiveLength(p), 0)

/** The steepest grade on any path of a piece, as a percentage. */
export function itemGrade(item: TrackItem): number {
  if (!item.def) return 0
  let steepest = 0
  item.def.paths.forEach((path, i) => {
    const length = pathLength(item.def!, i)
    if (length <= 0) return
    const rise = Math.abs((item.placement.z[path.to] ?? 0) - (item.placement.z[path.from] ?? 0))
    steepest = Math.max(steepest, (rise / length) * 100)
  })
  return steepest
}

/**
 * New heights for the given endpoints, as a map of item id to that item's whole height
 * list. Each endpoint's joined partner is moved with it, so the joint stays a joint.
 */
export function withHeights(
  graph: TrackGraph,
  heights: ReadonlyMap<string, number>,
): Map<string, number[]> {
  const changed = new Map<string, number[]>()
  const set = (endpoint: string, z: number): void => {
    const id = itemIdOf(endpoint)
    const item = graph.items.get(id)
    if (!item?.def) return
    let list = changed.get(id)
    if (!list) {
      list = item.def.connections.map((_, k) => item.placement.z[k] ?? 0)
      changed.set(id, list)
    }
    list[connectionOf(endpoint)] = z
  }
  for (const [endpoint, z] of heights) {
    set(endpoint, z)
    const partner = graph.partner.get(endpoint)
    if (partner) set(partner, z)
  }
  return changed
}

export interface RouteStep {
  endpoint: string
  /** Distance along the route from its start. */
  s: number
}

/** The shortest way along the track from one endpoint to another, or null if there is none. */
export function routeBetween(graph: TrackGraph, from: string, to: string): RouteStep[] | null {
  if (!graph.endpoints.has(from) || !graph.endpoints.has(to)) return null
  const distance = new Map<string, number>([[from, 0]])
  const previous = new Map<string, string>()
  const done = new Set<string>()
  for (;;) {
    let current: string | null = null
    let best = Infinity
    for (const [id, d] of distance) {
      if (!done.has(id) && d < best) {
        best = d
        current = id
      }
    }
    if (current === null) return null
    if (current === to) break
    done.add(current)
    const neighbours: [string, number][] = []
    const partner = graph.partner.get(current)
    if (partner) neighbours.push([partner, 0])
    const item = graph.items.get(itemIdOf(current))
    const k = connectionOf(current)
    item?.def?.paths.forEach((path, i) => {
      const other = path.from === k ? path.to : path.to === k ? path.from : -1
      if (other >= 0) neighbours.push([endpointId(item.id, other), pathLength(item.def!, i)])
    })
    for (const [next, cost] of neighbours) {
      const d = best + cost
      if (d < (distance.get(next) ?? Infinity)) {
        distance.set(next, d)
        previous.set(next, current)
      }
    }
  }
  const route: RouteStep[] = []
  for (let at: string | undefined = to; at; at = previous.get(at)) {
    route.unshift({ endpoint: at, s: distance.get(at)! })
  }
  return route
}

/**
 * Heights for an even grade along the track between two endpoints, in the form
 * `withHeights` takes. Null when the two are not connected or sit at the same place.
 */
export function rampHeights(
  graph: TrackGraph,
  from: string,
  to: string,
  zFrom: number,
  zTo: number,
): { heights: Map<string, number>; length: number; grade: number } | null {
  const route = routeBetween(graph, from, to)
  const length = route?.at(-1)?.s ?? 0
  if (!route || length <= 0) return null
  const heights = new Map<string, number>()
  for (const step of route) heights.set(step.endpoint, zFrom + ((zTo - zFrom) * step.s) / length)
  return { heights, length, grade: (Math.abs(zTo - zFrom) / length) * 100 }
}
