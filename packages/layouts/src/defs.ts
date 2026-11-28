import {
  atlasOval,
  atlasOvalWithSiding,
  katoOval,
  katoOvalWithSiding,
  type PlanStep,
} from '@railjoiner/catalogs'
import type { Point, StyleId, TrackGraph } from '@railjoiner/engine'

/**
 * The premade layouts, written as the steps that lay them. `generate.test.ts` turns each
 * into a layout document in `data/` and checks that it closes and passes every layout check.
 *
 * Bundled layouts are original designs or a plain oval. Published track plans are not copied.
 */

export type Shape = 'table' | 'L' | 'shelf' | 'U'

export interface PremadeDef {
  id: string
  name: string
  shape: Shape
  catalog: string
  difficulty: 'first layout' | 'some experience'
  trains: number
  description: string
  steps: PlanStep[]
  /** Joints expected to rely on join slack. Zero unless the geometry is known to need it. */
  slackJoints?: number
  /** The benchwork under it, when it is not the default open grid table sized to the track. */
  table?: { type: StyleId; minWidth?: number; minDepth?: number }
  /** A tabletop outline other than the rectangle around the track, given the laid track. */
  outline?: (graph: TrackGraph, margin: number) => Point[]
}

const repeat = (n: number, step: PlanStep): PlanStep[] => Array.from({ length: n }, () => step)
const IN = 25.4

/** Two ovals, one inside the other, each a loop of its own. */
function doubleTrack(
  straight: string,
  straights: number,
  outer: string,
  inner: string,
  curvesPerEnd: number,
  spacing: number,
): PlanStep[] {
  const oval = (curve: string): PlanStep[] => [
    ...repeat(straights, { part: straight }),
    ...repeat(curvesPerEnd, { part: curve }),
    ...repeat(straights, { part: straight }),
    ...repeat(curvesPerEnd, { part: curve }),
  ]
  const [first, ...rest] = oval(inner) as [PlanStep, ...PlanStep[]]
  // The outer oval starts at the origin running west and bends right, which is up the
  // screen. The inner one starts beside it, one track spacing inside.
  return [...oval(outer), { ...first, at: { x: 0, y: -spacing, heading: 180 } }, ...rest]
}

/**
 * Atlas Code 80: a loop round an L. Five right-hand quarter turns of 11 in radius and one
 * left-hand quarter turn of 19 in radius; with those two radii the straights come out as
 * whole 5 in sections and the loop closes exactly.
 */
function atlasL(): PlanStep[] {
  const s = { part: 'atlas-c80:2501' }
  const right = repeat(3, { part: 'atlas-c80:2520' })
  const left = repeat(6, { part: 'atlas-c80:2526', attach: 1, exit: 0 })
  // Start running east, so the long straight is along the top and the cut-away corner of
  // the L comes out at the lower right.
  return [
    { ...s, at: { x: 0, y: 0, heading: 0 } },
    ...repeat(9, s),
    ...right,
    ...right,
    ...repeat(2, s),
    ...left,
    ...right,
    ...repeat(2, s),
    ...right,
    ...repeat(6, s),
    ...right,
  ]
}

/** The L tabletop for `atlasL`: the rectangle round the track with the lower right cut away. */
function atlasLOutline(graph: TrackGraph, margin: number): Point[] {
  const ends = [...graph.endpoints.values()]
  const minX = Math.min(...ends.map((e) => e.x)) - margin
  const minY = Math.min(...ends.map((e) => e.y)) - margin
  const maxX = Math.max(...ends.map((e) => e.x)) + margin
  const maxY = Math.max(...ends.map((e) => e.y)) + margin
  // The left-hand turn is pieces 19 to 24: a quarter circle from the inner straight round to
  // the inner upright, bulging into the corner that is cut away. The cut's corner sits a
  // margin outside the middle of that arc, so the whole turn stays on the table.
  const from = graph.endpoints.get('p19.1')!
  const to = graph.endpoints.get('p24.0')!
  const radius = from.x - to.x
  const innerX = from.x - radius * Math.SQRT1_2 + margin
  const innerY = from.y + radius * (1 - Math.SQRT1_2) + margin
  return [
    [minX, minY],
    [maxX, minY],
    [maxX, innerY],
    [innerX, innerY],
    [innerX, maxY],
    [minX, maxY],
  ]
}

// ------------------------------------------------------------------ pieces by name

const A = {
  s: { part: 'atlas-c80:2501' },
  s25: { part: 'atlas-c80:2509-2.5' },
  s125: { part: 'atlas-c80:2509-1.25' },
  s06: { part: 'atlas-c80:2509-0.625' },
  curve: { part: 'atlas-c80:2520' },
  /** A 19 in radius section bending back the other way, to bring a diverging track parallel. */
  back: { part: 'atlas-c80:2526', attach: 1, exit: 0 },
  right: { part: 'atlas-c80:2701' },
  left: { part: 'atlas-c80:2700' },
  bumper: { part: 'atlas-c80:2536' },
} satisfies Record<string, PlanStep>

const K = {
  s248: { part: 'kato-unitrack:20-000' },
  s124: { part: 'kato-unitrack:20-020' },
  s62: { part: 'kato-unitrack:20-040' },
  curve: { part: 'kato-unitrack:20-110' },
  back: { part: 'kato-unitrack:20-150', attach: 1, exit: 0 },
  right: { part: 'kato-unitrack:20-203' },
  left: { part: 'kato-unitrack:20-202' },
  bumper: { part: 'kato-unitrack:20-048' },
} satisfies Record<string, PlanStep>

/** Atlas: an oval whose first straight is a turnout, with a spur inside the loop. */
function atlasOvalWithSpur(): PlanStep[] {
  return [
    A.right,
    ...repeat(3, A.s),
    ...repeat(6, A.curve),
    ...repeat(4, A.s),
    ...repeat(6, A.curve),
    { ...A.back, from: 'p1.2' },
    A.s,
    A.bumper,
  ]
}

/** Kato: a longer oval with a spur on a #6 turnout. */
function katoOvalWithSpur(): PlanStep[] {
  return [
    K.right,
    K.s248,
    K.s248,
    K.s62,
    ...repeat(4, K.curve),
    ...repeat(3, K.s248),
    ...repeat(4, K.curve),
    { ...K.back, from: 'p1.2' },
    K.s248,
    K.bumper,
  ]
}

/**
 * Atlas: the oval with a passing siding, plus a two-track yard inside the lower straight.
 * The yard is a ladder: the second turnout sits on the first one's diverging leg.
 */
function atlasDoorWithYard(): PlanStep[] {
  const siding = atlasOvalWithSiding()
  // The lower straight starts at step 15. Its first 5 in section becomes the yard turnout.
  const steps = siding.map((step, i) => (i === 14 ? A.right : step))
  return [
    ...steps,
    { ...A.right, from: 'p15.2' },
    A.back,
    A.s,
    A.bumper,
    { ...A.back, from: `p${steps.length + 1}.2` },
    A.back,
    A.s,
    A.bumper,
  ]
}

/** Atlas: the L loop with a spur off its long straight. */
function atlasLWithSpur(): PlanStep[] {
  const [first, ...rest] = atlasL() as [PlanStep, ...PlanStep[]]
  return [{ ...A.right, at: first.at }, ...rest, { ...A.back, from: 'p1.2' }, A.s, A.s, A.bumper]
}

/** A shelf: a straight main with a bumper at each end and one spur. */
function atlasShelfSpur(): PlanStep[] {
  return [
    ...repeat(3, A.s),
    A.right,
    ...repeat(4, A.s),
    A.bumper,
    { ...A.bumper, from: 'p1.0' },
    { ...A.back, from: 'p4.2' },
    A.s,
    A.s,
    A.bumper,
  ]
}

function katoShelfSpur(): PlanStep[] {
  return [
    K.s248,
    K.right,
    K.s248,
    K.s248,
    K.s124,
    K.bumper,
    { ...K.bumper, from: 'p1.0' },
    { ...K.back, from: 'p2.2' },
    K.s248,
    K.bumper,
  ]
}

/** A shelf with a runaround: a loop beside the main so an engine can get round its train. */
function atlasShelfRunaround(): PlanStep[] {
  return [
    A.s,
    A.s,
    A.right,
    ...repeat(4, A.s),
    A.s25,
    A.s06,
    { ...A.left, attach: 1, exit: 0 },
    A.s,
    A.s,
    A.bumper,
    { ...A.bumper, from: 'p1.0' },
    // The loop, stepping out through fitters as the oval's passing siding does.
    { ...A.s25, from: 'p3.2' },
    A.s125,
    A.s06,
    A.back,
    A.s,
    A.back,
    A.s06,
    A.s125,
    A.s25,
  ]
}

function katoShelfRunaround(): PlanStep[] {
  return [
    K.s248,
    K.right,
    K.s248,
    K.s248,
    K.s124,
    { ...K.left, attach: 1, exit: 0 },
    K.s248,
    K.bumper,
    { ...K.bumper, from: 'p1.0' },
    { ...K.back, from: 'p2.2' },
    K.s248,
    K.back,
  ]
}

/** A switching puzzle: a lead and three tracks off a ladder, to sort cars between. */
function atlasSwitchingPuzzle(): PlanStep[] {
  return [
    ...repeat(3, A.s),
    A.right,
    ...repeat(4, A.s),
    A.bumper,
    { ...A.bumper, from: 'p1.0' },
    // The ladder: a second turnout on the first one's diverging leg.
    { ...A.right, from: 'p4.2' },
    A.back,
    ...repeat(2, A.s),
    A.bumper,
    { ...A.back, from: 'p11.2' },
    A.back,
    A.s,
    A.bumper,
  ]
}

const SHELF = { type: 'shelf', minDepth: 12 * IN } as const

export const PREMADE: PremadeDef[] = [
  {
    id: 'atlas-basic-oval',
    name: 'basic oval',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'first layout',
    trains: 1,
    description: 'One loop of 11 in radius curves. The place to start.',
    steps: atlasOval(),
  },
  {
    id: 'kato-basic-oval',
    name: 'basic oval',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'first layout',
    trains: 1,
    description: 'One loop of 282 mm radius curves. The place to start.',
    steps: katoOval(),
  },
  {
    id: 'kato-oval-passing-siding',
    name: 'oval with passing siding',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'first layout',
    trains: 2,
    description:
      'An oval with a siding on #6 turnouts, so one train can wait while another passes.',
    steps: katoOvalWithSiding(),
    slackJoints: 1,
  },
  {
    id: 'atlas-double-track-main',
    name: 'double-track main',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'first layout',
    trains: 2,
    description: 'Two ovals side by side, 11 in and 9 3/4 in radius, for two trains at once.',
    steps: doubleTrack('atlas-c80:2501', 4, 'atlas-c80:2520', 'atlas-c80:2510', 6, 1.25 * IN),
  },
  {
    id: 'kato-double-track-main',
    name: 'double-track main',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'first layout',
    trains: 2,
    description: 'Two ovals side by side, 315 and 282 mm radius, for two trains at once.',
    steps: doubleTrack(
      'kato-unitrack:20-000',
      2,
      'kato-unitrack:20-120',
      'kato-unitrack:20-110',
      4,
      33,
    ),
  },
  {
    id: 'atlas-oval-passing-siding',
    name: 'oval with passing siding',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'first layout',
    trains: 2,
    description:
      'An oval with a siding on #4 turnouts, so one train can wait while another passes. The siding uses fitter straights from the 2509 assortment.',
    steps: atlasOvalWithSiding(),
    slackJoints: 1,
  },
  {
    id: 'atlas-oval-spur',
    name: 'oval with spur',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'first layout',
    trains: 1,
    description: 'An oval with one spur inside the loop, somewhere to leave a few cars.',
    steps: atlasOvalWithSpur(),
  },
  {
    id: 'kato-oval-spur',
    name: 'oval with spur',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'first layout',
    trains: 1,
    description: 'An oval with one spur inside the loop, somewhere to leave a few cars.',
    steps: katoOvalWithSpur(),
  },
  {
    id: 'atlas-door-yard',
    name: 'door layout with yard',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 2,
    description:
      'An oval with a passing siding and a two-track yard, on a 36 × 80 in hollow-core door with room left for scenery.',
    steps: atlasDoorWithYard(),
    slackJoints: 1,
    table: { type: 'door', minWidth: 80 * IN, minDepth: 36 * IN },
  },
  {
    id: 'atlas-l-continuous-loop',
    name: 'L, continuous loop',
    shape: 'L',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 1,
    description: 'A loop that turns a corner, for an L-shaped table against two walls.',
    steps: atlasL(),
    outline: atlasLOutline,
  },
  {
    id: 'atlas-l-loop-spur',
    name: 'L, loop with spur',
    shape: 'L',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 1,
    description: 'The L-shaped loop with a spur off its long straight.',
    steps: atlasLWithSpur(),
    outline: atlasLOutline,
  },
  {
    id: 'atlas-shelf-spur',
    name: 'shelf, one spur',
    shape: 'shelf',
    catalog: 'atlas-c80',
    difficulty: 'first layout',
    trains: 1,
    description:
      'A straight run along a wall with one spur. The smallest layout that gives an engine something to do.',
    steps: atlasShelfSpur(),
    table: SHELF,
  },
  {
    id: 'kato-shelf-spur',
    name: 'shelf, one spur',
    shape: 'shelf',
    catalog: 'kato-unitrack',
    difficulty: 'first layout',
    trains: 1,
    description:
      'A straight run along a wall with one spur. The smallest layout that gives an engine something to do.',
    steps: katoShelfSpur(),
    table: SHELF,
  },
  {
    id: 'atlas-shelf-runaround',
    name: 'shelf, runaround',
    shape: 'shelf',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 1,
    description:
      'A shelf with a loop beside the main, so an engine can run round its train and push it back.',
    steps: atlasShelfRunaround(),
    slackJoints: 1,
    table: SHELF,
  },
  {
    id: 'kato-shelf-runaround',
    name: 'shelf, runaround',
    shape: 'shelf',
    catalog: 'kato-unitrack',
    difficulty: 'some experience',
    trains: 1,
    description:
      'A shelf with a loop beside the main, so an engine can run round its train and push it back.',
    steps: katoShelfRunaround(),
    slackJoints: 1,
    table: SHELF,
  },
  {
    id: 'atlas-switching-puzzle',
    name: 'switching puzzle',
    shape: 'shelf',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 1,
    description:
      'A lead and three tracks off a ladder. Sort the cars into a set order in as few moves as you can.',
    steps: atlasSwitchingPuzzle(),
    table: SHELF,
  },
]
