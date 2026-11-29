import { describe, expect, it } from 'vitest'
import {
  EMPTY_SCENERY,
  EMPTY_TERRAIN,
  SCENERY_LIMITS,
  OUTLINE_POINTS,
  addTrees,
  applyPatches,
  areaOf,
  attachPlacement,
  buildGraph,
  crossingsReport,
  foamSheets,
  groundHeight,
  layersAt,
  makeHill,
  nearTrack,
  newLayout,
  parseLayout,
  pieceEndpoints,
  pointInOutline,
  scatterTrees,
  sceneryChecks,
  setHill,
  setStructure,
  setWater,
  templateTiles,
  trackCrossings,
  validateLayout,
  type LayoutDocument,
  type Point,
  type Terrain,
} from '../src'
import { testIndex as index } from './helpers'

const recipe = { x: 600, y: 0, width: 400, depth: 300, rot: 0, layers: 4, taper: 0.2, seed: 7 }

/** Ten straights along +x from the origin: 1270 mm of track on the line y = 0. */
function line(): LayoutDocument {
  const doc = newLayout('lay_1', 'test')
  // An open end facing 0 degrees: the track laid from it runs along +x.
  let cursor = { x: 0, y: 0, heading: 0, z: 0 }
  for (let i = 1; i <= 10; i++) {
    const def = index.def('test:S')!
    doc.track.pieces[`p${i}`] = attachPlacement('test:S', def, 0, cursor)
    cursor = pieceEndpoints(`p${i}`, doc.track.pieces[`p${i}`]!, def)[1]!
  }
  return doc
}
const square = (x: number, y: number, size: number): Point[] => [
  [x - size, y - size],
  [x + size, y - size],
  [x + size, y + size],
  [x - size, y + size],
]

describe('hills', () => {
  it('are a stack of layers, each smaller, all with the same number of points', () => {
    const hill = makeHill(recipe)
    expect(hill.layers).toHaveLength(4)
    for (const layer of hill.layers) expect(layer).toHaveLength(OUTLINE_POINTS)
    const areas = hill.layers.map(areaOf)
    expect(areas[1]!).toBeLessThan(areas[0]!)
    expect(areas[3]!).toBeLessThan(areas[2]!)
    expect(areas[0]!).toBeCloseTo(Math.PI * 200 * 150 * 1.0, -4)
    // Each layer sits wholly on the one below.
    for (const [x, y] of hill.layers[1]!) expect(pointInOutline(x, y, hill.layers[0]!)).toBe(true)
  })

  it('are the same every time for the same seed, and differ for another', () => {
    expect(makeHill(recipe)).toEqual(makeHill(recipe))
    expect(makeHill({ ...recipe, seed: 8 }).layers[0]).not.toEqual(makeHill(recipe).layers[0])
  })

  it('give the height of the ground at a point', () => {
    const terrain: Terrain = { ...EMPTY_TERRAIN, hills: { h1: makeHill(recipe) } }
    expect(layersAt(terrain.hills.h1!, 600, 0)).toBe(4)
    expect(groundHeight(terrain, 600, 0)).toBe(4 * 25.4)
    expect(groundHeight(terrain, 0, 0)).toBe(0)
    expect(groundHeight(terrain, 600 + 190, 0)).toBe(25.4)
  })

  it('are stored in the document and validated', () => {
    let doc = newLayout('lay_1', 'test')
    doc = applyPatches(doc, setHill(doc, 'h1', makeHill(recipe))).doc
    doc = applyPatches(doc, setWater(doc, 'w1', { outline: square(100, 300, 50) })).doc
    doc = applyPatches(
      doc,
      setStructure(doc, 's1', { part: 'generic:depot', x: 0, y: 0, rot: 0 }),
    ).doc
    expect(Object.keys(doc.terrain!.hills)).toEqual(['h1'])
    expect(doc.terrain!.water.w1!.outline).toHaveLength(4)
    expect(doc.scenery).toEqual({
      structures: { s1: { part: 'generic:depot', x: 0, y: 0, rot: 0 } },
      trees: {},
    })
    expect(parseLayout(JSON.parse(JSON.stringify(doc))).ok).toBe(true)
    expect(applyPatches(doc, setHill(doc, 'h1', undefined)).doc.terrain!.hills).toEqual({})
  })
})

describe('foam', () => {
  it('counts the sheets the layers are cut from', () => {
    const one: Terrain = { ...EMPTY_TERRAIN, hills: { h1: makeHill(recipe) } }
    // Four pieces, the largest 400 by 300 mm: they fit on one 4 x 8 ft sheet.
    expect(foamSheets(one)).toMatchObject({ sheets: 1, pieces: 4 })
    const big: Terrain = {
      ...EMPTY_TERRAIN,
      hills: { h1: makeHill({ ...recipe, width: 2200, depth: 1100, layers: 3, taper: 0.1 }) },
    }
    // Each layer nearly fills a sheet on its own.
    expect(foamSheets(big).sheets).toBe(3)
    expect(foamSheets(EMPTY_TERRAIN)).toEqual({ sheets: 0, pieces: 0, area: 0 })
  })
})

describe('track through the scenery', () => {
  it('is a tunnel where there is room for a train and a roof over it', () => {
    const doc = line()
    const terrain: Terrain = { ...EMPTY_TERRAIN, hills: { h1: makeHill(recipe) } }
    const found = trackCrossings(buildGraph(doc.track, index), terrain, 50.8)
    // The track enters at about x = 400 and leaves at about x = 800, through several pieces;
    // the stretch under the top of the hill has four layers over it.
    const tunnels = found.filter((c) => c.kind === 'tunnel')
    expect(tunnels.length).toBeGreaterThan(0)
    expect(tunnels.every((c) => c.feature === 'h1' && c.cover >= 76.2)).toBe(true)
    const inside = found.reduce((sum, c) => sum + c.length, 0)
    expect(inside).toBeGreaterThan(360)
    expect(inside).toBeLessThan(440)
  })

  it('is an open cut, and a check, where the hill is too low for a tunnel', () => {
    const doc = line()
    const terrain: Terrain = {
      ...EMPTY_TERRAIN,
      hills: { h1: makeHill({ ...recipe, layers: 2 }) },
    }
    const graph = buildGraph(doc.track, index)
    expect(trackCrossings(graph, terrain, 50.8).every((c) => c.kind === 'cut')).toBe(true)
    const checks = sceneryChecks(graph, terrain, EMPTY_SCENERY, () => undefined, 50.8)
    expect(checks.some((c) => c.kind === 'tunnel-low')).toBe(true)
  })

  it('is not a tunnel when the track climbs over the hill', () => {
    const doc = line()
    for (const piece of Object.values(doc.track.pieces)) piece.z = [110, 110]
    const terrain: Terrain = { ...EMPTY_TERRAIN, hills: { h1: makeHill(recipe) } }
    expect(trackCrossings(buildGraph(doc.track, index), terrain, 50.8)).toEqual([])
  })

  it('is a bridge over water', () => {
    const terrain: Terrain = { ...EMPTY_TERRAIN, water: { w1: { outline: square(300, 0, 60) } } }
    const bridges = trackCrossings(buildGraph(line().track, index), terrain, 50.8)
    expect(bridges.every((c) => c.kind === 'bridge' && c.feature === 'w1')).toBe(true)
    expect(bridges.reduce((sum, c) => sum + c.length, 0)).toBeCloseTo(120, -1)
  })
})

describe('scenery made to be enormous', () => {
  it('is refused by the schema', () => {
    const doc = newLayout('lay_1', 'test')
    const hills: Record<string, unknown> = {}
    for (let i = 0; i < 31; i++) hills[`h${i}`] = makeHill({ ...recipe, x: i * 10 })
    expect(parseLayout({ ...doc, terrain: { ...EMPTY_TERRAIN, hills } }).ok).toBe(false)
    const fat = { layers: [Array.from({ length: 81 }, (_, i): Point => [i, i * i])] }
    expect(parseLayout({ ...doc, terrain: { ...EMPTY_TERRAIN, hills: { h1: fat } } }).ok).toBe(
      false,
    )
  })

  it('is not something the commands will make: one past a limit does nothing', () => {
    let doc = newLayout('lay_1', 'test')
    for (let i = 0; i < SCENERY_LIMITS.hills; i++) {
      doc = applyPatches(doc, setHill(doc, `h${i}`, makeHill({ ...recipe, layers: 1 }))).doc
    }
    expect(setHill(doc, 'one-more', makeHill(recipe))).toEqual([])
    // Changing or removing one that is already there is still allowed.
    expect(setHill(doc, 'h3', makeHill(recipe))).toHaveLength(1)
    expect(setHill(doc, 'h3', undefined)).toHaveLength(1)
    expect(validateLayout(doc)).toEqual({ ok: true })

    const many = Array.from({ length: SCENERY_LIMITS.trees + 50 }, (_, i) => ({
      x: i,
      y: 0,
      size: 1,
    }))
    const planted = applyPatches(doc, addTrees(doc, many)).doc
    expect(Object.keys(planted.scenery!.trees)).toHaveLength(SCENERY_LIMITS.trees)
    expect(addTrees(planted, [{ x: 1, y: 1, size: 1 }])).toEqual([])
    expect(validateLayout(planted)).toEqual({ ok: true })
  })

  it('needs every layer of a hill to have the same number of points', () => {
    const doc = newLayout('lay_1', 'test')
    const hill = makeHill(recipe)
    const ragged = { layers: [hill.layers[0]!, hill.layers[1]!.slice(0, 20)] }
    expect(
      validateLayout({ ...doc, terrain: { ...EMPTY_TERRAIN, hills: { h1: ragged } } }).ok,
    ).toBe(false)
  })

  it('finishes quickly at the limits the schema allows', () => {
    const doc = line()
    const hills: Terrain['hills'] = {}
    // Thirty tall hills, all sitting on the track.
    for (let i = 0; i < 30; i++) {
      hills[`h${i}`] = makeHill({ ...recipe, x: 100 + i * 35, layers: 16, taper: 0.03 })
    }
    const started = Date.now()
    const report = crossingsReport(buildGraph(doc.track, index), { ...EMPTY_TERRAIN, hills }, 50.8)
    expect(Date.now() - started).toBeLessThan(3000)
    expect(report.crossings.length).toBeGreaterThan(0)
  })
})

describe('structures and trees', () => {
  const depot = () => ({ width: 90, depth: 26, height: 28 })

  it('flag a building too close to the track, and not one clear of it', () => {
    const graph = buildGraph(line().track, index)
    const at = (y: number) => ({ structures: { s1: { part: 'x', x: 300, y, rot: 0 } }, trees: {} })
    expect(sceneryChecks(graph, EMPTY_TERRAIN, at(20), depot, 50.8).map((c) => c.kind)).toContain(
      'structure-foul',
    )
    expect(sceneryChecks(graph, EMPTY_TERRAIN, at(40), depot, 50.8)).toEqual([])
    // Turned end-on, the same building reaches the track from further away.
    const turned = { structures: { s1: { part: 'x', x: 300, y: 50, rot: 90 } }, trees: {} }
    expect(sceneryChecks(graph, EMPTY_TERRAIN, turned, depot, 50.8)).toHaveLength(1)
  })

  it('scatter trees repeatably, clear of the track', () => {
    const graph = buildGraph(line().track, index)
    const blocked = nearTrack(graph)
    const trees = scatterTrees(3, { x: 300, y: 0 }, 120, 20, blocked)
    expect(trees).toHaveLength(20)
    expect(trees).toEqual(scatterTrees(3, { x: 300, y: 0 }, 120, 20, blocked))
    for (const t of trees) expect(Math.abs(t.y)).toBeGreaterThanOrEqual(12)
    expect(scatterTrees(3, { x: 0, y: 0 }, 50, 5, () => true)).toEqual([])
  })

  it('add trees to the document as one step', () => {
    const doc = newLayout('lay_1', 'test')
    const patches = addTrees(doc, [
      { x: 1, y: 2, size: 1 },
      { x: 3, y: 4, size: 1.2 },
    ])
    expect(patches).toHaveLength(1)
    expect(Object.keys(applyPatches(doc, patches).doc.scenery!.trees)).toEqual(['t1', 't2'])
  })
})

describe('cutting templates', () => {
  it('tile a layer across pages that overlap, named by column and row', () => {
    const tiles = templateTiles(square(0, 0, 200), { width: 180, height: 250 }, 10)
    // 400 mm wide needs three 180 mm pages overlapping by 10; 400 mm tall needs two 250 mm pages.
    expect(tiles.map((t) => t.name)).toEqual(['A1', 'B1', 'C1', 'A2', 'B2', 'C2'])
    expect(tiles[0]).toMatchObject({ x: -200, y: -200, width: 180, height: 250 })
    expect(tiles[1]!.x).toBe(-200 + 170)
    expect(tiles.at(-1)!.x + 180).toBeGreaterThanOrEqual(200)
  })

  it('use one page for a small layer', () => {
    expect(templateTiles(square(0, 0, 40), { width: 180, height: 250 })).toHaveLength(1)
  })
})

// ------------------------------------------------------------------ roads, drawn hills, raised track

import {
  gradeCrossings,
  hillFromOutline,
  moveHill,
  onRoad,
  raisedTrack,
  roadLength,
  setRoad,
  setSupport,
} from '../src'

describe('a hill drawn by hand', () => {
  const outline: Point[] = [
    [0, 0],
    [400, 0],
    [400, 200],
    [0, 200],
  ]

  it('stacks the outline, each layer inside the one below', () => {
    const hill = hillFromOutline(outline, 4)
    expect(hill.layers).toHaveLength(4)
    expect(hill.made).toBeUndefined()
    expect(hill.layers[0]).toEqual(outline)
    for (let k = 1; k < 4; k++) {
      expect(hill.layers[k]).toHaveLength(4)
      for (const [x, y] of hill.layers[k]!) {
        expect(pointInOutline(x, y, hill.layers[k - 1]!)).toBe(true)
      }
      expect(areaOf(hill.layers[k]!)).toBeLessThan(areaOf(hill.layers[k - 1]!))
    }
  })

  it('draws in toward the middle of the area, not the average of the corners', () => {
    // Many points along one side would drag a plain average toward that side.
    const lopsided: Point[] = [
      [0, 0],
      ...Array.from({ length: 20 }, (_, i): Point => [20 * (i + 1), 0]),
      [400, 200],
      [0, 200],
    ]
    const top = hillFromOutline(lopsided, 2, 0.5).layers[1]!
    const ys = top.map((p) => p[1])
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(100, 6)
  })

  it('is a valid hill in a layout, keeps to the layer limit, and can be moved', () => {
    const doc = applyPatches(line(), setHill(line(), 'h1', hillFromOutline(outline, 99))).doc
    expect(doc.terrain!.hills.h1!.layers).toHaveLength(16)
    expect(validateLayout(doc).ok).toBe(true)
    const moved = moveHill(hillFromOutline(outline, 2), 10, -5)
    expect(moved.layers[0]![0]).toEqual([10, -5])
    expect(moveHill(makeHill(recipe), 10, -5).made).toMatchObject({ x: 610, y: -5 })
  })
})

describe('roads', () => {
  const across = {
    points: [
      [300, -200],
      [300, 200],
    ] as Point[],
    width: 40,
  }

  it('cross the track on the level once, however the road is drawn', () => {
    const graph = buildGraph(line().track, index)
    const found = gradeCrossings(graph, { rd1: across })
    expect(found).toHaveLength(1)
    expect(found[0]!.x).toBeCloseTo(300, 3)
    expect(found[0]!.y).toBeCloseTo(0, 3)
    expect(
      gradeCrossings(graph, {
        rd1: {
          ...across,
          points: [
            [300, 50],
            [300, 200],
          ],
        },
      }),
    ).toEqual([])
    expect(gradeCrossings(graph, {})).toEqual([])
  })

  it('pass under track that is raised', () => {
    const doc = line()
    for (const piece of Object.values(doc.track.pieces)) piece.z = [50, 50]
    expect(gradeCrossings(buildGraph(doc.track, index), { rd1: across })).toEqual([])
  })

  it('know their length and what is on them', () => {
    expect(roadLength(across)).toBe(400)
    expect(onRoad({ rd1: across }, 310, 0)).toBe(true)
    expect(onRoad({ rd1: across }, 330, 0)).toBe(false)
    expect(onRoad({ rd1: across }, 330, 0, 15)).toBe(true)
    expect(onRoad({ rd1: across }, 300, 260)).toBe(false)
  })

  it('are saved with the layout, within limits', () => {
    let doc = line()
    doc = applyPatches(doc, setRoad(doc, 'rd1', across)).doc
    expect(doc.scenery!.roads!.rd1).toEqual(across)
    expect(validateLayout(doc).ok).toBe(true)
    for (let i = 2; i <= SCENERY_LIMITS.roads + 5; i++) {
      doc = applyPatches(doc, setRoad(doc, `rd${i}`, across)).doc
    }
    expect(Object.keys(doc.scenery!.roads!)).toHaveLength(SCENERY_LIMITS.roads)
    expect(validateLayout(doc).ok).toBe(true)
    // A road needs two points, and a layout saved before roads existed still opens.
    const bad = {
      ...doc,
      scenery: { ...doc.scenery!, roads: { rd1: { points: [[0, 0]], width: 40 } } },
    }
    expect(validateLayout(bad).ok).toBe(false)
    expect(validateLayout({ ...doc, scenery: EMPTY_SCENERY }).ok).toBe(true)
    doc = applyPatches(doc, setRoad(doc, 'rd1', undefined)).doc
    expect(doc.scenery!.roads!.rd1).toBeUndefined()
  })
})

describe('raised track', () => {
  it('measures what is off the table', () => {
    const doc = line()
    expect(raisedTrack(buildGraph(doc.track, index))).toEqual({ length: 0, top: 0 })
    doc.track.pieces.p1!.z = [0, 20]
    doc.track.pieces.p2!.z = [20, 20]
    doc.track.pieces.p3!.z = [20, 0]
    const up = raisedTrack(buildGraph(doc.track, index))
    expect(up.top).toBe(20)
    // The two ramps count from where they clear the table; the level piece counts whole.
    expect(up.length).toBeGreaterThan(127 * 2.5)
    expect(up.length).toBeLessThan(127 * 3)
  })

  it('records what it stands on', () => {
    const doc = line()
    expect(setSupport(doc, 'foam')).toEqual([])
    const next = applyPatches(doc, setSupport(doc, 'piers')).doc
    expect(next.track.support).toBe('piers')
    expect(parseLayout(next).ok).toBe(true)
  })
})

describe('the grade crossing search', () => {
  it('gives up, and says so, instead of working through an enormous file', async () => {
    const { gradeCrossingsReport, MAX_GRADE_CROSSINGS } = await import('../src')
    const graph = buildGraph(line().track, index)
    // One road that zigzags across the track at every point it has, forty times over.
    const zigzag = Array.from({ length: SCENERY_LIMITS.roadPoints }, (_, i): Point => [
      20 + i * 30,
      i % 2 ? 60 : -60,
    ])
    const roads = Object.fromEntries(
      Array.from({ length: SCENERY_LIMITS.roads }, (_, i) => [
        `rd${i}`,
        { points: zigzag.map(([x, y]): Point => [x + i * 0.5, y]), width: 20 },
      ]),
    )
    const started = Date.now()
    const report = gradeCrossingsReport(graph, roads)
    expect(Date.now() - started).toBeLessThan(2000)
    expect(report.crossings.length).toBeLessThanOrEqual(MAX_GRADE_CROSSINGS)
    expect(report.complete).toBe(false)
    // A sensible layout is searched to the end.
    expect(gradeCrossingsReport(graph, { rd1: roads.rd0! }).complete).toBe(true)
    expect(gradeCrossingsReport(graph, { rd1: roads.rd0! }).crossings).toHaveLength(39)
  })
})

describe('the grade crossing search, with track stacked on one spot', () => {
  it('lists the crossing once and still stops inside its budget', async () => {
    const { gradeCrossingsReport } = await import('../src')
    // Many short pieces of track lying on top of each other, all crossed by every road.
    const doc = newLayout('stack', 'stack')
    for (let i = 0; i < 4000; i++) {
      doc.track.pieces[`p${i}`] = { part: 'test:S', x: 0, y: 0, rot: 0, z: [0, 0] }
    }
    const graph = buildGraph(doc.track, index)
    const road = {
      points: [
        [60, -50],
        [60, 50],
      ] as Point[],
      width: 20,
    }
    const one = gradeCrossingsReport(graph, { rd1: road })
    expect(one.crossings).toHaveLength(1)
    const roads = Object.fromEntries(
      Array.from({ length: SCENERY_LIMITS.roads }, (_, i) => [
        `rd${i}`,
        {
          points: Array.from({ length: SCENERY_LIMITS.roadPoints }, (_, k): Point => [
            10 + k * 2.5,
            k % 2 ? 50 : -50,
          ]),
          width: 20,
        },
      ]),
    )
    const started = Date.now()
    const many = gradeCrossingsReport(graph, roads)
    expect(Date.now() - started).toBeLessThan(3000)
    expect(many.complete).toBe(false)
  })
})
