import { describe, expect, it } from 'vitest'
import {
  STOCK_LENGTH,
  STYLES,
  areaOf,
  boundsOf,
  buildFrame,
  buildGraph,
  cutList,
  fitsIn,
  layoutChecks,
  newLayout,
  outlineFor,
  parseLayout,
  pointInOutline,
  reachTo,
  shapeOf,
  type Benchwork,
} from '../src'
import { testIndex as index } from './helpers'

const IN = 25.4
const table = (over: Partial<Benchwork> = {}): Benchwork => ({
  type: 'open-grid',
  outline: outlineFor({ kind: 'rectangle', width: 80 * IN, depth: 36 * IN }),
  railHeight: 40 * IN,
  crossMemberSpacing: 16 * IN,
  lumber: '1x4',
  legs: '2x2',
  ...over,
})

describe('outlines', () => {
  it('are made from a few numbers and read back', () => {
    for (const shape of [
      { kind: 'rectangle', width: 2000, depth: 900 },
      { kind: 'L', width: 1800, depth: 1200, cutWidth: 1000, cutDepth: 600 },
      { kind: 'U', width: 2400, depth: 1800, cutWidth: 1200, cutDepth: 1000 },
    ] as const) {
      expect(shapeOf(outlineFor(shape))).toEqual(shape)
    }
    expect(
      shapeOf([
        [0, 0],
        [10, 0],
        [5, 9],
      ]),
    ).toBeNull()
  })

  it('know their size, area and inside', () => {
    const l = outlineFor({ kind: 'L', width: 1800, depth: 1200, cutWidth: 1000, cutDepth: 600 })
    expect(boundsOf(l)).toMatchObject({ width: 1800, depth: 1200 })
    expect(areaOf(l)).toBe(1800 * 1200 - 1000 * 600)
    expect(pointInOutline(100, 1100, l)).toBe(true)
    expect(pointInOutline(1700, 1100, l)).toBe(false)
  })

  it('fit a space turned either way', () => {
    const outline = table().outline
    expect(fitsIn(outline, { width: 36 * IN, depth: 80 * IN })).toBe(true)
    expect(fitsIn(outline, { width: 79 * IN, depth: 40 * IN })).toBe(false)
  })
})

describe('the frame', () => {
  it('for the default table has rails, cross members every 16 in and six legs', () => {
    const frame = buildFrame(table())
    const t = 0.75 * IN
    const rails = frame.boards.filter((b) => b.role === 'rail').map((b) => b.length)
    // The long rails are full length; the ends fit between them.
    expect(rails.sort((a, b) => a - b)).toEqual([
      36 * IN - 2 * t,
      36 * IN - 2 * t,
      80 * IN,
      80 * IN,
    ])
    const cross = frame.boards.filter((b) => b.role === 'cross member')
    expect(cross).toHaveLength(4)
    for (const c of cross) expect(c.length).toBeCloseTo(36 * IN - 2 * t, 9)
    // 80 in is over six feet, so the long sides get a middle pair.
    expect(frame.legs).toHaveLength(6)
    const leg = frame.boards.find((b) => b.role === 'leg')!
    expect(leg.length).toBe(40 * IN - STYLES['open-grid'].foam)
    expect(frame.boards.filter((b) => b.role === 'brace')).toHaveLength(6)
  })

  it('follows an L, with cross members only where there is table', () => {
    const outline = outlineFor({
      kind: 'L',
      width: 72 * IN,
      depth: 48 * IN,
      cutWidth: 44 * IN,
      cutDepth: 24 * IN,
    })
    const frame = buildFrame(table({ outline }))
    const cross = frame.boards.filter((b) => b.role === 'cross member')
    const t = 0.75 * IN
    const lengths = new Set(cross.map((c) => Math.round(c.length * 100) / 100))
    expect(lengths).toEqual(
      new Set([
        Math.round((48 * IN - 2 * t) * 100) / 100,
        Math.round((24 * IN - 2 * t) * 100) / 100,
      ]),
    )
    expect(frame.partial).toBe(false)
    expect(frame.legs).toHaveLength(6)
  })

  it('is not drawn for a door, which is its own frame', () => {
    const frame = buildFrame(table({ type: 'door' }))
    expect(frame.boards).toEqual([])
    expect(cutList(table({ type: 'door' }))).toMatchObject({ foldingLegSets: 2, foamSheets: 1 })
  })

  it('hangs a shelf on brackets along the wall', () => {
    const shelf = table({
      type: 'shelf',
      outline: outlineFor({ kind: 'rectangle', width: 72 * IN, depth: 12 * IN }),
      lumber: '1x3',
      reachable: [2],
    })
    const frame = buildFrame(shelf)
    expect(frame.legs).toEqual([])
    // Brackets on the three edges you cannot stand at; the long back wall gets three.
    expect(frame.brackets.filter((b) => b.y === 0)).toHaveLength(3)
    expect(reachTo(100, 0, shelf)).toBe(12 * IN)
  })
})

describe('the cut list', () => {
  it('groups equal cuts and buys whole 8 ft boards', () => {
    const list = cutList(table())
    const t = 0.75 * IN
    expect(list.cuts[0]).toEqual({ lumber: '1x4', role: 'rail', length: 80 * IN, quantity: 2 })
    expect(list.cuts.find((c) => c.role === 'cross member')).toMatchObject({ quantity: 4 })
    const boards = list.stock.find((s) => s.lumber === '1x4')!
    // Two 80 in rails and six 34 1/2 in pieces: 367 in of 1 x 4, in five 8 ft boards.
    expect(boards.boards).toBe(5)
    expect(boards.tooLong).toEqual([])
    const used = 2 * 80 * IN + 6 * (36 * IN - 2 * t)
    expect(boards.offcuts.reduce((a, b) => a + b, 0)).toBeCloseTo(5 * STOCK_LENGTH - used, 6)
    expect(list).toMatchObject({ foamSheets: 1, plywoodSheets: 0, levelers: 6, casters: 0 })
  })

  it('says when a board is longer than the stock', () => {
    const long = table({
      outline: outlineFor({ kind: 'rectangle', width: 120 * IN, depth: 30 * IN }),
    })
    expect(cutList(long).stock.find((s) => s.lumber === '1x4')!.tooLong).toEqual([
      120 * IN,
      120 * IN,
    ])
    expect(cutList(long).foamSheets).toBe(2)
  })
})

describe('benchwork checks', () => {
  it('flag a turnout out of reach, over a cross member, and track off the table', () => {
    const doc = newLayout('lay_1', 'test')
    doc.benchwork = table({ reachable: [2] })
    // On a cross member (16 in along), and 30 in from the only reachable edge.
    doc.track.pieces.t = { part: 'test:TR', x: 16 * IN, y: 6 * IN, rot: 0, z: [0, 0, 0] }
    doc.track.pieces.s = { part: 'test:S', x: 79 * IN, y: 18 * IN, rot: 0, z: [0, 0] }
    const kinds = layoutChecks(buildGraph(doc.track, index), undefined, doc.benchwork)
    expect(kinds.find((c) => c.kind === 'reach')).toMatchObject({ items: ['t'], value: 30 * IN })
    expect(kinds.find((c) => c.kind === 'cross-member')).toMatchObject({ items: ['t'] })
    expect(kinds.find((c) => c.kind === 'off-table')).toMatchObject({ items: ['s'] })
  })

  it('say nothing about a turnout within reach and between cross members', () => {
    const doc = newLayout('lay_1', 'test')
    doc.track.pieces.t = { part: 'test:TR', x: 24 * IN, y: 12 * IN, rot: 0, z: [0, 0, 0] }
    const kinds = layoutChecks(buildGraph(doc.track, index), undefined, doc.benchwork).map(
      (c) => c.kind,
    )
    expect(kinds.filter((k) => k !== 'open-end')).toEqual([])
  })
})

describe('benchwork in the document', () => {
  it('is strict now', () => {
    const doc = newLayout('lay_1', 'test')
    expect(parseLayout(doc).ok).toBe(true)
    expect(parseLayout({ ...doc, benchwork: { ...doc.benchwork, type: 'trampoline' } }).ok).toBe(
      false,
    )
    expect(parseLayout({ ...doc, benchwork: { ...doc.benchwork, extra: 1 } }).ok).toBe(false)
  })
})

describe('the shadow box for a coffee table', () => {
  it('gives the sides, the ledge and the glass for a 24 x 48 in table', async () => {
    const {
      shadowBox,
      STYLES: styles,
      outlineFor: outline,
      validateLayout: valid,
      newLayout: fresh,
    } = await import('../src')
    const IN = 25.4
    const style = styles['coffee-table']
    const table = {
      type: 'coffee-table' as const,
      outline: outline({ kind: 'rectangle', width: 48 * IN, depth: 24 * IN }),
      railHeight: style.railHeight,
      crossMemberSpacing: style.crossMemberSpacing,
      lumber: style.lumber,
      legs: '2x2' as const,
    }
    const box = shadowBox(table)!
    expect(box.clear).toBe(6 * IN)
    // 1x4 frame (3 1/2 in), 2 in of foam, 6 in clear, 1/4 in of glass.
    expect(box.sideHeight / IN).toBeCloseTo(11.75, 6)
    expect(box.sides.map((s) => s.quantity)).toEqual([2, 2])
    expect(box.sides[0]!.length / IN).toBeCloseTo(49.5, 6)
    expect(box.sides[1]!.length / IN).toBeCloseTo(24, 6)
    expect(box.ledge / IN).toBeCloseTo(144, 6)
    expect(box.glass.width).toBeCloseTo(48 * IN - 3, 6)
    expect(box.glass.depth).toBeCloseTo(24 * IN - 3, 6)
    expect(box.glass.thickness).toBe(6.35)
    // The glass ends up at coffee-table height.
    expect(box.top / IN).toBeCloseTo(18, 6)

    // The clear height is kept between 5 and 8 in, and is saved with the layout.
    expect(shadowBox({ ...table, clearHeight: 8 * IN })!.clear).toBe(8 * IN)
    expect(shadowBox({ ...table, clearHeight: 30 * IN })!.clear).toBe(8 * IN)
    expect(shadowBox({ ...table, clearHeight: 2 * IN })!.clear).toBe(5 * IN)
    expect(valid({ ...fresh('c', 'c'), benchwork: { ...table, clearHeight: 7 * IN } }).ok).toBe(
      true,
    )

    // Only a coffee table has one, and only a rectangle can have its glass sized by rule.
    expect(shadowBox({ ...table, type: 'open-grid' })).toBeNull()
    const l = outline({
      kind: 'L',
      width: 48 * IN,
      depth: 24 * IN,
      cutWidth: 12 * IN,
      cutDepth: 8 * IN,
    })
    expect(shadowBox({ ...table, outline: l })).toBeNull()
  })
})
