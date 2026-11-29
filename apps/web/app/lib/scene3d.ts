import {
  EMPTY_SCENERY,
  EMPTY_TERRAIN,
  groundHeight,
  rulesOf,
  crossingsReport,
  type Terrain,
  type LayoutDocument,
  type TrackGraph,
} from '@railjoiner/engine'
import { structureSpec } from '@railjoiner/catalogs'
import type { Scene3D } from '@railjoiner/render3d'

/** Gives the 3D scene everything in a layout: the table, the track and the scenery. */
export function showLayout(
  scene: Scene3D,
  doc: LayoutDocument,
  graph: TrackGraph,
  finished = true,
): void {
  const terrain = doc.terrain ?? EMPTY_TERRAIN
  const scenery = doc.scenery ?? EMPTY_SCENERY
  scene.setLayout(doc, graph)
  scene.setScenery({
    terrain,
    finished,
    structures: Object.values(scenery.structures).flatMap((s) => {
      const spec = structureSpec(s.part)
      return spec ? [{ ...spec, ...s, ground: groundHeight(terrain, s.x, s.y) }] : []
    }),
    trees: Object.values(scenery.trees).map((t) => ({
      ...t,
      ground: groundHeight(terrain, t.x, t.y),
    })),
    portals: tunnelMouths(graph, terrain, rulesOf(doc).clearance),
    roads: Object.values(scenery.roads ?? {}),
  })
}

/** The most tunnel mouths drawn. A real layout has a handful. */
const MAX_PORTALS = 200

/**
 * Where the track goes into and comes out of each tunnel. A tunnel is found piece by piece,
 * so only the ends at the foot of the hill are mouths, and each place is given once.
 */
export function tunnelMouths(
  graph: TrackGraph,
  terrain: Terrain,
  clearance: number,
): { x: number; y: number; z: number; rot: number }[] {
  const seen = new Set<string>()
  const mouths: { x: number; y: number; z: number; rot: number }[] = []
  for (const c of crossingsReport(graph, terrain, clearance).crossings) {
    if (c.kind !== 'tunnel') continue
    for (const p of [c.from, c.to]) {
      if (mouths.length >= MAX_PORTALS) return mouths
      const key = `${Math.round(p.x / 4)},${Math.round(p.y / 4)}`
      if (seen.has(key) || groundHeight(terrain, p.x, p.y) > terrain.sheet + 0.01) continue
      seen.add(key)
      mouths.push({ x: p.x, y: p.y, z: 0, rot: p.rot })
    }
  }
  return mouths
}
