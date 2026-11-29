import { describe, expect, it } from 'vitest'
import {
  DEFAULT_RULES,
  addFlex,
  applyPatches,
  attachPlacement,
  buildGraph,
  crossingReport,
  findCrossings,
  fitFlex,
  itemGrade,
  layoutChecks,
  newLayout,
  partsList,
  pieceEndpoints,
  rampHeights,
  routeBetween,
  setHeights,
  type LayoutDocument,
} from '../src'
import { testIndex as index } from './helpers'

/** Ten straights laid end to end along +x, named p1 to p10. */
function line(count = 10): LayoutDocument {
  const doc = newLayout('lay_1', 'test')
  let cursor = { x: 0, y: 0, heading: 180, z: 0 }
  for (let i = 1; i <= count; i++) {
    const def = index.def('test:S')!
    doc.track.pieces[`p${i}`] = attachPlacement('test:S', def, 0, cursor)
    cursor = pieceEndpoints(`p${i}`, doc.track.pieces[`p${i}`]!, def)[1]!
  }
  return doc
}

const graphOf = (doc: LayoutDocument) => buildGraph(doc.track, index)

describe('heights', () => {
  it('move the joined partner too, so the joint holds', () => {
    const doc = line(3)
    const next = applyPatches(doc, setHeights(doc, graphOf(doc), new Map([['p1.1', 10]]))).doc
    expect(next.track.pieces.p1!.z).toEqual([0, 10])
    expect(next.track.pieces.p2!.z).toEqual([10, 0])
    expect(graphOf(next).joints).toHaveLength(2)
    expect(itemGrade(graphOf(next).items.get('p1')!)).toBeCloseTo((10 / 127) * 100, 9)
  })

  it('find the way along the track between two ends', () => {
    const route = routeBetween(graphOf(line(4)), 'p1.0', 'p4.1')!
    expect(route.map((r) => r.endpoint)).toEqual([
      'p1.0',
      'p1.1',
      'p2.0',
      'p2.1',
      'p3.0',
      'p3.1',
      'p4.0',
      'p4.1',
    ])
    expect(route.at(-1)!.s).toBeCloseTo(4 * 127, 9)
    expect(routeBetween(graphOf(line(2)), 'p1.0', 'nope.0')).toBeNull()
  })

  it('spread an even grade between two ends', () => {
    const doc = line(10)
    const graph = graphOf(doc)
    const ramp = rampHeights(graph, 'p1.0', 'p10.1', 0, 25.4)!
    expect(ramp.grade).toBeCloseTo(2, 9)
    const next = applyPatches(doc, setHeights(doc, graph, ramp.heights)).doc
    const after = graphOf(next)
    expect(after.joints).toHaveLength(9)
    expect(after.slackJoints).toEqual([])
    for (const item of after.items.values()) expect(itemGrade(item)).toBeCloseTo(2, 9)
    expect(next.track.pieces.p10!.z[1]).toBeCloseTo(25.4, 9)
    expect(layoutChecks(after).filter((c) => c.kind === 'grade')).toEqual([])
  })
})

describe('crossings', () => {
  /** Two straights crossing at right angles, the second lifted by `lift`. */
  function cross(lift: number): LayoutDocument {
    const doc = newLayout('lay_1', 'test')
    doc.track.pieces.a = { part: 'test:S', x: 0, y: 0, rot: 0, z: [0, 0] }
    doc.track.pieces.b = { part: 'test:S', x: 60, y: -60, rot: 90, z: [lift, lift] }
    return doc
  }

  it('are found where track crosses track, with the height between', () => {
    const [found, ...rest] = findCrossings(graphOf(cross(55)))
    expect(rest).toEqual([])
    expect(found).toMatchObject({ a: 'a', b: 'b', za: 0, zb: 55, clearance: 55 })
    expect(found!.x).toBeCloseTo(60, 6)
    expect(found!.y).toBeCloseTo(0, 6)
  })

  it('are a problem only when there is too little room', () => {
    const kinds = (lift: number) => layoutChecks(graphOf(cross(lift))).map((c) => c.kind)
    expect(kinds(55)).not.toContain('clearance')
    expect(kinds(20)).toContain('clearance')
    expect(kinds(0)).toContain('clearance')
  })

  it('ignore joined pieces meeting at their joint, and a turnout crossing itself', () => {
    const doc = line(3)
    doc.track.pieces.t = attachPlacement('test:TR', index.def('test:TR')!, 0, {
      x: 3 * 127,
      y: 0,
      heading: 0,
      z: 0,
    })
    expect(findCrossings(graphOf(doc))).toEqual([])
  })
})

describe('crossings in bad or enormous plans', () => {
  it('still finds a crossing on a very long straight', () => {
    const doc = newLayout('lay_1', 'test')
    doc.track.flex.long = {
      part: 'test:FX',
      x: -40000,
      y: 0,
      rot: 0,
      segments: [{ kind: 'line', length: 80000 }],
      z: [0, 0],
    }
    doc.track.pieces.b = { part: 'test:S', x: 60, y: -60, rot: 90, z: [0, 0] }
    expect(findCrossings(graphOf(doc))).toHaveLength(1)
  })

  it('say so when there is more track than can be searched', () => {
    const doc = newLayout('lay_1', 'test')
    // Six runs of sixteen 100 m straights: 240,000 chords, past the budget of 200,000.
    for (let i = 0; i < 6; i++) {
      doc.track.flex[`f${i}`] = {
        part: 'test:FX',
        x: 0,
        y: i * 500,
        rot: 0,
        segments: Array.from({ length: 16 }, () => ({ kind: 'line' as const, length: 100000 })),
        z: [0, 0],
      }
    }
    const report = crossingReport(graphOf(doc))
    expect(report.complete).toBe(false)
    expect(layoutChecks(graphOf(doc)).map((c) => c.kind)).toContain('unchecked')
  })
})

describe('crossings under a pile of pieces', () => {
  it('stops at its budget and says so, instead of comparing every pair', () => {
    const doc = newLayout('lay_1', 'test')
    // Four thousand straights crossing at one point: eight million pairs if all were compared.
    for (let i = 0; i < 4000; i++) {
      doc.track.pieces[`p${i}`] = { part: 'test:S', x: 0, y: 0, rot: (i * 180) / 4000, z: [0, 0] }
    }
    const started = Date.now()
    const report = crossingReport(graphOf(doc))
    expect(report.complete).toBe(false)
    expect(report.crossings.length).toBeLessThanOrEqual(5000)
    expect(Date.now() - started).toBeLessThan(5000)
  })
})

describe('checks', () => {
  it('flag a grade over the limit and a curve under the minimum radius', () => {
    const doc = line(2)
    doc.track.pieces.p2!.z = [0, 10]
    doc.track.pieces.c = { part: 'test:C', x: 0, y: 500, rot: 0, z: [0, 0] }
    const checks = layoutChecks(graphOf(doc), { ...DEFAULT_RULES, minRadius: 300 })
    expect(checks.find((c) => c.kind === 'grade')).toMatchObject({ items: ['p2'] })
    expect(checks.find((c) => c.kind === 'radius')).toMatchObject({ items: ['c'], value: 279.4 })
    expect(checks.filter((c) => c.kind === 'open-end')).toHaveLength(4)
  })
})

describe('flex in a plan', () => {
  it('joins exactly at both ends and is bought by the section', () => {
    let doc = newLayout('lay_1', 'test')
    doc.track.pieces.a = { part: 'test:S', x: 0, y: 0, rot: 0, z: [0, 0] }
    doc.track.pieces.b = { part: 'test:S', x: 700, y: 180, rot: 30, z: [0, 0] }
    const graph = graphOf(doc)
    const from = graph.endpoints.get('a.1')!
    const to = graph.endpoints.get('b.0')!
    const fit = fitFlex(
      { x: from.x, y: from.y, rot: from.heading },
      { x: to.x, y: to.y, rot: to.heading + 180 },
      DEFAULT_RULES.minRadius,
    )
    expect(fit.ok).toBe(true)
    if (!fit.ok) return
    doc = applyPatches(
      doc,
      addFlex(
        doc,
        'f1',
        {
          part: 'test:FX',
          x: from.x,
          y: from.y,
          rot: from.heading,
          segments: fit.segments,
          z: [0, 0],
        },
        index,
      ),
    ).doc
    const after = graphOf(doc)
    expect(after.joints).toHaveLength(2)
    expect(after.slackJoints).toEqual([])
    expect(after.openEnds.map((e) => e.id)).toEqual(['a.0', 'b.1'])

    const list = partsList(doc, after, index)
    const flex = list.lines.find((l) => l.partNumber === 'FX')!
    expect(flex).toMatchObject({ used: 1, packs: 1 })
    expect(flex.flex!.runs[0]).toBeCloseTo(fit.length, 9)
    expect(flex.flex!.offcuts[0]).toBeCloseTo(762 - fit.length, 6)
    // Two joints, two joiners each.
    expect(list.lines.find((l) => l.partNumber === 'J')).toMatchObject({ used: 4 })
  })
})
