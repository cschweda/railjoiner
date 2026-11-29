import { describe, expect, it } from 'vitest'
import {
  CURRENT_VERSION,
  LayoutStore,
  UNDO_LIMIT,
  addPiece,
  applyPatches,
  layoutSchema,
  movePiece,
  newLayout,
  nextId,
  parseLayout,
  parseLayoutText,
  removePieces,
  renameLayout,
  serializeLayout,
} from '../src'
import fixture from './fixtures/v0-draft5.layout.json'
import { testIndex as index } from './helpers'

const piece = (x: number) => ({ part: 'test:S', x, y: 0, rot: 0, z: [0, 0] })

describe('schema', () => {
  it('accepts a new layout and round-trips it through text', () => {
    const doc = newLayout('lay_1', 'test')
    expect(layoutSchema.safeParse(doc).success).toBe(true)
    const again = parseLayoutText(serializeLayout(doc))
    expect(again).toEqual({ ok: true, doc, migratedFrom: null })
  })

  it('is strict about track and top-level fields', () => {
    const doc = newLayout('lay_1', 'test')
    expect(parseLayout({ ...doc, extra: 1 }).ok).toBe(false)
    expect(parseLayout({ ...doc, track: { ...doc.track, joints: [] } }).ok).toBe(false)
    expect(
      parseLayout({
        ...doc,
        track: { ...doc.track, pieces: { p1: { part: 'x:1', x: 0, y: 0, rot: 0 } } },
      }).ok,
    ).toBe(false)
  })

  it('refuses numbers no layout could need, which would otherwise stall the checks', () => {
    const doc = newLayout('lay_1', 'test')
    const withPiece = (piece: object) =>
      parseLayout({ ...doc, track: { ...doc.track, pieces: { p1: piece } } }).ok
    expect(withPiece({ part: 'x:1', x: 0, y: 0, rot: 0, z: [0, 0] })).toBe(true)
    expect(withPiece({ part: 'x:1', x: 1e12, y: 0, rot: 0, z: [0, 0] })).toBe(false)
    const withFlex = (segment: object) =>
      parseLayout({
        ...doc,
        track: {
          ...doc.track,
          flex: { f1: { part: 'x:1', x: 0, y: 0, rot: 0, segments: [segment], z: [0, 0] } },
        },
      }).ok
    expect(withFlex({ kind: 'spiral', length: 300, k0: 0, k1: 0.002 })).toBe(true)
    expect(withFlex({ kind: 'spiral', length: 1e9, k0: 0, k1: 0.002 })).toBe(false)
    expect(withFlex({ kind: 'spiral', length: 300, k0: 0, k1: 50 })).toBe(false)
    expect(withFlex({ kind: 'arc', radius: 300, sweep: 1e9 })).toBe(false)
  })

  it('is strict about every section, including terrain and scenery', () => {
    const doc = newLayout('lay_1', 'test')
    expect(parseLayout({ ...doc, terrain: { method: 'foam', layers: [] } }).ok).toBe(false)
    expect(parseLayout({ ...doc, scenery: { structures: {}, trees: {}, extra: 1 } }).ok).toBe(false)
    expect(parseLayout({ ...doc, scenery: { structures: {}, trees: {} } }).ok).toBe(true)
  })

  it('refuses a document from a newer version, and things that are not layouts', () => {
    const newer = parseLayout({ ...newLayout('lay_1', 'test'), version: CURRENT_VERSION + 1 })
    expect(newer).toMatchObject({ ok: false, reason: 'newer' })
    expect(parseLayout([1, 2])).toMatchObject({ ok: false, reason: 'not-a-layout' })
    expect(parseLayoutText('{nope')).toMatchObject({ ok: false, reason: 'not-a-layout' })
  })
})

describe('migration', () => {
  it('brings the draft 5 fixture up to the current version', () => {
    const raw = JSON.parse(JSON.stringify(fixture))
    const result = parseLayout(raw)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.migratedFrom).toBe(0)
    const { doc } = result
    expect(doc.version).toBe(CURRENT_VERSION)
    // Inches became millimeters, the array became a map, the height moved to the ends.
    expect(doc.track.pieces.p2).toEqual({
      part: 'atlas-c80:2501',
      x: 15 * 25.4,
      y: 14 * 25.4,
      rot: 0,
      z: [0.5 * 25.4, 0.5 * 25.4],
    })
    expect(doc.benchwork.outline[2]).toEqual([80 * 25.4, 36 * 25.4])
    expect(doc.benchwork.railHeight).toBe(40 * 25.4)
    // The stored joint is gone; its insulation survives as a gap on the lower endpoint id.
    expect(doc.track.gaps).toEqual({ 'p1.1': { rails: 'both' } })
    expect(doc.catalogs).toEqual({ 'atlas-c80': 1 })
    // Draft 5 scenery was a sketch in another shape; it is not carried over.
    expect(doc.scenery).toBeUndefined()
    expect(doc).not.toHaveProperty('owned')
    expect(doc).not.toHaveProperty('units')
  })
})

describe('patches', () => {
  it('apply without mutating and share untouched branches', () => {
    const doc = newLayout('lay_1', 'test')
    const { doc: next, inverse } = applyPatches(doc, [
      { path: ['track', 'pieces', 'p1'], value: piece(0) },
    ])
    expect(doc.track.pieces).toEqual({})
    expect(next.track.pieces.p1).toEqual(piece(0))
    expect(next.benchwork).toBe(doc.benchwork)
    expect(applyPatches(next, inverse).doc).toEqual(doc)
  })
})

describe('store', () => {
  it('commits, undoes and redoes, telling subscribers each time', () => {
    const store = new LayoutStore(newLayout('lay_1', 'test'))
    const seen: string[] = []
    store.subscribe((c) => seen.push(`${c.kind}:${c.label}`))
    store.commit('added S', addPiece(store.doc, 'p1', piece(0), index))
    store.commit('moved piece', movePiece(store.doc, 'p1', { x: 5, y: 5, rot: 90 }))
    expect(store.doc.catalogs).toEqual({ test: 3 })
    expect(store.doc.track.pieces.p1).toMatchObject({ x: 5, rot: 90 })
    expect(store.undo()).toBe(true)
    expect(store.doc.track.pieces.p1).toMatchObject({ x: 0, rot: 0 })
    expect(store.redo()).toBe(true)
    store.undo()
    store.undo()
    expect(store.doc).toEqual(newLayout('lay_1', 'test'))
    expect(store.undo()).toBe(false)
    expect(seen).toEqual([
      'commit:added S',
      'commit:moved piece',
      'undo:undo: moved piece',
      'redo:redo: moved piece',
      'undo:undo: moved piece',
      'undo:undo: added S',
    ])
  })

  it('drops redo history on a new commit and caps undo', () => {
    const store = new LayoutStore(newLayout('lay_1', 'test'))
    store.commit('a', renameLayout(store.doc, 'a'))
    store.undo()
    store.commit('b', renameLayout(store.doc, 'b'))
    expect(store.canRedo).toBe(false)
    for (let i = 0; i < UNDO_LIMIT + 20; i++) store.commit('n', renameLayout(store.doc, `n${i}`))
    let steps = 0
    while (store.undo()) steps++
    expect(steps).toBe(UNDO_LIMIT)
  })

  it('ignores empty commits', () => {
    const store = new LayoutStore(newLayout('lay_1', 'test'))
    store.commit('nothing', renameLayout(store.doc, 'test'))
    expect(store.canUndo).toBe(false)
  })
})

describe('commands', () => {
  it('number new pieces after the highest existing id', () => {
    expect(nextId({}, 'p')).toBe('p1')
    expect(nextId({ p2: 1, p10: 1, px: 1 }, 'p')).toBe('p11')
  })

  it('remove a piece together with its gaps', () => {
    let doc = newLayout('lay_1', 'test')
    doc = applyPatches(doc, [
      ...addPiece(doc, 'p1', piece(0), index),
      ...addPiece(doc, 'p11', piece(127), index),
      { path: ['track', 'gaps', 'p1.1'], value: { rails: 'both' } },
      { path: ['track', 'gaps', 'p11.0'], value: { rails: 'a' } },
    ]).doc
    const next = applyPatches(doc, removePieces(doc, ['p1'])).doc
    expect(Object.keys(next.track.pieces)).toEqual(['p11'])
    expect(next.track.gaps).toEqual({ 'p11.0': { rails: 'a' } })
  })
})

describe('ids in a layout file', () => {
  it('are refused when they are enormous', async () => {
    const { newLayout: fresh, validateLayout: valid } = await import('../src')
    const doc = fresh('lay_1', 'test')
    const piece = { part: 'test:S', x: 0, y: 0, rot: 0, z: [0, 0] }
    expect(valid({ ...doc, track: { ...doc.track, pieces: { p1: piece } } }).ok).toBe(true)
    const long = 'p'.repeat(65)
    expect(valid({ ...doc, track: { ...doc.track, pieces: { [long]: piece } } }).ok).toBe(false)
    expect(
      valid({ ...doc, track: { ...doc.track, gaps: { [`${long}.1`]: { rails: 'both' } } } }).ok,
    ).toBe(false)
    expect(valid({ ...doc, track: { ...doc.track, gaps: { 'p1.1': { rails: 'both' } } } }).ok).toBe(
      true,
    )
  })
})
