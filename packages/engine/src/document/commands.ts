import type { Benchwork, Point } from '../benchwork'
import { catalogIdOf, type PartIndex } from '../catalog'
import { withHeights, type FlexRun, type Placement, type TrackGraph } from '../graph'
import type { Rules } from '../graph/checks'
import { EMPTY_WIRING, type Wiring } from '../run/electrical'
import {
  EMPTY_SCENERY,
  EMPTY_TERRAIN,
  SCENERY_LIMITS,
  type Hill,
  type Road,
  type Scenery,
} from '../scenery'
import type { Patch } from './patch'
import { WIRING_LIMITS, type LayoutDocument } from './schema'

/** The next free id with the given prefix: p1, p2, ... */
export function nextId(existing: Readonly<Record<string, unknown>>, prefix: string): string {
  let max = 0
  for (const key of Object.keys(existing)) {
    if (!key.startsWith(prefix)) continue
    const n = Number(key.slice(prefix.length))
    if (Number.isInteger(n) && n > max) max = n
  }
  return `${prefix}${max + 1}`
}

/** Which collection an id lives in, or null if there is no such piece or flex run. */
export function collectionOf(doc: LayoutDocument, id: string): 'pieces' | 'flex' | null {
  if (doc.track.pieces[id]) return 'pieces'
  if (doc.track.flex[id]) return 'flex'
  return null
}

function recordCatalog(doc: LayoutDocument, part: string, index: PartIndex): Patch[] {
  const catalogId = catalogIdOf(part)
  const catalog = index.catalogs.get(catalogId)
  return catalog && doc.catalogs[catalogId] === undefined
    ? [{ path: ['catalogs', catalogId], value: catalog.catalogVersion }]
    : []
}

/** Patches that add a piece, recording its catalog's version on first use. */
export function addPiece(
  doc: LayoutDocument,
  id: string,
  placement: Placement,
  index: PartIndex,
): Patch[] {
  return [
    { path: ['track', 'pieces', id], value: placement },
    ...recordCatalog(doc, placement.part, index),
  ]
}

/** Patches that add a flex run. */
export function addFlex(doc: LayoutDocument, id: string, run: FlexRun, index: PartIndex): Patch[] {
  return [{ path: ['track', 'flex', id], value: run }, ...recordCatalog(doc, run.part, index)]
}

/** Patches that replace a flex run's shape, for example after dragging one of its ends. */
export function reshapeFlex(doc: LayoutDocument, id: string, run: FlexRun): Patch[] {
  return doc.track.flex[id] ? [{ path: ['track', 'flex', id], value: run }] : []
}

/** Patches that move a piece or flex run to a new pose, keeping its part, shape and heights. */
export function movePiece(
  doc: LayoutDocument,
  id: string,
  pose: { x: number; y: number; rot: number },
): Patch[] {
  const collection = collectionOf(doc, id)
  if (!collection) return []
  const item = doc.track[collection][id]!
  if (item.x === pose.x && item.y === pose.y && item.rot === pose.rot) return []
  return [{ path: ['track', collection, id], value: { ...item, ...pose } }]
}

/** Patches that remove pieces and flex runs, along with any gaps recorded on their endpoints. */
export function removePieces(doc: LayoutDocument, ids: readonly string[]): Patch[] {
  const patches: Patch[] = []
  for (const id of ids) {
    const collection = collectionOf(doc, id)
    if (!collection) continue
    patches.push({ path: ['track', collection, id], value: undefined })
    for (const key of Object.keys(doc.track.gaps)) {
      if (key.slice(0, key.lastIndexOf('.')) === id) {
        patches.push({ path: ['track', 'gaps', key], value: undefined })
      }
    }
    for (const [key, feeder] of Object.entries(doc.wiring?.feeders ?? {})) {
      if (feeder.at === id) patches.push({ path: ['wiring', 'feeders', key], value: undefined })
    }
  }
  return patches
}

/**
 * Patches that set heights at endpoints. Each endpoint's joined partner moves with it, so
 * raising one end of a joint never pulls the joint apart.
 */
export function setHeights(
  doc: LayoutDocument,
  graph: TrackGraph,
  heights: ReadonlyMap<string, number>,
): Patch[] {
  const patches: Patch[] = []
  for (const [id, z] of withHeights(graph, heights)) {
    const collection = collectionOf(doc, id)
    if (!collection) continue
    const item = doc.track[collection][id]!
    if (item.z.length === z.length && item.z.every((v, i) => v === z[i])) continue
    patches.push({ path: ['track', collection, id], value: { ...item, z } })
  }
  return patches
}

export function renameLayout(doc: LayoutDocument, name: string): Patch[] {
  const trimmed = name.trim()
  return trimmed && trimmed !== doc.name ? [{ path: ['name'], value: trimmed }] : []
}

/** The generic power pack a layout gets with its first feeder. */
export const DEFAULT_PACK = { id: 'packA', part: 'generic:dc-12v' }

/** Patches that solder a feeder to a piece, adding the first power pack if there is none. */
export function addFeeder(doc: LayoutDocument, itemId: string): Patch[] {
  if (!collectionOf(doc, itemId)) return []
  const wiring: Wiring = doc.wiring ?? EMPTY_WIRING
  const source = Object.keys(wiring.packs)[0] ?? DEFAULT_PACK.id
  const feeder = { at: itemId, source, via: null, flip: false }
  const id = nextId(wiring.feeders, 'fd')
  if (!doc.wiring || !wiring.packs[source]) {
    return [
      {
        path: ['wiring'],
        value: {
          ...wiring,
          packs: { ...wiring.packs, [source]: { part: DEFAULT_PACK.part } },
          feeders: { ...wiring.feeders, [id]: feeder },
        },
      },
    ]
  }
  return [{ path: ['wiring', 'feeders', id], value: feeder }]
}

export function removeFeeder(doc: LayoutDocument, id: string): Patch[] {
  return doc.wiring?.feeders[id] ? [{ path: ['wiring', 'feeders', id], value: undefined }] : []
}

/** Patches that swap which rail a feeder puts each terminal on. */
export function flipFeeder(doc: LayoutDocument, id: string): Patch[] {
  const feeder = doc.wiring?.feeders[id]
  return feeder
    ? [{ path: ['wiring', 'feeders', id], value: { ...feeder, flip: !feeder.flip } }]
    : []
}

/**
 * Patches that gap a joint, or close the gap with `null`. The gap is recorded once, on the
 * lower of the joint's two endpoint ids; `rails` is in that endpoint's own terms.
 */
export function setGap(
  doc: LayoutDocument,
  graph: TrackGraph,
  endpoint: string,
  rails: 'both' | 'a' | 'b' | null,
): Patch[] {
  const partner = graph.partner.get(endpoint)
  if (!partner) return []
  const [key, other] = endpoint < partner ? [endpoint, partner] : [partner, endpoint]
  const patches: Patch[] = []
  if (doc.track.gaps[other]) patches.push({ path: ['track', 'gaps', other], value: undefined })
  const now = doc.track.gaps[key]
  if (rails === null) {
    if (now) patches.push({ path: ['track', 'gaps', key], value: undefined })
  } else if (now?.rails !== rails) {
    patches.push({ path: ['track', 'gaps', key], value: { rails } })
  }
  return patches
}

type Train = NonNullable<LayoutDocument['roster']>[string]

/** Patches that add, change or (with `undefined`) remove a train. The roster keeps at least one. */
export function setTrain(doc: LayoutDocument, id: string, train: Train | undefined): Patch[] {
  const roster = doc.roster ?? {}
  if (train === undefined) {
    if (!roster[id] || Object.keys(roster).length <= 1) return []
    return [{ path: ['roster', id], value: undefined }]
  }
  if (!roster[id] && Object.keys(roster).length >= WIRING_LIMITS.trains) return []
  const next = { ...train, cars: Math.max(0, Math.min(40, Math.round(train.cars))) }
  if (JSON.stringify(roster[id]) === JSON.stringify(next)) return []
  return doc.roster
    ? [{ path: ['roster', id], value: next }]
    : [{ path: ['roster'], value: { [id]: next } }]
}

/** Patches that change the wiring as a whole, creating it if the layout has none. */
function setWiring(doc: LayoutDocument, change: (w: Wiring) => Wiring | null): Patch[] {
  const next = change(doc.wiring ?? EMPTY_WIRING)
  return next ? [{ path: ['wiring'], value: next }] : []
}

/** Patches that switch the layout between DC and DCC. */
export const setWiringMode = (doc: LayoutDocument, mode: 'dc' | 'dcc'): Patch[] =>
  setWiring(doc, (w) => ((w.mode ?? 'dc') === mode ? null : { ...w, mode }))

/** Patches that add a power pack, up to the limit. */
export function addPack(doc: LayoutDocument, part: string): Patch[] {
  return setWiring(doc, (w) => {
    if (Object.keys(w.packs).length >= WIRING_LIMITS.packs) return null
    const id = ['packA', 'packB', 'packC', 'packD'].find((k) => !w.packs[k])
    return id ? { ...w, packs: { ...w.packs, [id]: { part } } } : null
  })
}

/** Patches that remove a pack. Its feeders go back to the first pack left; the last pack stays. */
export function removePack(doc: LayoutDocument, id: string): Patch[] {
  return setWiring(doc, (w) => {
    const rest = Object.keys(w.packs).filter((k) => k !== id)
    if (!w.packs[id] || rest.length === 0) return null
    const packs = Object.fromEntries(Object.entries(w.packs).filter(([k]) => k !== id))
    const feeders = Object.fromEntries(
      Object.entries(w.feeders).map(([k, f]) => [
        k,
        f.source === id ? { ...f, source: rest[0]! } : f,
      ]),
    )
    return { ...w, packs, feeders }
  })
}

/** Patches that add a block or reversing switch and return its id through `made`. */
export function addSwitch(
  doc: LayoutDocument,
  kind: 'block' | 'reverse',
  name?: string,
): { patches: Patch[]; id: string | null } {
  const w = doc.wiring ?? EMPTY_WIRING
  if (Object.keys(w.switches).length >= WIRING_LIMITS.switches) return { patches: [], id: null }
  const id = nextId(w.switches, 'sw')
  const label = name ?? `${kind === 'block' ? 'block' : 'reversing'} switch ${id.slice(2)}`
  return {
    id,
    patches: setWiring(doc, (now) => ({
      ...now,
      switches: { ...now.switches, [id]: { name: label, kind } },
    })),
  }
}

/** Patches that remove a switch and wire its feeders straight to their packs. */
export function removeSwitch(doc: LayoutDocument, id: string): Patch[] {
  return setWiring(doc, (w) => {
    if (!w.switches[id]) return null
    const switches = Object.fromEntries(Object.entries(w.switches).filter(([k]) => k !== id))
    const feeders = Object.fromEntries(
      Object.entries(w.feeders).map(([k, f]) => [k, f.via === id ? { ...f, via: null } : f]),
    )
    return { ...w, switches, feeders }
  })
}

/** Patches that change which pack a feeder comes from, or the switch it goes through. */
export function wireFeeder(
  doc: LayoutDocument,
  id: string,
  change: { source?: string; via?: string | null },
): Patch[] {
  const w = doc.wiring
  const feeder = w?.feeders[id]
  if (!w || !feeder) return []
  const source =
    change.source !== undefined && w.packs[change.source] ? change.source : feeder.source
  const via =
    change.via === undefined ? feeder.via : change.via && w.switches[change.via] ? change.via : null
  if (source === feeder.source && via === feeder.via) return []
  return [{ path: ['wiring', 'feeders', id], value: { ...feeder, source, via } }]
}

/** Patches that set the first train on the layout. */
export function setRoster(doc: LayoutDocument, loco: string, cars: number): Patch[] {
  return setTrain(doc, 'r1', { ...doc.roster?.r1, loco, cars })
}

const LIMIT_OF: Record<string, number | undefined> = {
  hills: SCENERY_LIMITS.hills,
  water: SCENERY_LIMITS.lakes,
  structures: SCENERY_LIMITS.structures,
  roads: SCENERY_LIMITS.roads,
}

/** Patches that set one thing in the terrain or scenery, creating the section if it is missing. */
function setIn(
  doc: LayoutDocument,
  section: 'terrain' | 'scenery',
  group: string,
  id: string,
  value: unknown,
): Patch[] {
  const base =
    section === 'terrain' ? (doc.terrain ?? EMPTY_TERRAIN) : (doc.scenery ?? EMPTY_SCENERY)
  // Adding one more than a layout may hold does nothing: see SCENERY_LIMITS.
  const existing = (base as unknown as Record<string, Record<string, unknown>>)[group] ?? {}
  const limit = LIMIT_OF[group]
  if (value !== undefined && limit && !(id in existing) && Object.keys(existing).length >= limit) {
    return []
  }
  if (!doc[section]) {
    if (value === undefined) return []
    const groups = base as unknown as Record<string, Record<string, unknown>>
    return [{ path: [section], value: { ...base, [group]: { ...groups[group], [id]: value } } }]
  }
  return [{ path: [section, group, id], value }]
}

/** Patches that add, change or (with `undefined`) remove a road. */
export const setRoad = (doc: LayoutDocument, id: string, road: Road | undefined): Patch[] =>
  setIn(doc, 'scenery', 'roads', id, road)

/** Patches that say what holds raised track up: a foam incline or the maker's piers. */
export function setSupport(doc: LayoutDocument, support: 'foam' | 'piers'): Patch[] {
  return (doc.track.support ?? 'foam') === support
    ? []
    : [{ path: ['track', 'support'], value: support }]
}

export const setHill = (doc: LayoutDocument, id: string, hill: Hill | undefined): Patch[] =>
  setIn(doc, 'terrain', 'hills', id, hill)
export const setWater = (
  doc: LayoutDocument,
  id: string,
  water: { outline: Point[] } | undefined,
): Patch[] => setIn(doc, 'terrain', 'water', id, water)
export const setStructure = (
  doc: LayoutDocument,
  id: string,
  structure: Scenery['structures'][string] | undefined,
): Patch[] => setIn(doc, 'scenery', 'structures', id, structure)

/** Patches that add several trees at once, as one undoable step. */
export function addTrees(doc: LayoutDocument, trees: readonly Scenery['trees'][string][]): Patch[] {
  const scenery = doc.scenery ?? EMPTY_SCENERY
  const all = { ...scenery.trees }
  for (const tree of trees) {
    if (Object.keys(all).length >= SCENERY_LIMITS.trees) break
    all[nextId(all, 't')] = tree
  }
  if (Object.keys(all).length === Object.keys(scenery.trees).length) return []
  return doc.scenery
    ? [{ path: ['scenery', 'trees'], value: all }]
    : [{ path: ['scenery'], value: { ...scenery, trees: all } }]
}

export function clearTrees(doc: LayoutDocument): Patch[] {
  return doc.scenery && Object.keys(doc.scenery.trees).length > 0
    ? [{ path: ['scenery', 'trees'], value: {} }]
    : []
}

/** Patches that change the thickness of the foam board the hills are cut from. */
export function setFoamSheet(doc: LayoutDocument, sheet: number): Patch[] {
  const terrain = doc.terrain ?? EMPTY_TERRAIN
  if (terrain.sheet === sheet) return []
  return doc.terrain
    ? [{ path: ['terrain', 'sheet'], value: sheet }]
    : [{ path: ['terrain'], value: { ...terrain, sheet } }]
}

/** Patches that replace the benchwork: its style, outline, heights or reachable edges. */
export function setBenchwork(doc: LayoutDocument, benchwork: Benchwork): Patch[] {
  return JSON.stringify(doc.benchwork) === JSON.stringify(benchwork)
    ? []
    : [{ path: ['benchwork'], value: benchwork }]
}

/** Patches that change the limits the plan is checked against. */
export function setRules(doc: LayoutDocument, rules: Rules): Patch[] {
  const now = doc.rules
  const same =
    now &&
    now.minRadius === rules.minRadius &&
    now.maxGrade === rules.maxGrade &&
    now.clearance === rules.clearance
  return same ? [] : [{ path: ['rules'], value: rules }]
}
