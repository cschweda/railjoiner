import { describe, expect, it } from 'vitest'
import {
  DEFAULT_BUY_TEMPLATE,
  attachPlacement,
  buildGraph,
  buyUrl,
  newLayout,
  partsList,
  partsListCsv,
  partsListText,
  pieceEndpoints,
  type LayoutDocument,
} from '../src'
import { testIndex as index } from './helpers'

/** A chain of pieces laid end to end. */
function chain(parts: string[]): LayoutDocument {
  const doc = newLayout('lay_1', 'test')
  let cursor = { x: 0, y: 0, heading: 180, z: 0 }
  parts.forEach((part, i) => {
    const def = index.def(part)!
    const placement = attachPlacement(part, def, 0, cursor)
    doc.track.pieces[`p${i + 1}`] = placement
    cursor = pieceEndpoints(`p${i + 1}`, placement, def)[1]!
  })
  return doc
}

const list = (doc: LayoutDocument, owned = {}) =>
  partsList(doc, buildGraph(doc.track, index), index, owned)

describe('parts list', () => {
  it('rounds pieces up to packs', () => {
    const lines = list(chain(Array(7).fill('test:S'))).lines
    expect(lines.find((l) => l.partNumber === 'S')).toMatchObject({ used: 7, packOf: 6, packs: 2 })
  })

  it('counts rail joiners from the joints', () => {
    const joiners = list(chain(Array(7).fill('test:S'))).lines.find((l) => l.partNumber === 'J')
    expect(joiners).toMatchObject({ used: 12, packOf: 48, packs: 1, derived: true })
  })

  it('subtracts what is owned', () => {
    const result = list(chain(Array(7).fill('test:S')), { 'test:S': 2, 'test:J': 48 })
    expect(result.lines.find((l) => l.partNumber === 'S')).toMatchObject({ owned: 2, packs: 1 })
    expect(result.lines.find((l) => l.partNumber === 'J')).toMatchObject({ packs: 0 })
    expect(result.toBuy).toBe(1)
  })

  it('buys assortment-only pieces as assortment packs', () => {
    const result = list(chain(['test:S', ...Array(5).fill('test:F')]))
    const line = result.lines.find((l) => l.partNumber === 'A')
    expect(line).toMatchObject({ used: 5, packs: 2, ownedUnit: 'packs' })
    expect(line?.contents).toEqual([{ name: 'fitter', used: 5, perPack: 4 }])
    expect(result.lines.some((l) => l.partNumber === 'F')).toBe(false)
  })

  it('lists pieces it cannot identify instead of dropping them silently', () => {
    const doc = chain(['test:S'])
    doc.track.pieces.x = { part: 'gone:1', x: 900, y: 900, rot: 0, z: [0, 0] }
    expect(list(doc).unknown).toEqual(['x'])
  })

  it('is empty for an empty plan', () => {
    expect(list(newLayout('lay_1', 'test'))).toEqual({ lines: [], toBuy: 0, unknown: [] })
  })
})

describe('buy links', () => {
  it('fill the template with encoded values', () => {
    const part = { maker: 'Test & Co', line: 'Code 80', partNumber: '20-202' }
    expect(buyUrl(DEFAULT_BUY_TEMPLATE, part)).toBe(
      'https://duckduckgo.com/?q=Test%20%26%20Co+Code%2080+20-202',
    )
    expect(buyUrl('https://shop.example/search?sku={part}', part)).toBe(
      'https://shop.example/search?sku=20-202',
    )
  })
})

describe('export', () => {
  const result = list(chain(Array(7).fill('test:S')))

  it('writes text with one line per part', () => {
    const text = partsListText(result, 'test, parts list')
    expect(text.split('\n')[0]).toBe('test, parts list')
    expect(text).toContain('Test & Co S  5 in straight  used 7  buy 2 packs of 6')
  })

  it('writes CSV with a header and quoted cells', () => {
    const rows = partsListCsv(result).trimEnd().split('\r\n')
    expect(rows[0]).toBe('maker,line,part number,name,used,owned,pack size,packs to buy,buy link')
    expect(rows[1]).toMatch(/^Test & Co,Code 80,S,5 in straight,7,0,6,2,https:/)
    expect(rows).toHaveLength(3)
  })

  it('defuses cells a spreadsheet would treat as a formula', () => {
    const hostile = { ...result, lines: [{ ...result.lines[0]!, name: '=HYPERLINK("x")' }] }
    expect(partsListCsv(hostile)).toContain(`"'=HYPERLINK(""x"")"`)
  })
})

describe('piers', () => {
  it('counts a pier under each raised joint when the layout stands on piers', async () => {
    const {
      pierCounts,
      partsList: list,
      buildGraph: build,
      PartIndex: Index,
      newLayout: fresh,
    } = await import('../src')
    const { testCatalog: base } = await import('./helpers')
    const withPiers = {
      ...base,
      piers: { set: 'test:PS', perSet: 24, top: 'test:PT', height: 40 },
      parts: [
        ...base.parts,
        {
          ...base.parts.at(-1)!,
          id: 'test:PS',
          partNumber: 'PS',
          name: 'pier set',
          soldAs: { packOf: 1 },
        },
        {
          ...base.parts.at(-1)!,
          id: 'test:PT',
          partNumber: 'PT',
          name: 'bridge piers',
          soldAs: { packOf: 3 },
        },
      ],
    }
    const idx = new Index([withPiers])
    const doc = fresh('p', 'p')
    // Four straights in a row: flat, climbing to 20, climbing to 40, level at 40.
    const zs = [
      [0, 0],
      [0, 20],
      [20, 40],
      [40, 40],
    ]
    zs.forEach((z, i) => {
      doc.track.pieces[`p${i + 1}`] = {
        part: 'test:S',
        x: -127 * i,
        y: 0,
        rot: 0,
        z: [z[1]!, z[0]!],
      }
    })
    const graph = build(doc.track, idx)
    expect(graph.joints).toHaveLength(3)
    expect(pierCounts(graph, idx).get('test')).toEqual({ top: 1, graded: 1 })
    // Not counted until the layout says its track stands on piers.
    expect(list(doc, graph, idx).lines.some((l) => l.partNumber === 'PT')).toBe(false)
    doc.track.support = 'piers'
    const lines = list(doc, graph, idx).lines
    expect(lines.find((l) => l.partNumber === 'PT')).toMatchObject({
      used: 1,
      packs: 1,
      derived: true,
    })
    expect(lines.find((l) => l.partNumber === 'PS')).toMatchObject({ used: 1, packs: 1 })
  })
})
