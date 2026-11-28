import { parseLayout, type LayoutDocument } from '@railjoiner/engine'
import type { PremadeEntry } from './build'
import index from './data/index.json'

export type { PremadeEntry } from './build'
export type { Shape } from './defs'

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
}

/** Loads a premade layout as a validated document. Rejects for an unknown id. */
export async function loadPremade(id: string): Promise<LayoutDocument> {
  const load = premadeLoaders[id]
  if (!load) throw new Error(`unknown premade layout "${id}"`)
  const parsed = parseLayout((await load()).default)
  if (!parsed.ok) throw new Error(`premade layout "${id}" is not valid: ${parsed.message}`)
  return parsed.doc
}
