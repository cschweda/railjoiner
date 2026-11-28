import { describe, expect, it } from 'vitest'
import {
  PartIndex,
  addFeeder,
  advance,
  applyPatches,
  attachPlacement,
  buildGraph,
  fitFlex,
  modelToMph,
  mphToModel,
  newLayout,
  parseLayout,
  pieceEndpoints,
  removePieces,
  setGap,
  solveCircuit,
  stepTrain,
  trainPositions,
  type Catalog,
  type Endpoint,
  type FlexRun,
  type LayoutDocument,
  type LocoSpec,
  type TrainState,
  type TurnoutStates,
} from '../src'
import { testCatalog } from './helpers'

// The test catalog with a power-routing left-hand turnout added.
const catalog: Catalog = {
  ...testCatalog,
  parts: [
    ...testCatalog.parts,
    {
      ...testCatalog.parts.find((p) => p.partNumber === 'TR')!,
      id: 'test:TL',
      partNumber: 'TL',
      name: 'turnout, left, power routing',
      geometry: {
        type: 'turnout',
        hand: 'left',
        length: 127,
        divergeRadius: 482.6,
        divergeAngle: 15,
      },
      powerRouting: 'routing',
    },
    {
      ...testCatalog.parts.find((p) => p.partNumber === 'S')!,
      id: 'test:B',
      partNumber: 'B',
      name: 'bumper',
      geometry: { type: 'bumper', length: 40 },
    },
  ],
}
const index = new PartIndex([catalog])

const loco: LocoSpec = {
  id: 'test',
  name: 'test diesel',
  length: 100,
  startVolts: 2,
  topSpeed: 90,
  idleAmps: 0.08,
  loadAmps: 0.2,
  gradeVolts: 0.5,
  carDrag: 0.1,
  response: 0.5,
  coast: 1,
}

type Step = { part: string; attach?: number; exit?: number; from?: string }

function lay(steps: Step[]): LayoutDocument {
  const doc = newLayout('lay_1', 'test')
  let cursor = { x: 0, y: 0, heading: 180, z: 0 }
  steps.forEach((step, i) => {
    const def = index.def(step.part)!
    if (step.from) {
      const [id, k] = step.from.split('.') as [string, string]
      cursor = pieceEndpoints(id, doc.track.pieces[id]!, index.def(doc.track.pieces[id]!.part)!)[
        Number(k)
      ]!
    }
    const placement = attachPlacement(step.part, def, step.attach ?? 0, cursor)
    doc.track.pieces[`p${i + 1}`] = placement
    const ends = pieceEndpoints(`p${i + 1}`, placement, def)
    if (ends.length > 1) cursor = ends[step.exit ?? 1]!
  })
  return doc
}

const circle = () => lay(Array.from({ length: 12 }, () => ({ part: 'test:C' })))
const fed = (doc: LayoutDocument, at = 'p1') => applyPatches(doc, addFeeder(doc, at)).doc
const circuitOf = (doc: LayoutDocument, turnouts: TurnoutStates = {}) => {
  const graph = buildGraph(doc.track, index)
  return { graph, circuit: solveCircuit(graph, doc.track.gaps, doc.wiring!, turnouts, index) }
}

describe('wiring in the document', () => {
  it('adds a pack with the first feeder and is strictly validated', () => {
    const doc = fed(circle())
    expect(doc.wiring).toEqual({
      packs: { packA: { part: 'generic:dc-12v' } },
      feeders: { fd1: { at: 'p1', source: 'packA', via: null, flip: false } },
      blocks: {},
      switches: {},
    })
    expect(parseLayout(doc).ok).toBe(true)
    expect(parseLayout({ ...doc, wiring: { ...doc.wiring, feeders: [] } }).ok).toBe(false)
    expect(fed(doc, 'p4').wiring!.feeders.fd2).toMatchObject({ at: 'p4', source: 'packA' })
  })

  it('loses a feeder when its piece is removed', () => {
    const doc = fed(circle(), 'p3')
    const next = applyPatches(doc, removePieces(doc, ['p3'])).doc
    expect(next.wiring!.feeders).toEqual({})
  })
})

describe('the circuit', () => {
  it('feeds a whole loop from one feeder, the same way round everywhere', () => {
    const { circuit, graph } = circuitOf(fed(circle()))
    for (const id of graph.items.keys())
      expect(circuit.supply(id, 0)).toEqual({ pack: 'packA', sign: 1 })
    expect(circuit.shorted.size).toBe(0)
    expect(circuit.blocks).toHaveLength(1)
  })

  it('leaves track beyond a pair of gaps dead until it has its own feeder', () => {
    let doc = fed(circle(), 'p1')
    const graph = buildGraph(doc.track, index)
    doc = applyPatches(doc, [
      ...setGap(doc, graph, 'p3.1', 'both'),
      ...setGap(doc, graph, 'p9.1', 'both'),
    ]).doc
    // The gap is recorded once, on the lower endpoint id of the joint.
    expect(Object.keys(doc.track.gaps).sort()).toEqual(['p10.0', 'p3.1'])
    const { circuit } = circuitOf(doc)
    expect(circuit.supply('p2', 0)).not.toBeNull()
    expect(circuit.supply('p6', 0)).toBeNull()
    expect(circuit.blocks).toHaveLength(2)
    expect(circuitOf(fed(doc, 'p6')).circuit.supply('p6', 0)).not.toBeNull()
  })

  it('keeps one rail common when only the other is gapped', () => {
    let doc = fed(circle())
    const graph = buildGraph(doc.track, index)
    doc = applyPatches(doc, [
      ...setGap(doc, graph, 'p3.1', 'a'),
      ...setGap(doc, graph, 'p9.1', 'a'),
    ]).doc
    const { circuit } = circuitOf(doc)
    // Rail b still runs right round; rail a of the far half has no feed, so it is dead.
    expect(circuit.net('p6.0', 'b')).toBe(circuit.net('p1.0', 'b'))
    expect(circuit.supply('p6', 0)).toBeNull()
  })

  it('shorts when a feeder is put on backwards', () => {
    const doc = fed(fed(circle(), 'p1'), 'p6')
    doc.wiring!.feeders.fd2!.flip = true
    expect(circuitOf(doc).circuit.shorted).toEqual(new Set(['packA']))
  })

  it('shorts on a reverse loop with no gaps, and not once it is gapped', () => {
    // A balloon: a turnout whose straight leg runs round and comes back in at its
    // diverging leg. The loop itself is a run of flex between the two.
    const doc = lay([{ part: 'test:S' }, { part: 'test:TR' }, { part: 'test:S' }])
    const graph = buildGraph(doc.track, index)
    doc.track.flex.loop = loopBetween(graph.endpoints.get('p3.1')!, graph.endpoints.get('p2.2')!)
    const wired = fed(doc)
    const { circuit, graph: g } = circuitOf(wired)
    expect(g.openEnds.map((e) => e.id)).toEqual(['p1.0'])
    expect(circuit.shorted).toEqual(new Set(['packA']))

    const gapped = applyPatches(wired, [
      ...setGap(wired, g, 'loop.0', 'both'),
      ...setGap(wired, g, 'loop.1', 'both'),
    ]).doc
    expect(circuitOf(gapped).circuit.shorted.size).toBe(0)
  })

  it('feeds only the route a power-routing turnout is set to', () => {
    const doc = fed(
      lay([
        { part: 'test:S' },
        { part: 'test:TL' },
        { part: 'test:S' },
        { part: 'test:S', from: 'p2.2' },
      ]),
    )
    const straight = circuitOf(doc, { p2: 'straight' }).circuit
    expect(straight.supply('p3', 0)).not.toBeNull()
    expect(straight.supply('p4', 0)).toBeNull()
    const diverge = circuitOf(doc, { p2: 'diverge' }).circuit
    expect(diverge.supply('p3', 0)).toBeNull()
    expect(diverge.supply('p4', 0)).not.toBeNull()
  })

  it('feeds both routes of an ordinary turnout', () => {
    const doc = fed(
      lay([
        { part: 'test:S' },
        { part: 'test:TR' },
        { part: 'test:S' },
        { part: 'test:S', from: 'p2.2' },
      ]),
    )
    const { circuit } = circuitOf(doc)
    expect(circuit.supply('p3', 0)).not.toBeNull()
    expect(circuit.supply('p4', 0)).not.toBeNull()
  })
})

/** A flex run from one open end round to another: the body of a balloon loop. */
function loopBetween(from: Endpoint, to: Endpoint): FlexRun {
  const fit = fitFlex(
    { x: from.x, y: from.y, rot: from.heading },
    { x: to.x, y: to.y, rot: to.heading + 180 },
    10,
  )
  if (!fit.ok) throw new Error('no loop fits')
  return {
    part: 'test:FX',
    x: from.x,
    y: from.y,
    rot: from.heading,
    segments: fit.segments,
    z: [0, 0],
  }
}

describe('moving along the track', () => {
  it('goes through joints and round a loop', () => {
    const graph = buildGraph(circle().track, index)
    const arc = (279.4 * 30 * Math.PI) / 180
    const moved = advance(graph, {}, { item: 'p1', path: 0, s: 10, dir: 1 }, arc * 12)
    expect(moved.stop).toBeNull()
    expect(moved.position.item).toBe('p1')
    expect(moved.position.s).toBeCloseTo(10, 6)
  })

  it('stops at an open end and at a bumper', () => {
    const doc = lay([{ part: 'test:S' }, { part: 'test:S' }, { part: 'test:B' }])
    const graph = buildGraph(doc.track, index)
    const forward = advance(graph, {}, { item: 'p1', path: 0, s: 0, dir: 1 }, 1000)
    expect(forward).toMatchObject({ stop: 'bumper', moved: 254 })
    const back = advance(graph, {}, { item: 'p2', path: 0, s: 50, dir: -1 }, 1000)
    expect(back).toMatchObject({ stop: 'end-of-track', moved: 177 })
  })

  it('takes the route a turnout is set to, and derails coming back against it', () => {
    const doc = lay([
      { part: 'test:S' },
      { part: 'test:TR' },
      { part: 'test:S' },
      { part: 'test:S', from: 'p2.2' },
    ])
    const graph = buildGraph(doc.track, index)
    const start = { item: 'p1', path: 0, s: 0, dir: 1 as const }
    expect(advance(graph, {}, start, 300).position.item).toBe('p3')
    expect(advance(graph, { p2: 'diverge' }, start, 300).position.item).toBe('p4')
    // From the diverging track back toward the points, with the turnout set straight.
    const back = { item: 'p4', path: 0, s: 100, dir: -1 as const }
    expect(advance(graph, { p2: 'straight' }, back, 300).stop).toBe('derailed')
    expect(advance(graph, { p2: 'diverge' }, back, 300).position.item).toBe('p1')
  })

  it('places the cars behind the locomotive', () => {
    const graph = buildGraph(
      lay(Array.from({ length: 6 }, () => ({ part: 'test:S' }))).track,
      index,
    )
    const head = { item: 'p5', path: 0, s: 100, dir: 1 as const }
    const places = trainPositions(graph, {}, head, [100, 80, 80], 4)
    expect(places.map((p) => p.item)).toEqual(['p5', 'p4', 'p3'])
    expect(places[0]!.s).toBeCloseTo(50, 9)
    // Each car's middle is half the one ahead, a 4 mm gap and half itself further back.
    expect(places[1]!.s).toBeCloseTo(127 + 50 - (50 + 4 + 40), 9)
    expect(places[2]!.s).toBeCloseTo(127 + 83 - (40 + 4 + 40), 9)
  })
})

describe('the train', () => {
  const graph = buildGraph(circle().track, index)
  const start: TrainState = {
    head: { item: 'p1', path: 0, s: 10, dir: 1 },
    speed: 0,
    stopped: null,
  }
  const run = (train: TrainState, volts: number, seconds: number, g = graph, cars = 0) => {
    let state = train
    let last = stepTrain(state, { graph: g, turnouts: {}, volts: () => volts }, loco, cars, 1 / 120)
    for (let i = 0; i < seconds * 120; i++) {
      last = stepTrain(state, { graph: g, turnouts: {}, volts: () => volts }, loco, cars, 1 / 120)
      state = last.train
    }
    return last
  }

  it('converts scale speed both ways', () => {
    expect(modelToMph(mphToModel(60))).toBeCloseTo(60, 9)
    expect(mphToModel(60)).toBeCloseTo(167.64, 2)
  })

  it('does not move below its starting voltage', () => {
    expect(run(start, 1.5, 3).train.speed).toBe(0)
  })

  it('settles at top speed on 12 volts, and draws current', () => {
    const result = run(start, 12, 6)
    expect(modelToMph(result.train.speed)).toBeCloseTo(90, 0)
    expect(result.amps).toBeCloseTo(0.28, 2)
  })

  it('runs the other way when the polarity is reversed', () => {
    expect(run(start, -8, 4).train.speed).toBeLessThan(0)
    expect(run(start, 8, 4).train.speed).toBeGreaterThan(0)
  })

  it('coasts to a stop on dead track', () => {
    const moving = run(start, 12, 6).train
    expect(run(moving, 0, 0.3).train.speed).toBeGreaterThan(0)
    expect(run(moving, 0, 12).train.speed).toBe(0)
    expect(run(moving, 0, 12).amps).toBe(0)
  })

  it('slows on a grade and stalls with a heavy train on a steep one', () => {
    const doc = lay(Array.from({ length: 40 }, () => ({ part: 'test:S' })))
    // A steady 3% climb.
    Object.values(doc.track.pieces).forEach((p, i) => (p.z = [i * 3.81, (i + 1) * 3.81]))
    const hill = buildGraph(doc.track, index)
    const flat = run(start, 6, 5).train.speed
    const climbing = run({ ...start, head: { item: 'p1', path: 0, s: 1, dir: 1 } }, 6, 3, hill)
      .train.speed
    expect(climbing).toBeGreaterThan(0)
    expect(climbing).toBeLessThan(flat)
    const heavy = run({ ...start, head: { item: 'p1', path: 0, s: 1, dir: 1 } }, 6, 3, hill, 30)
    expect(heavy.train.speed).toBe(0)
  })

  it('stops for good at the end of the track and says why', () => {
    const doc = lay([{ part: 'test:S' }, { part: 'test:S' }])
    const short = buildGraph(doc.track, index)
    let state: TrainState = { head: { item: 'p1', path: 0, s: 0, dir: 1 }, speed: 0, stopped: null }
    const events: (string | null)[] = []
    for (let i = 0; i < 120 * 20 && !state.stopped; i++) {
      const step = stepTrain(
        state,
        { graph: short, turnouts: {}, volts: () => 12 },
        loco,
        0,
        1 / 120,
      )
      state = step.train
      if (step.event) events.push(step.event)
    }
    expect(state).toMatchObject({ stopped: 'end-of-track', speed: 0 })
    expect(events).toEqual(['end-of-track'])
  })
})
