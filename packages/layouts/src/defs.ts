import { atlasOval, katoOval, katoOvalWithSiding, type PlanStep } from '@railjoiner/catalogs'
import type { Point, TrackGraph } from '@railjoiner/engine'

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
]
