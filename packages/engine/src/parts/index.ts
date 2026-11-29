import { catalogIdOf, type CatalogPart, type PartIndex } from '../catalog'
import type { LayoutDocument } from '../document'
import { cutFlex, chainLength, type FlexCut } from '../flex'
import { itemIdOf, type TrackGraph } from '../graph'

/** The default buy link: a web search for the maker, line and part number. */
export const DEFAULT_BUY_TEMPLATE = 'https://duckduckgo.com/?q={maker}+{line}+{part}'

/** Fills a shop's URL template. `{maker}`, `{line}` and `{part}` are replaced, URL-encoded. */
export function buyUrl(
  template: string,
  part: Pick<CatalogPart, 'maker' | 'line' | 'partNumber'>,
): string {
  const values: Record<string, string> = {
    maker: part.maker,
    line: part.line,
    part: part.partNumber,
  }
  return template.replace(/\{(maker|line|part)\}/g, (_, key: string) =>
    encodeURIComponent(values[key] ?? ''),
  )
}

export interface PartsLine {
  /** The thing you buy: a part, or an assortment pack. */
  partId: string
  maker: string
  line: string
  partNumber: string
  name: string
  /** Pieces the plan uses. For an assortment, pieces drawn from it. */
  used: number
  /** What the user already has: pieces for a part, packs for an assortment. */
  owned: number
  ownedUnit: 'pieces' | 'packs'
  packOf: number
  /** Packs still to buy after subtracting what is owned. */
  packs: number
  buyUrl: string
  /** True for lines counted from the plan rather than placed: rail joiners and piers. */
  derived: boolean
  verified: boolean
  /** For flex: the runs cut from the sections, and what is left over, in millimeters. */
  flex?: { runs: number[]; offcuts: number[] }
  /** For an assortment: which of its pieces the plan uses. */
  contents?: { name: string; used: number; perPack: number }[]
}

export interface PartsList {
  lines: PartsLine[]
  /** Lines with at least one pack still to buy. */
  toBuy: number
  /** Piece ids whose part is not in a loaded catalog, so not counted. */
  unknown: string[]
}

/** Track lower than this above the base needs nothing under it, in millimeters. */
const PIER_MIN = 2

/**
 * Raised joints by catalog: those at the full pier height or above, and those still climbing.
 * Only catalogs that list piers are counted.
 */
export function pierCounts(
  graph: TrackGraph,
  index: PartIndex,
): Map<string, { top: number; graded: number }> {
  const counts = new Map<string, { top: number; graded: number }>()
  for (const joint of graph.joints) {
    const end = graph.endpoints.get(joint.a)
    const item = graph.items.get(itemIdOf(joint.a))
    const catalogId = item && catalogIdOf(item.placement.part)
    const piers = catalogId ? index.catalogs.get(catalogId)?.piers : undefined
    if (!end || !catalogId || !piers || end.z < PIER_MIN) continue
    const count = counts.get(catalogId) ?? { top: 0, graded: 0 }
    if (end.z >= piers.height - 1) count.top++
    else count.graded++
    counts.set(catalogId, count)
  }
  return counts
}

/**
 * Turns a plan into a shopping list: pieces used, packs to buy (rounded up per part), flex
 * runs cut from whole sections, rail joiners counted from the joints where the track system needs them, minus owned inventory.
 */
export function partsList(
  doc: LayoutDocument,
  graph: TrackGraph,
  index: PartIndex,
  owned: Readonly<Record<string, number>> = {},
  template: string = DEFAULT_BUY_TEMPLATE,
): PartsList {
  const usedByPart = new Map<string, number>()
  const unknown: string[] = []
  for (const [id, piece] of Object.entries(doc.track.pieces)) {
    if (!index.part(piece.part)) unknown.push(id)
    else usedByPart.set(piece.part, (usedByPart.get(piece.part) ?? 0) + 1)
  }

  // Flex: each part's runs are cut from whole sections.
  const flexRuns = new Map<string, number[]>()
  for (const [id, run] of Object.entries(doc.track.flex)) {
    if (index.flexLength(run.part) === undefined) unknown.push(id)
    else flexRuns.set(run.part, [...(flexRuns.get(run.part) ?? []), chainLength(run.segments)])
  }
  const flexCuts = new Map<string, FlexCut>()
  for (const [part, runs] of flexRuns) {
    const cut = cutFlex(runs, index.flexLength(part)!)
    flexCuts.set(part, cut)
    usedByPart.set(part, cut.sections)
    const joiner = index.catalogs.get(catalogIdOf(part))?.joiner
    if (joiner && cut.innerJoints > 0) {
      usedByPart.set(
        joiner.part,
        (usedByPart.get(joiner.part) ?? 0) + cut.innerJoints * joiner.perJoint,
      )
    }
  }

  // Rail joiners: one count per joint, per catalog that asks for them.
  for (const joint of graph.joints) {
    const item = graph.items.get(itemIdOf(joint.a))
    const part = item && index.part(item.placement.part)
    if (!part) continue
    const joiner = index.catalogs.get(catalogIdOf(part.id))?.joiner
    if (joiner) usedByPart.set(joiner.part, (usedByPart.get(joiner.part) ?? 0) + joiner.perJoint)
  }

  // Piers: one under every raised joint, when the layout holds its track up on piers.
  if (doc.track.support === 'piers') {
    for (const [catalogId, count] of pierCounts(graph, index)) {
      const piers = index.catalogs.get(catalogId)!.piers!
      if (count.top > 0) usedByPart.set(piers.top, count.top)
      if (count.graded > 0) usedByPart.set(piers.set, Math.ceil(count.graded / piers.perSet))
    }
  }

  const lines: PartsLine[] = []
  const base = (part: CatalogPart) => ({
    partId: part.id,
    maker: part.maker,
    line: part.line,
    partNumber: part.partNumber,
    name: part.name,
    buyUrl: buyUrl(template, part),
    verified: part.verified,
  })

  for (const catalog of index.catalogs.values()) {
    const joinerId = catalog.joiner?.part
    for (const part of catalog.parts) {
      if (part.kind === 'assortment') {
        const contents = catalog.parts
          .filter((p) => 'assortment' in p.soldAs && p.soldAs.assortment === part.id)
          .map((p) => ({
            name: p.name,
            used: usedByPart.get(p.id) ?? 0,
            perPack: 'assortment' in p.soldAs ? p.soldAs.perPack : 1,
            verified: p.verified,
          }))
          .filter((c) => c.used > 0)
        if (contents.length === 0) continue
        const needed = Math.max(...contents.map((c) => Math.ceil(c.used / c.perPack)))
        const have = owned[part.id] ?? 0
        lines.push({
          ...base(part),
          verified: part.verified && contents.every((c) => c.verified),
          used: contents.reduce((sum, c) => sum + c.used, 0),
          owned: have,
          ownedUnit: 'packs',
          packOf: 1,
          packs: Math.max(0, needed - have),
          derived: false,
          contents: contents.map(({ name, used, perPack }) => ({ name, used, perPack })),
        })
        continue
      }
      if (!('packOf' in part.soldAs)) continue
      const used = usedByPart.get(part.id) ?? 0
      if (used === 0) continue
      const have = owned[part.id] ?? 0
      lines.push({
        ...base(part),
        used,
        owned: have,
        ownedUnit: 'pieces',
        packOf: part.soldAs.packOf,
        packs: Math.ceil(Math.max(0, used - have) / part.soldAs.packOf),
        derived:
          part.id === joinerId || part.id === catalog.piers?.top || part.id === catalog.piers?.set,
        ...(flexCuts.has(part.id)
          ? { flex: { runs: flexRuns.get(part.id)!, offcuts: flexCuts.get(part.id)!.offcuts } }
          : {}),
      })
    }
  }

  return { lines, toBuy: lines.filter((l) => l.packs > 0).length, unknown }
}

const packLabel = (l: PartsLine): string =>
  l.packOf > 1 ? `${l.packs} pack${l.packs === 1 ? '' : 's'} of ${l.packOf}` : `${l.packs}`

/** The list as plain text, one line per part, for pasting into a message or a note. */
export function partsListText(list: PartsList, title: string): string {
  const rows = list.lines.map(
    (l) =>
      `${l.maker} ${l.partNumber}  ${l.name}  used ${l.used}  buy ${packLabel(l)}  ${l.buyUrl}`,
  )
  return [title, ...rows].join('\n') + '\n'
}

const csvCell = (value: string | number): string => {
  const s = String(value)
  // Quote anything with a delimiter, and defuse cells a spreadsheet would run as a formula.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** The list as CSV with a header row. */
export function partsListCsv(list: PartsList): string {
  const header = [
    'maker',
    'line',
    'part number',
    'name',
    'used',
    'owned',
    'pack size',
    'packs to buy',
    'buy link',
  ]
  const rows = list.lines.map((l) =>
    [l.maker, l.line, l.partNumber, l.name, l.used, l.owned, l.packOf, l.packs, l.buyUrl]
      .map(csvCell)
      .join(','),
  )
  return [header.join(','), ...rows].join('\r\n') + '\r\n'
}
