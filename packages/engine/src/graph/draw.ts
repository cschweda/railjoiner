import { compose, svgPath } from '../geometry'
import { inward } from '../pieces'
import type { TrackGraph } from './index'

/** SVG path data for all the track, in layout coordinates: the plan as one line drawing. */
export function trackPathData(graph: TrackGraph): string {
  let d = ''
  for (const item of graph.items.values()) {
    if (!item.def) continue
    for (const path of item.def.paths) {
      const start = compose(item.placement, inward(item.def.connections[path.from]!))
      d += svgPath(start, path.parts)
    }
    for (const stub of item.def.stubs ?? []) {
      const start = compose(item.placement, inward(item.def.connections[stub.from]!))
      d += svgPath(start, stub.parts)
    }
  }
  return d
}
