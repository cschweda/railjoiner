import {
  EMPTY_TERRAIN,
  blob,
  edgesOf,
  makeHill,
  nearTrack,
  pointInOutline,
  scatterTrees,
  type Point,
  type Scenery,
  type Terrain,
  type TrackGraph,
} from '@railjoiner/engine'
import { trackPoints } from './outline'

/**
 * A starting scene for a premade layout: a hill and a lake in the open ground, a house, and
 * two clumps of trees. It is worked out from where the track leaves room, the same way for
 * every layout, and the generate test checks that nothing in it fouls the track.
 *
 * Everything keeps clear of the track, so there are no tunnels: a hill over the track is the
 * builder's own choice to make.
 */

const GRID = 20
/** Clear ground kept between scenery and the track, and between scenery and the table edge. */
const FROM_TRACK = 28
const FROM_EDGE = 18
/** A generated outline wobbles this far beyond its nominal size. */
const WOBBLE = 1.15
const HOUSE = { part: 'generic:house', reach: 30 }

function distanceToEdge(x: number, y: number, outline: readonly Point[]): number {
  let best = Infinity
  for (const [[x1, y1], [x2, y2]] of edgesOf(outline)) {
    const vx = x2 - x1
    const vy = y2 - y1
    const len = vx * vx + vy * vy
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((x - x1) * vx + (y - y1) * vy) / len))
    best = Math.min(best, Math.hypot(x - x1 - t * vx, y - y1 - t * vy))
  }
  return best
}

/** A small repeatable number from a layout's id, to seed its shapes. */
function seedOf(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return (h >>> 0) % 1_000_000
}

export function suggestScene(
  id: string,
  graph: TrackGraph,
  outline: readonly Point[],
): { terrain: Terrain; scenery: Scenery } {
  const seed = seedOf(id)
  const track = trackPoints(graph, 8)
  const xs = outline.map((p) => p[0])
  const ys = outline.map((p) => p[1])
  // Every grid point on the table, with how much clear ground it has round it.
  const cells: { x: number; y: number; room: number }[] = []
  for (let x = Math.min(...xs) + GRID / 2; x < Math.max(...xs); x += GRID) {
    for (let y = Math.min(...ys) + GRID / 2; y < Math.max(...ys); y += GRID) {
      if (!pointInOutline(x, y, outline)) continue
      let toTrack = Infinity
      for (const [tx, ty] of track) toTrack = Math.min(toTrack, Math.hypot(tx - x, ty - y))
      const room = Math.min(toTrack - FROM_TRACK, distanceToEdge(x, y, outline) - FROM_EDGE)
      if (room > 0) cells.push({ x, y, room })
    }
  }
  const placed: { x: number; y: number; r: number }[] = []
  /** The grid point with the most room left, once what is already placed is allowed for. */
  const best = (): { x: number; y: number; room: number } | null => {
    let found: { x: number; y: number; room: number } | null = null
    for (const cell of cells) {
      let room = cell.room
      for (const p of placed)
        room = Math.min(room, Math.hypot(p.x - cell.x, p.y - cell.y) - p.r - 12)
      if (room > (found?.room ?? 0)) found = { x: cell.x, y: cell.y, room }
    }
    return found
  }

  const terrain: Terrain = { ...EMPTY_TERRAIN, hills: {}, water: {} }
  const scenery: Scenery = { structures: {}, trees: {} }
  const round = (n: number): number => Math.round(n * 10) / 10

  const hill = best()
  if (hill && hill.room >= 70) {
    const width = Math.min(360, (2 * hill.room) / WOBBLE)
    terrain.hills.h1 = makeHill({
      x: hill.x,
      y: hill.y,
      width: round(width),
      depth: round(width * 0.72),
      rot: 0,
      layers: width > 240 ? 3 : 2,
      taper: 0.24,
      seed,
    })
    for (const layer of terrain.hills.h1.layers) {
      layer.forEach((p, i) => (layer[i] = [round(p[0]), round(p[1])]))
    }
    placed.push({ x: hill.x, y: hill.y, r: (width / 2) * WOBBLE })
  }

  const lake = best()
  if (lake && lake.room >= 55) {
    const width = Math.min(240, (2 * lake.room) / WOBBLE)
    terrain.water.w1 = {
      outline: blob(lake.x, lake.y, width, width * 0.66, 0, seed + 1).map(([x, y]): Point => [
        round(x),
        round(y),
      ]),
    }
    placed.push({ x: lake.x, y: lake.y, r: (width / 2) * WOBBLE })
  }

  const house = best()
  if (house && house.room >= HOUSE.reach) {
    scenery.structures.s1 = { part: HOUSE.part, x: house.x, y: house.y, rot: 0 }
    placed.push({ x: house.x, y: house.y, r: HOUSE.reach })
  }

  const offTrack = nearTrack(graph)
  let trees = 0
  for (let clump = 0; clump < 2; clump++) {
    const spot = best()
    if (!spot || spot.room < 25) break
    const radius = Math.min(spot.room, 90)
    const made = scatterTrees(
      seed + 2 + clump,
      spot,
      radius,
      7,
      (x, y) =>
        offTrack(x, y) ||
        !pointInOutline(x, y, outline) ||
        distanceToEdge(x, y, outline) < 8 ||
        placed.some((p) => Math.hypot(p.x - x, p.y - y) < p.r),
    )
    for (const tree of made) {
      scenery.trees[`t${++trees}`] = {
        x: round(tree.x),
        y: round(tree.y),
        size: Math.round(tree.size * 100) / 100,
      }
    }
    placed.push({ x: spot.x, y: spot.y, r: radius })
  }
  return { terrain, scenery }
}

/** Whether a layout has any scenery in it. */
export const hasScenery = (doc: { terrain?: Terrain; scenery?: Scenery }): boolean =>
  Object.keys(doc.terrain?.hills ?? {}).length +
    Object.keys(doc.terrain?.water ?? {}).length +
    Object.keys(doc.scenery?.structures ?? {}).length +
    Object.keys(doc.scenery?.trees ?? {}).length +
    Object.keys(doc.scenery?.roads ?? {}).length >
  0
