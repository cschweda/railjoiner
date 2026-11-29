import { compose, flatten, inward, type Point, type TrackGraph } from '@railjoiner/engine'

const IN = 25.4
/** Clear table kept between the track and a cut edge. */
const CLEAR = 2.5 * IN

/** Points along all the track, curves included, close enough together to test a cut against. */
export function trackPoints(graph: TrackGraph, step = 10): Point[] {
  const points: Point[] = []
  for (const item of graph.items.values()) {
    if (!item.def) continue
    const chains = [...item.def.paths, ...(item.def.stubs ?? [])]
    for (const chain of chains) {
      const start = compose(item.placement, inward(item.def.connections[chain.from]!))
      // A straight comes back as its two ends, so points are added along it as well.
      let last: { x: number; y: number } | null = null
      for (const p of flatten(start, chain.parts, step)) {
        if (last) {
          const gaps = Math.ceil(Math.hypot(p.x - last.x, p.y - last.y) / step)
          for (let k = 1; k < gaps; k++) {
            points.push([
              last.x + ((p.x - last.x) * k) / gaps,
              last.y + ((p.y - last.y) * k) / gaps,
            ])
          }
        }
        points.push([p.x, p.y])
        last = p
      }
    }
  }
  return points
}

export type Corner = 'ne' | 'nw' | 'se' | 'sw'
export type Side = 'n' | 'e' | 's' | 'w'

const floorIn = (mm: number): number => Math.floor(mm / IN + 1e-9) * IN
const ceilIn = (mm: number): number => Math.ceil(mm / IN - 1e-9) * IN

/**
 * An L-shaped tabletop: the `width` by `depth` rectangle with the largest rectangle cut out of
 * one corner that keeps clear of the track. Each arm is left at least `minArm` deep.
 */
export function lOutline(
  graph: TrackGraph,
  width: number,
  depth: number,
  corner: Corner,
  minArm = 0,
): Point[] {
  const flipX = corner.includes('e')
  const flipY = corner.includes('n')
  // Work with the cut at the lower left, then flip back.
  const pts = trackPoints(graph).map(([x, y]): Point => [
    flipX ? width - x : x,
    flipY ? depth - y : y,
  ])
  let best = { nx: 0, ny: depth, area: 0 }
  const tops = [minArm, ...pts.map((p) => p[1] + CLEAR)].map(ceilIn)
  for (const ny of new Set(tops)) {
    if (ny < minArm || ny >= depth) continue
    let nx = width - minArm
    for (const [x, y] of pts) if (y > ny - CLEAR + 1e-6) nx = Math.min(nx, x - CLEAR)
    nx = floorIn(nx)
    const area = nx * (depth - ny)
    if (nx > 0 && area > best.area) best = { nx, ny, area }
  }
  if (best.area === 0) throw new Error('no corner can be cut from this tabletop')
  const { nx, ny } = best
  const shape: Point[] = [
    [0, 0],
    [width, 0],
    [width, depth],
    [nx, depth],
    [nx, ny],
    [0, ny],
  ]
  const back = shape.map(([x, y]): Point => [flipX ? width - x : x, flipY ? depth - y : y])
  // One flip turns the outline inside out; keep it running the same way round.
  return flipX !== flipY ? back.reverse() : back
}

/**
 * A U-shaped tabletop: the rectangle with the largest slot cut in from one side that keeps
 * clear of the track. Only east and west slots are needed so far.
 */
export function uOutline(
  graph: TrackGraph,
  width: number,
  depth: number,
  side: 'e' | 'w',
  minArm = 0,
): Point[] {
  const flipX = side === 'w'
  const pts = trackPoints(graph).map(([x, y]): Point => [flipX ? width - x : x, y])
  const ys = [...new Set([...graph.endpoints.values()].map((e) => Math.round(e.y)))]
  let best = { nx: width, y1: 0, y2: 0, area: 0 }
  for (const a of ys) {
    for (const b of ys) {
      const y1 = Math.max(ceilIn(a + CLEAR), minArm)
      const y2 = Math.min(floorIn(b - CLEAR), depth - minArm)
      if (y2 <= y1) continue
      let nx = minArm
      for (const [x, y] of pts) {
        if (y > y1 - CLEAR + 1e-6 && y < y2 + CLEAR - 1e-6) nx = Math.max(nx, x + CLEAR)
      }
      nx = ceilIn(nx)
      const area = (width - nx) * (y2 - y1)
      if (nx < width && area > best.area) best = { nx, y1, y2, area }
    }
  }
  if (best.area === 0) throw new Error('no slot can be cut from this tabletop')
  const { nx, y1, y2 } = best
  const shape: Point[] = [
    [0, 0],
    [width, 0],
    [width, y1],
    [nx, y1],
    [nx, y2],
    [width, y2],
    [width, depth],
    [0, depth],
  ]
  return flipX ? shape.map(([x, y]): Point => [width - x, y]).reverse() : shape
}
