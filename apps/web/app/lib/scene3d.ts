import {
  EMPTY_SCENERY,
  EMPTY_TERRAIN,
  groundHeight,
  rulesOf,
  trackCrossings,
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
    // Both ends of every tunnel stretch that starts or ends at the edge of its hill.
    portals: trackCrossings(graph, terrain, rulesOf(doc).clearance)
      .filter((c) => c.kind === 'tunnel')
      .flatMap((c) => [
        { x: c.from.x, y: c.from.y, z: 0, rot: c.from.rot },
        { x: c.to.x, y: c.to.y, z: 0, rot: c.to.rot },
      ])
      .filter((p) => groundHeight(terrain, p.x, p.y) <= terrain.sheet + 0.01),
  })
}
