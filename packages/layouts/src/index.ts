import { parseLayout, type LayoutDocument } from '@railjoiner/engine'
import type { PremadeEntry } from './build'
import index from './data/index.json'

export type { PremadeEntry } from './build'
export type { Shape } from './defs'
export { hasScenery } from './scene'

/** The small index the library screen loads: one entry per premade layout, with a thumbnail. */
export const premadeIndex = index as PremadeEntry[]

/** Each premade layout is its own file, fetched when it is chosen. */
export const premadeLoaders: Record<string, () => Promise<{ default: unknown }>> = {
  'atlas-basic-oval': () => import('./data/atlas-basic-oval.layout.json'),
  'kato-basic-oval': () => import('./data/kato-basic-oval.layout.json'),
  'kato-oval-passing-siding': () => import('./data/kato-oval-passing-siding.layout.json'),
  'atlas-double-track-main': () => import('./data/atlas-double-track-main.layout.json'),
  'kato-double-track-main': () => import('./data/kato-double-track-main.layout.json'),
  'atlas-l-continuous-loop': () => import('./data/atlas-l-continuous-loop.layout.json'),
  'atlas-oval-passing-siding': () => import('./data/atlas-oval-passing-siding.layout.json'),
  'atlas-oval-spur': () => import('./data/atlas-oval-spur.layout.json'),
  'kato-oval-spur': () => import('./data/kato-oval-spur.layout.json'),
  'atlas-door-yard': () => import('./data/atlas-door-yard.layout.json'),
  'atlas-l-loop-spur': () => import('./data/atlas-l-loop-spur.layout.json'),
  'atlas-shelf-spur': () => import('./data/atlas-shelf-spur.layout.json'),
  'kato-shelf-spur': () => import('./data/kato-shelf-spur.layout.json'),
  'atlas-shelf-runaround': () => import('./data/atlas-shelf-runaround.layout.json'),
  'kato-shelf-runaround': () => import('./data/kato-shelf-runaround.layout.json'),
  'atlas-switching-puzzle': () => import('./data/atlas-switching-puzzle.layout.json'),
  'atlas-dogbone': () => import('./data/atlas-dogbone.layout.json'),
  'atlas-oval-reversing-loop': () => import('./data/atlas-oval-reversing-loop.layout.json'),
  'kato-double-track-crossovers': () => import('./data/kato-double-track-crossovers.layout.json'),
  'atlas-double-track-elevated': () => import('./data/atlas-double-track-elevated.layout.json'),
  'atlas-twice-around': () => import('./data/atlas-twice-around.layout.json'),
  'kato-figure-8-crossing': () => import('./data/kato-figure-8-crossing.layout.json'),
  'atlas-figure-8-over-under': () => import('./data/atlas-figure-8-over-under.layout.json'),
  'atlas-l-loop-each-end': () => import('./data/atlas-l-loop-each-end.layout.json'),
  'atlas-l-two-towns': () => import('./data/atlas-l-two-towns.layout.json'),
  'atlas-l-loop-yard': () => import('./data/atlas-l-loop-yard.layout.json'),
  'atlas-u-loop-each-end': () => import('./data/atlas-u-loop-each-end.layout.json'),
  'atlas-u-point-to-point': () => import('./data/atlas-u-point-to-point.layout.json'),
  'atlas-4x8-twice-around-yard': () => import('./data/atlas-4x8-twice-around-yard.layout.json'),
  'atlas-2x4-oval-two-spurs': () => import('./data/atlas-2x4-oval-two-spurs.layout.json'),
  'kato-2x4-oval-spur': () => import('./data/kato-2x4-oval-spur.layout.json'),
  'atlas-coffee-table-oval-spur': () => import('./data/atlas-coffee-table-oval-spur.layout.json'),
  'kato-coffee-table-oval': () => import('./data/kato-coffee-table-oval.layout.json'),
  'atlas-30x60-oval-yard': () => import('./data/atlas-30x60-oval-yard.layout.json'),
  'atlas-3x6-oval-yard': () => import('./data/atlas-3x6-oval-yard.layout.json'),
  'atlas-3x6-double-track-yard': () => import('./data/atlas-3x6-double-track-yard.layout.json'),
  'atlas-4x6-double-track-yard': () => import('./data/atlas-4x6-double-track-yard.layout.json'),
  'atlas-5x9-double-track-yard': () => import('./data/atlas-5x9-double-track-yard.layout.json'),
  'kato-3x6-double-track-crossover': () =>
    import('./data/kato-3x6-double-track-crossover.layout.json'),
  'kato-4x8-double-track-crossover': () =>
    import('./data/kato-4x8-double-track-crossover.layout.json'),
  'atlas-4x8-folded-dogbone': () => import('./data/atlas-4x8-folded-dogbone.layout.json'),
  'kato-l-continuous-loop': () => import('./data/kato-l-continuous-loop.layout.json'),
  'kato-l-loop-spur': () => import('./data/kato-l-loop-spur.layout.json'),
  'kato-coffee-table-figure-8': () => import('./data/kato-coffee-table-figure-8.layout.json'),
  'kato-coffee-table-double-track': () =>
    import('./data/kato-coffee-table-double-track.layout.json'),
  'atlas-coffee-table-oval-yard': () => import('./data/atlas-coffee-table-oval-yard.layout.json'),
  'atlas-door-double-track-yard': () => import('./data/atlas-door-double-track-yard.layout.json'),
  'atlas-3x5-double-track-yard': () => import('./data/atlas-3x5-double-track-yard.layout.json'),
  'atlas-4x4-double-track-yard': () => import('./data/atlas-4x4-double-track-yard.layout.json'),
  'atlas-3x5-oval-yard': () => import('./data/atlas-3x5-oval-yard.layout.json'),
  'kato-30x60-double-track-crossover': () =>
    import('./data/kato-30x60-double-track-crossover.layout.json'),
  'kato-5x9-double-track-crossover': () =>
    import('./data/kato-5x9-double-track-crossover.layout.json'),
  'atlas-4x8-twice-around-yard-siding': () =>
    import('./data/atlas-4x8-twice-around-yard-siding.layout.json'),
  'atlas-4x8-double-track-two-yards': () =>
    import('./data/atlas-4x8-double-track-two-yards.layout.json'),
  'atlas-5x9-double-track-two-yards': () =>
    import('./data/atlas-5x9-double-track-two-yards.layout.json'),
  'kato-4x8-double-track-sidings': () => import('./data/kato-4x8-double-track-sidings.layout.json'),
  'kato-5x9-double-track-sidings': () => import('./data/kato-5x9-double-track-sidings.layout.json'),
  'kato-2x4-oval-yard': () => import('./data/kato-2x4-oval-yard.layout.json'),
  'kato-coffee-table-siding-spurs': () =>
    import('./data/kato-coffee-table-siding-spurs.layout.json'),
  'kato-30x60-oval-siding-yard': () => import('./data/kato-30x60-oval-siding-yard.layout.json'),
  'kato-3x6-oval-siding-yard': () => import('./data/kato-3x6-oval-siding-yard.layout.json'),
  'kato-door-oval-siding-yard': () => import('./data/kato-door-oval-siding-yard.layout.json'),
  'kato-4x8-double-track-yard': () => import('./data/kato-4x8-double-track-yard.layout.json'),
  'kato-5x9-double-track-yard': () => import('./data/kato-5x9-double-track-yard.layout.json'),
  'kato-shelf-yard': () => import('./data/kato-shelf-yard.layout.json'),
  'atlas-4x8-double-track-yard': () => import('./data/atlas-4x8-double-track-yard.layout.json'),
}

/**
 * Loads a premade layout as a validated document. Rejects for an unknown id. Every premade
 * layout comes with a suggested scene; pass `scenery: false` to get the track and table alone.
 */
export async function loadPremade(
  id: string,
  options: { scenery?: boolean } = {},
): Promise<LayoutDocument> {
  const load = premadeLoaders[id]
  if (!load) throw new Error(`unknown premade layout "${id}"`)
  const parsed = parseLayout((await load()).default)
  if (!parsed.ok) throw new Error(`premade layout "${id}" is not valid: ${parsed.message}`)
  if (options.scenery !== false) return parsed.doc
  const bare = { ...parsed.doc }
  delete bare.terrain
  delete bare.scenery
  return bare
}
