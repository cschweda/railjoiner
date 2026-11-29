import {
  atlasOval,
  atlasOvalWithSiding,
  katoOval,
  katoOvalWithSiding,
  type PlanStep,
} from '@railjoiner/catalogs'
import type { Bounds, Point, Rules, StyleId, TrackGraph } from '@railjoiner/engine'
import { lOutline, uOutline } from './outline'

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
  outline?: (graph: TrackGraph, margin: number, bounds: Bounds) => Point[]
  /** True for a line with two ends and no loop. Shelf layouts are taken to be this already. */
  pointToPoint?: boolean
  /** Clear table between the track and the edge, when the usual 2 1/2 in will not fit. */
  margin?: number
  /** Flex runs laid after the pieces, each from one open end to another. Named f1, f2, ... */
  flex?: { from: string; to: string }[]
  /** Even grades, applied in order: from one endpoint to another along the shorter way. */
  ramps?: { from: string; to: string; z: [number, number] }[]
  /** A height for every piece, for a layout that is raised all the way round. */
  level?: number
  /** What holds raised track up. */
  support?: 'piers'
  /** Joints insulated in both rails, named by an endpoint on one side. */
  gaps?: string[]
  /** Feeders beyond the one at the first piece. `via` names a block switch. */
  feeders?: { at: string; flip?: boolean; via?: string; source?: 'packA' | 'packB' }[]
  /** Block and reversing switches the feeders name. */
  switches?: Record<string, { name: string; kind: 'block' | 'reverse' }>
  /** How many trains it comes with, each at its own feeder. Default one. */
  roster?: number
  /** Limits that differ from the defaults, such as the clearance a maker's piers give. */
  rules?: Partial<Rules>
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
  half: { part: 'atlas-c80:2521' },
  c975: { part: 'atlas-c80:2510' },
  h975: { part: 'atlas-c80:2511' },
  c19: { part: 'atlas-c80:2526' },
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
  s186: { part: 'kato-unitrack:20-010' },
  c249: { part: 'kato-unitrack:20-100' },
  c216: { part: 'kato-unitrack:20-170' },
  s64: { part: 'kato-unitrack:20-030' },
  s45: { part: 'kato-unitrack:20-091' },
  c315: { part: 'kato-unitrack:20-120' },
  x90: { part: 'kato-unitrack:20-320' },
  crossover: { part: 'kato-unitrack:20-210' },
  curve: { part: 'kato-unitrack:20-110' },
  back: { part: 'kato-unitrack:20-150', attach: 1, exit: 0 },
  right: { part: 'kato-unitrack:20-203' },
  left: { part: 'kato-unitrack:20-202' },
  right4: { part: 'kato-unitrack:20-221' },
  left4: { part: 'kato-unitrack:20-220' },
  c481: { part: 'kato-unitrack:20-160' },
  back4: { part: 'kato-unitrack:20-160', attach: 1, exit: 0 },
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

// ------------------------------------------------------------------ the later twelve

/** The same piece, bending left instead of right. */
const left = (step: PlanStep): PlanStep => ({ ...step, attach: 1, exit: 0 })

/** The height of an Atlas bridge pier, 1 11/16 in: what one track clears another by. */
const PIER = 1.6875 * IN

/**
 * A turning loop at the end of two tracks 1 1/4 in apart: 60 degrees out on 9 3/4 in radius,
 * 300 degrees round on 11 in, 60 degrees back in. It closes exactly, because the difference
 * between the two radii is the track spacing.
 */
const balloon = (): PlanStep[] => [
  ...repeat(2, left(A.c975)),
  ...repeat(10, A.curve),
  ...repeat(2, left(A.c975)),
]

/** A dogbone: two tracks side by side with a turning loop at each end. One long loop. */
function atlasDogbone(): PlanStep[] {
  return [...repeat(6, A.s), ...balloon(), ...repeat(6, A.s), ...balloon()]
}

/** The dogbone bent round one corner. The corner is 11 in radius outside, 9 3/4 in inside. */
function atlasLDogbone(): PlanStep[] {
  return [
    ...repeat(4, A.s),
    ...repeat(3, A.curve),
    ...repeat(3, A.s),
    ...balloon(),
    ...repeat(3, A.s),
    ...repeat(3, left(A.c975)),
    ...repeat(4, A.s),
    ...balloon(),
  ]
}

/** The dogbone bent round two corners. */
function atlasUDogbone(): PlanStep[] {
  return [
    ...repeat(4, A.s),
    ...repeat(3, A.curve),
    ...repeat(8, A.s),
    ...repeat(3, A.curve),
    ...repeat(4, A.s),
    ...balloon(),
    ...repeat(4, A.s),
    ...repeat(3, left(A.c975)),
    ...repeat(8, A.s),
    ...repeat(3, left(A.c975)),
    ...repeat(4, A.s),
    ...balloon(),
  ]
}

/** Two towns joined by a line round one corner, each with a spur. No loop: out and back. */
function atlasLTwoTowns(): PlanStep[] {
  return [
    A.s,
    A.s,
    A.right, // p3
    ...repeat(3, A.s),
    ...repeat(6, A.c19),
    ...repeat(3, A.s),
    A.right, // p16
    A.s,
    A.s,
    A.bumper,
    { ...A.bumper, from: 'p1.0' },
    { ...A.back, from: 'p3.2' },
    A.s,
    A.s,
    A.bumper,
    { ...A.back, from: 'p16.2' },
    A.s,
    A.bumper,
  ]
}

/** Two towns joined by a line round two corners. */
function atlasUPointToPoint(): PlanStep[] {
  return [
    A.s,
    A.s,
    A.right, // p3
    ...repeat(3, A.s),
    ...repeat(6, A.c19),
    ...repeat(6, A.s),
    ...repeat(6, A.c19),
    ...repeat(3, A.s),
    A.right, // p28
    A.s,
    A.s,
    A.bumper,
    { ...A.bumper, from: 'p1.0' },
    { ...A.back, from: 'p3.2' },
    A.s,
    A.s,
    A.bumper,
    { ...A.back, from: 'p28.2' },
    A.s,
    A.bumper,
  ]
}

/** An oval on one arm of an L, with a lead round the corner to a three-track yard on the other. */
function atlasLLoopAndYard(): PlanStep[] {
  return [
    { ...A.s, at: { x: 0, y: 0, heading: 0 } },
    A.s,
    A.s,
    A.left, // p4: the lead leaves the outside of the oval here
    ...repeat(6, A.curve),
    ...repeat(4, A.s),
    ...repeat(6, A.curve),
    { ...A.c19, from: 'p4.2' },
    A.s,
    ...repeat(3, A.curve),
    A.s,
    A.right, // p27: the yard ladder
    A.s,
    A.s,
    A.bumper,
    { ...A.right, from: 'p27.2' }, // p31
    A.back,
    A.s,
    A.bumper,
    { ...A.back, from: 'p31.2' },
    A.back,
    A.s,
    A.bumper,
  ]
}

/**
 * An oval with a track cut across it from one side to the other, so that a train which takes
 * it comes back onto the oval facing the other way. The cut-off is flex, insulated at both
 * ends, with a feeder of its own.
 */
function atlasReversingLoop(): PlanStep[] {
  return [
    { ...A.right, at: { x: 0, y: 0, heading: 0 } }, // p1
    ...repeat(7, A.s),
    ...repeat(6, A.curve),
    A.right, // p15
    ...repeat(7, A.s),
    ...repeat(6, A.curve),
  ]
}

/** A lobe of a figure 8: 135 degrees, a short straight, 135 degrees. */
const lobe = (curve: PlanStep, half: PlanStep, turn: (s: PlanStep) => PlanStep): PlanStep[] => [
  ...repeat(4, turn(curve)),
  turn(half),
  A.s125,
  turn(half),
  ...repeat(4, turn(curve)),
]

/**
 * A figure 8 where one track climbs over the other on piers. The two straights cross in the
 * middle of a 5 in section, not at a joint, and the upper one is level there.
 */
function atlasFigure8Over(): PlanStep[] {
  const through = [A.s, A.s25, A.s, A.s125, A.s, A.s]
  return [
    { ...A.s, at: { x: 0, y: 0, heading: 315 } },
    ...through.slice(1),
    ...lobe(A.curve, A.half, (s) => s),
    ...through, // p18 to p23; p20 is the one over the crossing
    ...lobe(A.curve, A.half, left),
  ]
}

/**
 * Twice around: the track circles the table, crosses over itself, circles again inside the
 * first lap and comes back to where it started. One train, a long run in a small space.
 */
function atlasTwiceAround(): PlanStep[] {
  const through = [A.s06, A.s, A.s25, A.s, A.s06]
  const b = 79.375 * Math.SQRT1_2
  return [
    { ...A.s06, at: { x: -b, y: -b, heading: 45 } },
    ...through.slice(1), // p2 is the one under the crossing
    ...lobe(A.c975, A.h975, (s) => s),
    ...through, // p17 to p21; p20 is the one over the crossing
    ...repeat(4, A.curve),
    A.half,
    ...repeat(3, A.s),
    ...repeat(3, A.curve),
    ...repeat(4, A.s),
    ...repeat(3, A.curve), // p37 to p39
    ...repeat(3, A.s),
    A.half,
    ...repeat(4, A.curve),
  ]
}

/** Kato: a figure 8 through the 90 degree crossing. Each lobe has a 45.5 mm straight at its far point. */
function katoFigure8(): PlanStep[] {
  const arm = [K.s124, K.s64, K.s64]
  const lobeOf = (turn: (s: PlanStep) => PlanStep): PlanStep[] => [
    ...repeat(3, turn(K.curve)),
    K.s45,
    ...repeat(3, turn(K.curve)),
  ]
  return [
    { ...K.s124, at: { x: 0, y: 0, heading: 315 } },
    K.s64,
    K.s64,
    K.x90, // p4
    K.s64,
    K.s64,
    K.s124,
    ...lobeOf((s) => s),
    ...arm, // arrives at the crossing's other track
    { ...K.s64, from: 'p4.2' },
    K.s64,
    K.s124,
    ...lobeOf(left),
  ]
}

/** Kato: the double-track main with a double crossover in one straight. */
function katoDoubleCrossover(): PlanStep[] {
  return [
    K.crossover, // p1
    K.s186,
    ...repeat(4, K.c315),
    K.s248,
    K.s248,
    ...repeat(4, K.c315),
    { ...K.s186, from: 'p1.3' },
    ...repeat(4, K.curve),
    K.s248,
    K.s248,
    ...repeat(4, K.curve),
  ]
}

/**
 * 4 x 8 ft: the twice-around stretched to fill the sheet, with a three-track yard beside it.
 * The yard leaves the main line by a turnout at the top of the level side, so nothing is
 * switched on a grade.
 */
function atlasSheetTwiceAround(): PlanStep[] {
  const b = 349.25 * Math.SQRT1_2
  return [
    { ...A.s, at: { x: -b, y: -b, heading: 45 } },
    A.s,
    A.s125,
    A.s, // p4: under the crossing
    A.s25,
    A.s,
    A.s06,
    ...lobe(A.c975, A.h975, (s) => s), // p8 to p18
    A.s06,
    A.s,
    A.s25,
    A.s, // p22: over the crossing
    A.s125,
    A.s,
    A.s,
    ...repeat(4, A.curve),
    A.half,
    ...repeat(4, A.s), // p31 to p34, coming down
    ...repeat(3, A.curve), // p35 to p37
    ...repeat(7, A.s),
    ...repeat(3, A.curve),
    ...repeat(3, A.s), // p48 to p50
    { ...A.right, attach: 1, exit: 0 }, // p51: the yard lead trails off here
    A.half,
    ...repeat(4, A.curve),
    // The yard: three tracks beside the main line, running down the sheet.
    { ...A.back, from: 'p51.2' }, // p57
    A.right, // p58
    A.s,
    A.s,
    A.s25,
    A.bumper,
    { ...A.right, from: 'p58.2' }, // p63
    A.back,
    A.s25,
    A.bumper,
    { ...A.back, from: 'p63.2' },
    A.back,
    A.bumper,
  ]
}

/**
 * 4 x 8 ft: the twice-around with its yard, and a passing siding inside the long bottom
 * straight, where the track is level. The siding steps out through fitters as the oval's does.
 */
function atlasSheetTwiceAroundSiding(): PlanStep[] {
  const b = 349.25 * Math.SQRT1_2
  return [
    { ...A.s, at: { x: -b, y: -b, heading: 45 } },
    A.s,
    A.s125,
    A.s, // p4: under the crossing
    A.s25,
    A.s,
    A.s06,
    ...lobe(A.c975, A.h975, (s) => s), // p8 to p18
    A.s06,
    A.s,
    A.s25,
    A.s, // p22: over the crossing
    A.s125,
    A.s,
    A.s,
    ...repeat(4, A.curve),
    A.half,
    ...repeat(4, A.s),
    ...repeat(3, A.curve), // p35 to p37: level from here on
    A.right, // p38: the siding leaves the main line
    ...repeat(4, A.s),
    A.s25,
    A.s06,
    { ...A.left, attach: 1, exit: 0 }, // p45: and comes back
    A.s125,
    A.s06,
    ...repeat(3, A.curve),
    ...repeat(3, A.s),
    { ...A.right, attach: 1, exit: 0 }, // p54: the yard lead trails off here
    A.half,
    ...repeat(4, A.curve),
    // The yard: three tracks beside the main line.
    { ...A.back, from: 'p54.2' }, // p60
    A.right, // p61
    A.s,
    A.s,
    A.s25,
    A.bumper,
    { ...A.right, from: 'p61.2' }, // p66
    A.back,
    A.s25,
    A.bumper,
    { ...A.back, from: 'p66.2' },
    A.back,
    A.bumper,
    // The passing siding.
    { ...A.s25, from: 'p38.2' },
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

/**
 * A double-track main round the edge of a board, with a three-track yard and an industry spur
 * inside it. The corners are 11 in radius outside and 9 3/4 in inside. `across` is the number
 * of 5 in sections in each long side, `up` in each short side, and `yard` how many sections
 * long the yard tracks are. Made for a 4 x 8 ft sheet first, then for other boards.
 */
function atlasDoubleTrackYard(
  across: number,
  up: number,
  yard: number,
  /** When given, the far side gets a second three-track yard this long, not one spur. */
  secondYard?: number,
): PlanStep[] {
  const lap = (curve: PlanStep, bottom: PlanStep[], top: PlanStep[]): PlanStep[] => [
    ...bottom,
    ...repeat(3, curve),
    ...repeat(up, A.s),
    ...repeat(3, curve),
    ...top,
    ...repeat(3, curve),
    ...repeat(up, A.s),
    ...repeat(3, curve),
  ]
  const outer = lap(A.curve, repeat(across, A.s), repeat(across, A.s))
  const [first, ...inner] = lap(
    A.c975,
    [A.right, ...repeat(across - 1, A.s)], // the yard throat
    secondYard === undefined
      ? [...repeat(across - 4, A.s), A.right, ...repeat(3, A.s)] // the industry spur
      : [A.right, ...repeat(across - 1, A.s)], // the second yard's throat
  ) as [PlanStep, ...PlanStep[]]
  // Pieces are numbered in the order they are laid.
  const throat = outer.length + 1
  const spur = throat + across + 3 + up + 3 + (secondYard === undefined ? across - 4 : 0)
  const laid = outer.length + inner.length + 1
  /** A three-track ladder off a turnout's diverging leg; `at` is the number of its first piece. */
  const ladderFrom = (turnout: number, at: number, length: number): PlanStep[] => {
    const second = at + 1 + 1 + length + 1
    return [
      { ...A.right, from: `p${turnout}.2` },
      A.back,
      ...repeat(length, A.s),
      A.bumper,
      { ...A.right, from: `p${at}.2` },
      A.back,
      A.back,
      ...repeat(length, A.s),
      A.bumper,
      { ...A.back, from: `p${second}.2` },
      A.back,
      A.back,
      ...repeat(Math.max(0, length - 1), A.s),
      A.bumper,
    ]
  }
  const first1 = ladderFrom(throat, laid + 1, yard)
  return [
    ...outer,
    { ...first, at: { x: 0, y: -1.25 * IN, heading: 180 } },
    ...inner,
    ...first1,
    ...(secondYard === undefined
      ? [{ ...A.back, from: `p${spur}.2` }, A.s, A.s, A.bumper]
      : ladderFrom(spur, laid + first1.length + 1, secondYard)),
  ]
}
/** Where the inner track's feeder goes: its first piece, the yard throat. */
const innerFeed = (across: number, up: number): string => `p${2 * across + 2 * up + 12 + 1}`

/**
 * An oval on 11 in radius curves with a two-track yard inside one straight and a spur inside
 * the other. `across` is the number of 5 in sections in each straight.
 */
function atlasOvalYard(across: number, yard: number, curve: PlanStep = A.curve): PlanStep[] {
  const top = across + 6 + 1
  const laid = 2 * across + 12
  return [
    A.right, // p1: the yard throat
    ...repeat(across - 1, A.s),
    ...repeat(6, curve),
    A.right, // the spur
    ...repeat(across - 1, A.s),
    ...repeat(6, curve),
    { ...A.right, from: 'p1.2' },
    A.back,
    ...repeat(yard, A.s),
    A.bumper,
    { ...A.back, from: `p${laid + 1}.2` },
    A.back,
    ...repeat(Math.max(0, yard - 1), A.s),
    A.bumper,
    { ...A.back, from: `p${top}.2` },
    A.s,
    A.s,
    A.bumper,
  ]
}

/**
 * Kato: a double-track main with square corners and a double crossover in one long side.
 * `across` is the number of 248 mm sections in each long side (at least two), `up` in each
 * short side.
 */
function katoDoubleTrackSheet(across: number, up: number, sidings = 0): PlanStep[] {
  const lap = (curve: PlanStep, bottom: PlanStep[]): PlanStep[] => [
    ...bottom,
    ...repeat(2, curve),
    ...repeat(up, K.s248),
    ...repeat(2, curve),
    ...repeat(across, K.s248),
    ...repeat(2, curve),
    ...repeat(up, K.s248),
    ...repeat(2, curve),
  ]
  // The crossover and a 186 mm straight together are as long as two 248 mm sections.
  const rest = repeat(across - 2, K.s248)
  const outer = lap(K.c315, [K.crossover, K.s186, ...rest])
  const [, ...inner] = lap(K.curve, [K.s186, K.s186, ...rest])
  const loops = [
    ...outer,
    // The inner track carries on from the crossover: a straight, or the turnout to the sidings.
    { ...(sidings ? K.right : K.s186), from: 'p1.3' },
    ...inner.slice(1),
  ]
  if (!sidings) return loops
  // Two sidings inside the loop, off a second turnout on the first one's diverging leg.
  const throat = outer.length + 1
  const second = loops.length + 1
  return [
    ...loops,
    { ...K.right, from: `p${throat}.2` },
    K.back,
    ...repeat(sidings, K.s248),
    K.bumper,
    { ...K.back, from: `p${second}.2` },
    K.back,
    ...repeat(Math.max(0, sidings - 1), K.s248),
    K.bumper,
  ]
}

/**
 * 2 x 4 ft: the largest oval that fits, on 9 3/4 in radius curves, with a spur inside from
 * each straight, facing opposite ways.
 */
function atlasSmallOval(): PlanStep[] {
  return [
    A.right, // p1
    ...repeat(3, A.s),
    ...repeat(6, A.c975),
    A.right, // p11
    ...repeat(3, A.s),
    ...repeat(6, A.c975),
    { ...A.back, from: 'p1.2' },
    A.s,
    A.bumper,
    { ...A.back, from: 'p11.2' },
    A.s,
    A.bumper,
  ]
}

/** 2 x 4 ft in Unitrack: an oval on 249 mm radius curves with one spur inside. */
function katoSmallOval(): PlanStep[] {
  return [
    K.right, // p1
    K.s248,
    K.s62,
    ...repeat(4, K.c249),
    K.s248,
    K.s248,
    ...repeat(4, K.c249),
    { ...K.back, from: 'p1.2' },
    K.s124,
    K.bumper,
  ]
}

/** A coffee table in Atlas track: the oval that fits 24 x 48 in, with one spur inside. */
function atlasCoffeeTable(): PlanStep[] {
  return [
    A.right, // p1
    ...repeat(3, A.s),
    ...repeat(6, A.c975),
    ...repeat(4, A.s),
    ...repeat(6, A.c975),
    { ...A.back, from: 'p1.2' },
    A.s,
    A.bumper,
  ]
}

/** A coffee table in Unitrack: a plain oval, for a train that just runs under the glass. */
function katoCoffeeTable(): PlanStep[] {
  return [K.s248, K.s248, ...repeat(4, K.c249), K.s248, K.s248, ...repeat(4, K.c249)]
}

/**
 * 4 x 8 ft: a dogbone folded back on itself. The two tracks run side by side down the sheet,
 * turn through a half circle and come back, so a train passes every point twice, once each
 * way. One turning loop sits further along than the other so that they clear each other.
 */
function atlasFoldedDogbone(near: number, far: number): PlanStep[] {
  return [
    ...repeat(near, A.s),
    ...repeat(6, A.curve),
    ...repeat(far, A.s),
    ...balloon(),
    ...repeat(far, A.s),
    ...repeat(6, left(A.c975)),
    ...repeat(near, A.s),
    ...balloon(),
  ]
}

/** The straights that make up twice the radius of a 282 mm curve: 564 mm, exactly. */
const katoTwoRadii = (first: PlanStep[]): PlanStep[] => [...first, K.s64, K.s64, K.s64]
const katoTurn = (turn: (s: PlanStep) => PlanStep = (s) => s): PlanStep[] =>
  repeat(2, turn(K.curve))

/**
 * Kato: a loop round an L. Every corner is 282 mm radius, five to the right and one to the
 * left, and the two long sides are each longer than the sides facing them by twice that
 * radius, which three 64 mm straights make up exactly. `first` is the start of the top side:
 * two straights, or a turnout and a straight for the spur.
 */
function katoL(first: PlanStep[]): PlanStep[] {
  const [head, ...rest] = katoTwoRadii(first) as [PlanStep, ...PlanStep[]]
  return [
    { ...head, at: { x: 0, y: 0, heading: 0 } },
    ...rest,
    K.s248,
    K.s248,
    ...katoTurn(),
    K.s248,
    ...katoTurn(),
    K.s248,
    ...katoTurn(left),
    K.s248,
    ...katoTurn(),
    K.s248,
    ...katoTurn(),
    ...katoTwoRadii([K.s248, K.s124]),
    K.s248,
    K.s248,
    ...katoTurn(),
  ]
}

/**
 * A coffee table in Unitrack: a figure 8 through the 90 degree crossing, on 216 mm radius
 * curves so that it fits 24 x 48 in.
 */
function katoCoffeeFigure8(): PlanStep[] {
  const lobeOf = (turn: (s: PlanStep) => PlanStep): PlanStep[] => [
    ...repeat(3, turn(K.c216)),
    K.s45,
    ...repeat(3, turn(K.c216)),
  ]
  return [
    { ...K.s186, at: { x: 0, y: 0, heading: 315 } },
    K.x90, // p2
    K.s186,
    ...lobeOf((s) => s),
    K.s186, // arrives at the crossing's other track
    { ...K.s186, from: 'p2.2' },
    ...lobeOf(left),
  ]
}

/**
 * A coffee table in Unitrack: two ovals side by side, 249 and 216 mm radius, joined by a
 * double crossover. Two trains under the glass.
 */
function katoCoffeeDoubleTrack(): PlanStep[] {
  return [
    K.crossover, // p1
    K.s186,
    ...repeat(4, K.c249),
    K.s248,
    K.s248,
    ...repeat(4, K.c249),
    { ...K.s186, from: 'p1.3' }, // p13
    ...repeat(4, K.c216),
    K.s248,
    K.s248,
    ...repeat(4, K.c216),
  ]
}

/**
 * Kato: a yard ladder of #4 turnouts off the diverging leg `lead` of a right-hand #4. The
 * ladder runs off at 15 degrees; each left-hand turnout on it throws a track back alongside
 * the main, 33 mm from the last, and a curve brings the ladder's own end round as the last
 * track. `room(k)` is how long track k may be, bumper included, counting from the main;
 * `start` is how many steps come before these.
 */
function katoLadder(
  start: number,
  lead: string,
  tracks: number,
  room: (k: number) => number,
): PlanStep[] {
  const fill = (length: number): PlanStep[] => {
    const out: PlanStep[] = []
    let rest = length - 50
    for (const [size, step] of [
      [248, K.s248],
      [124, K.s124],
      [62, K.s62],
    ] as const) {
      while (rest >= size) {
        out.push(step)
        rest -= size
      }
    }
    return [...out, K.bumper]
  }
  const ladder = repeat(tracks - 1, K.left4)
  const first = [...ladder, K.back4].map((s, i) => (i === 0 ? { ...s, from: lead } : s))
  const others = ladder.flatMap((_, i) => {
    const [head, ...tail] = fill(room(i + 1)) as [PlanStep, ...PlanStep[]]
    return [{ ...head, from: `p${start + i + 1}.2` }, ...tail]
  })
  return [...first, ...fill(room(tracks)), ...others]
}

/** Where yard track k starts, measured along the main from the points of the lead turnout. */
const katoYardStart = (k: number): number => 249 + 121.7 * (k - 1)
/** How far past the end of a straight a track `offset` mm inside a curve of `radius` can run. */
const insideCurve = (radius: number, offset: number): number =>
  Math.sqrt(radius ** 2 - (radius - (offset - 13)) ** 2) - 25

/**
 * Kato: an oval with a yard inside it off a #4 turnout, and, with `siding`, a passing siding
 * inside the other straight. Each straight is 562 mm and `n` more 248 mm sections.
 */
function katoOvalYard(
  n: number,
  curve: PlanStep,
  radius: number,
  tracks: number,
  siding: boolean,
): PlanStep[] {
  const long = repeat(n, K.s248)
  const near = [K.right4, K.s186, K.s186, K.s64, ...long] // p1 leads to the yard
  const far = siding
    ? [K.right4, K.s62, K.s248, ...long, left(K.left4)]
    : [K.s248, K.s186, K.s64, K.s64, ...long]
  const loop = [...near, ...repeat(4, curve), ...far, ...repeat(4, curve)]
  const length = 562 + 248 * n
  const yard = katoLadder(
    loop.length,
    'p1.2',
    tracks,
    (k) => length + insideCurve(radius, 32.7 * k) - katoYardStart(k),
  )
  if (!siding) return [...loop, ...yard]
  // The siding: out of one turnout, alongside for a straight, and back into the other.
  return [
    ...loop,
    ...yard,
    { ...K.back4, from: `p${near.length + 5}.2` },
    K.s64,
    ...long,
    left(K.c481),
  ]
}

/**
 * Kato: a double-track main with a double crossover, and a yard of #4 turnouts inside it.
 * `across` is the number of 248 mm sections in each long side (at least three), `up` in each
 * short side. Both tracks are 2 mm longer than that, which is what the #4 turnout adds.
 */
function katoDoubleTrackYard(across: number, up: number, tracks: number): PlanStep[] {
  const rest = repeat(across - 3, K.s248)
  const top = [K.s186, K.s64, ...repeat(across - 1, K.s248)]
  const lap = (curve: PlanStep, bottom: PlanStep[]): PlanStep[] => [
    ...bottom,
    ...repeat(2, curve),
    ...repeat(up, K.s248),
    ...repeat(2, curve),
    ...top,
    ...repeat(2, curve),
    ...repeat(up, K.s248),
    ...repeat(2, curve),
  ]
  const outer = lap(K.c315, [K.crossover, K.s186, K.s186, K.s64, ...rest])
  const inner = lap(K.curve, [{ ...K.right4, from: 'p1.3' }, K.s186, K.s124, ...rest])
  const loops = [...outer, ...inner]
  const length = across * 248 + 2
  return [
    ...loops,
    ...katoLadder(
      loops.length,
      `p${outer.length + 1}.2`,
      tracks,
      (k) => length + insideCurve(282, 32.7 * k) - 310 - katoYardStart(k),
    ),
  ]
}
/** A piece of the inner track of `katoDoubleTrackYard`, in its far side, for a feeder. */
const katoYardFeed = (across: number, up: number): string => `p${3 * across + 3 * up + 15}`

/** Kato: a shelf with a lead and a three-track yard off a #4 ladder. */
function katoShelfYard(): PlanStep[] {
  const main = [K.s248, K.right4, K.s248, K.s248, K.s124, K.bumper]
  return [
    ...main,
    { ...K.bumper, from: 'p1.0' },
    ...katoLadder(main.length + 1, 'p2.2', 3, (k) => 620 - 124 * (k - 1)),
  ]
}

const COFFEE = { type: 'coffee-table', minWidth: 48 * IN, minDepth: 24 * IN } as const
const board = (width: number, depth: number) =>
  ({ type: 'open-grid', minWidth: width * IN, minDepth: depth * IN }) as const
const SMALL = { type: 'open-grid', minWidth: 48 * IN, minDepth: 24 * IN } as const
const SHEET = { type: 'open-grid', minWidth: 96 * IN, minDepth: 48 * IN } as const
const WALLS = { type: 'around-walls' } as const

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
    feeders: [{ at: 'p21', source: 'packB' }],
    roster: 2,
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
    feeders: [{ at: 'p13', source: 'packB' }],
    roster: 2,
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
  {
    id: 'atlas-dogbone',
    name: 'dogbone',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'first layout',
    trains: 1,
    description:
      'Two tracks side by side with a turning loop at each end. It looks like a double-track main line and is one long loop.',
    steps: atlasDogbone(),
  },
  {
    id: 'atlas-oval-reversing-loop',
    name: 'oval with reversing loop',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 1,
    description:
      'An oval with a flex track cut across it. A train that takes the cut-off comes back facing the other way. The cut-off is insulated at both ends and has its own feeder through a reversing switch.',
    steps: atlasReversingLoop(),
    flex: [{ from: 'p1.2', to: 'p15.2' }],
    gaps: ['p1.2', 'p15.2'],
    feeders: [{ at: 'f1', via: 'sw1' }],
    switches: { sw1: { name: 'reversing switch, cut-off', kind: 'reverse' } },
  },
  {
    id: 'kato-double-track-crossovers',
    name: 'double-track with crossovers',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'some experience',
    trains: 2,
    description:
      'The double-track main with a double crossover, so a train can change from one track to the other.',
    steps: katoDoubleCrossover(),
    feeders: [{ at: 'p13', source: 'packB' }],
    roster: 2,
  },
  {
    id: 'atlas-double-track-elevated',
    name: 'double-track elevated loop',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 2,
    description:
      'The double-track main raised 1 11/16 in on bridge piers all the way round, with room underneath for a town or a yard.',
    steps: doubleTrack('atlas-c80:2501', 4, 'atlas-c80:2520', 'atlas-c80:2510', 6, 1.25 * IN),
    feeders: [{ at: 'p21', source: 'packB' }],
    roster: 2,
    level: PIER,
    support: 'piers',
  },
  {
    id: 'atlas-twice-around',
    name: 'twice around',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 1,
    description:
      'The track circles the table, climbs over itself on piers and circles again inside the first lap. A long run in a small space.',
    steps: atlasTwiceAround(),
    slackJoints: 1,
    ramps: [
      { from: 'p3.0', to: 'p20.0', z: [0, PIER] },
      { from: 'p20.1', to: 'p32.1', z: [PIER, 0] },
    ],
    support: 'piers',
    rules: { clearance: PIER },
  },
  {
    id: 'kato-figure-8-crossing',
    name: 'figure 8 with crossing',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'first layout',
    trains: 1,
    description: 'A figure 8 that crosses itself on the level through a 90 degree crossing.',
    steps: katoFigure8(),
    slackJoints: 2,
  },
  {
    id: 'atlas-figure-8-over-under',
    name: 'figure 8 over and under',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 1,
    description:
      'A figure 8 where one track climbs over the other on piers, at a grade of about 2.5%.',
    steps: atlasFigure8Over(),
    slackJoints: 1,
    ramps: [
      { from: 'p4.0', to: 'p20.0', z: [0, PIER] },
      { from: 'p20.1', to: 'p34.1', z: [PIER, 0] },
    ],
    support: 'piers',
    rules: { clearance: PIER },
  },
  {
    id: 'atlas-l-loop-each-end',
    name: 'L, loop at each end',
    shape: 'L',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 1,
    description: 'A dogbone bent round a corner: a turning loop at each end of an L.',
    steps: atlasLDogbone(),
    outline: (graph, _margin, table) => lOutline(graph, table.width, table.depth, 'ne'),
  },
  {
    id: 'atlas-l-two-towns',
    name: 'L, two towns, point to point',
    shape: 'L',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 1,
    description:
      'A line from one town to another round a corner, with a spur at each. No loop: the train runs out and comes back.',
    steps: atlasLTwoTowns(),
    pointToPoint: true,
    table: WALLS,
    outline: (graph, _margin, table) => lOutline(graph, table.width, table.depth, 'ne', 12 * IN),
  },
  {
    id: 'atlas-l-loop-yard',
    name: 'L, loop and yard',
    shape: 'L',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 2,
    description: 'An oval on one arm and a three-track yard on the other, joined by a lead.',
    steps: atlasLLoopAndYard(),
    outline: (graph, _margin, table) => lOutline(graph, table.width, table.depth, 'sw'),
  },
  {
    id: 'atlas-u-loop-each-end',
    name: 'U, loop at each end',
    shape: 'U',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 1,
    description: 'A dogbone bent round two corners, for three walls of a room.',
    steps: atlasUDogbone(),
    table: WALLS,
    outline: (graph, _margin, table) => uOutline(graph, table.width, table.depth, 'e'),
  },
  {
    id: 'atlas-u-point-to-point',
    name: 'U, point to point',
    shape: 'U',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 1,
    description: 'A line from one town to another round two corners, with a spur at each.',
    steps: atlasUPointToPoint(),
    pointToPoint: true,
    table: WALLS,
    outline: (graph, _margin, table) => uOutline(graph, table.width, table.depth, 'e', 12 * IN),
  },
  {
    id: 'atlas-4x8-twice-around-yard',
    name: '4 × 8, twice around with yard',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 1,
    description:
      'A full sheet of plywood: the track laps the table twice, climbing over itself on piers, with a three-track yard beside it.',
    steps: atlasSheetTwiceAround(),
    slackJoints: 1,
    ramps: [
      { from: 'p5.0', to: 'p22.0', z: [0, PIER] },
      { from: 'p22.1', to: 'p37.1', z: [PIER, 0] },
    ],
    support: 'piers',
    rules: { clearance: PIER },
    table: SHEET,
  },
  {
    id: 'atlas-4x8-double-track-yard',
    name: '4 × 8, double-track main with yard',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 2,
    description:
      'A full sheet of plywood: two trains circle on a double-track main while a three-track yard and an industry spur inside it give a third job to do.',
    steps: atlasDoubleTrackYard(12, 3, 3),
    feeders: [{ at: innerFeed(12, 3), source: 'packB' }],
    roster: 2,
    table: SHEET,
  },
  {
    id: 'atlas-2x4-oval-two-spurs',
    name: '2 × 4, oval with two spurs',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'first layout',
    trains: 1,
    description:
      'A layout for a 2 × 4 ft board: the largest oval that fits, on 9 3/4 in radius curves, with a spur off each straight. Short locomotives and cars run best on curves this tight.',
    steps: atlasSmallOval(),
    table: SMALL,
    margin: 2 * IN,
  },
  {
    id: 'kato-2x4-oval-spur',
    name: '2 × 4, oval with spur',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'first layout',
    trains: 1,
    description:
      'A layout for a 2 × 4 ft board: an oval on 249 mm radius curves with a spur inside. Short locomotives and cars run best on curves this tight.',
    steps: katoSmallOval(),
    table: SMALL,
    margin: 2 * IN,
  },
  {
    id: 'atlas-coffee-table-oval-spur',
    name: 'coffee table, oval with spur',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'first layout',
    trains: 1,
    description:
      'A 24 × 48 in shadow-box coffee table: an oval on 9 3/4 in radius curves with one spur, under a glass top. The benchwork view lists the case and the glass.',
    steps: atlasCoffeeTable(),
    table: COFFEE,
    margin: 2 * IN,
  },
  {
    id: 'kato-coffee-table-oval',
    name: 'coffee table, oval',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'first layout',
    trains: 1,
    description:
      'A 24 × 48 in shadow-box coffee table: a plain oval on 249 mm radius curves, for a train that just runs under the glass. The benchwork view lists the case and the glass.',
    steps: katoCoffeeTable(),
    table: COFFEE,
    margin: 2 * IN,
  },
  {
    id: 'atlas-30x60-oval-yard',
    name: '30 × 60 in, oval with yard',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'first layout',
    trains: 1,
    description:
      'A small table: an oval on 11 in radius curves with a two-track yard inside one straight and a spur inside the other.',
    steps: atlasOvalYard(5, 1),
    table: board(60, 30),
  },
  {
    id: 'atlas-3x6-oval-yard',
    name: '3 × 6 ft, oval with yard',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'first layout',
    trains: 1,
    description:
      'A longer oval with a two-track yard and a spur inside it, and room round the outside for scenery.',
    steps: atlasOvalYard(8, 3),
    table: board(72, 36),
  },
  {
    id: 'atlas-3x6-double-track-yard',
    name: '3 × 6 ft, double-track main with yard',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 2,
    description:
      'Two trains on a double-track main that fills a 3 × 6 ft board, with a short yard and an industry spur inside.',
    steps: atlasDoubleTrackYard(9, 1, 1),
    feeders: [{ at: innerFeed(9, 1), source: 'packB' }],
    roster: 2,
    table: board(72, 36),
  },
  {
    id: 'atlas-4x6-double-track-yard',
    name: '4 × 6 ft, double-track main with yard',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 2,
    description:
      'Two trains on a double-track main round a 4 × 6 ft board, with a yard and an industry spur in the open middle.',
    steps: atlasDoubleTrackYard(9, 4, 1),
    feeders: [{ at: innerFeed(9, 4), source: 'packB' }],
    roster: 2,
    table: board(72, 48),
  },
  {
    id: 'atlas-5x9-double-track-yard',
    name: '5 × 9 ft, double-track main with yard',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 2,
    description:
      'A ping-pong table: a long double-track main with a three-track yard that holds a real train, an industry spur, and a great deal of room for scenery.',
    steps: atlasDoubleTrackYard(16, 6, 7),
    feeders: [{ at: innerFeed(16, 6), source: 'packB' }],
    roster: 2,
    table: board(108, 60),
  },
  {
    id: 'kato-3x6-double-track-crossover',
    name: '3 × 6 ft, double-track with crossover',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'some experience',
    trains: 2,
    description:
      'Two trains on a double-track main sized for a 3 × 6 ft board, with a double crossover to change tracks.',
    steps: katoDoubleTrackSheet(4, 0),
    feeders: [{ at: 'p' + (2 + 2 + 8 + 4 + 0 + 1), source: 'packB' }],
    roster: 2,
    table: board(72, 36),
  },
  {
    id: 'kato-4x8-double-track-crossover',
    name: '4 × 8 ft, double-track with crossover',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'some experience',
    trains: 2,
    description:
      'Two trains on a double-track main round a 4 × 8 ft sheet, with a double crossover and the whole middle left open for scenery.',
    steps: katoDoubleTrackSheet(6, 1),
    feeders: [{ at: 'p' + (2 + 4 + 8 + 6 + 2 + 1), source: 'packB' }],
    roster: 2,
    table: board(96, 48),
  },
  {
    id: 'atlas-4x8-folded-dogbone',
    name: '4 × 8, folded dogbone',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 1,
    description:
      'A full sheet of plywood that looks like a double-track main line: two tracks run down the sheet, round a half circle and back, with a turning loop at each end. It is one long loop, and a train passes every scene twice.',
    steps: atlasFoldedDogbone(4, 9),
    table: SHEET,
  },
  {
    id: 'kato-l-continuous-loop',
    name: 'L, continuous loop',
    shape: 'L',
    catalog: 'kato-unitrack',
    difficulty: 'some experience',
    trains: 1,
    description: 'A loop that turns a corner, for an L-shaped table against two walls.',
    steps: katoL([K.s248, K.s124]),
    outline: (graph, _margin, table) => lOutline(graph, table.width, table.depth, 'se'),
  },
  {
    id: 'kato-l-loop-spur',
    name: 'L, loop with spur',
    shape: 'L',
    catalog: 'kato-unitrack',
    difficulty: 'some experience',
    trains: 1,
    description: 'The L-shaped loop with a spur off its long straight.',
    steps: [...katoL([K.right, K.s186]), { ...K.back, from: 'p1.2' }, K.s248, K.bumper],
    outline: (graph, _margin, table) => lOutline(graph, table.width, table.depth, 'se'),
  },
  {
    id: 'kato-coffee-table-figure-8',
    name: 'coffee table, figure 8',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'first layout',
    trains: 1,
    description:
      'A 24 × 48 in shadow-box coffee table with a figure 8 through a 90 degree crossing. The curves are 216 mm radius, the tightest here, so run short locomotives and cars.',
    steps: katoCoffeeFigure8(),
    slackJoints: 2,
    rules: { minRadius: 216 },
    table: COFFEE,
    margin: 2 * IN,
  },
  {
    id: 'kato-coffee-table-double-track',
    name: 'coffee table, double-track with crossover',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'some experience',
    trains: 2,
    description:
      'A 24 × 48 in shadow-box coffee table with two trains: two ovals side by side, joined by a double crossover. The inner curves are 216 mm radius, so run short locomotives and cars there.',
    steps: katoCoffeeDoubleTrack(),
    feeders: [{ at: 'p13', source: 'packB' }],
    roster: 2,
    rules: { minRadius: 216 },
    table: COFFEE,
    margin: 2 * IN,
  },
  {
    id: 'atlas-coffee-table-oval-yard',
    name: 'coffee table, oval with yard',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'first layout',
    trains: 1,
    description:
      'A 24 × 48 in shadow-box coffee table with something to do: an oval on 9 3/4 in radius curves, a two-track yard inside one straight and a spur inside the other.',
    steps: atlasOvalYard(4, 1, A.c975),
    table: COFFEE,
    margin: 2 * IN,
  },
  {
    id: 'atlas-door-double-track-yard',
    name: 'door layout, double-track main with yard',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 2,
    description:
      'A 36 × 80 in hollow-core door: two trains on a double-track main, with a yard and an industry spur inside it.',
    steps: atlasDoubleTrackYard(10, 1, 2),
    feeders: [{ at: innerFeed(10, 1), source: 'packB' }],
    roster: 2,
    table: { type: 'door', minWidth: 80 * IN, minDepth: 36 * IN },
  },
  {
    id: 'atlas-3x5-double-track-yard',
    name: '3 × 5 ft, double-track main with yard',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 2,
    description:
      'Two trains on a double-track main sized for a 3 × 5 ft board, with a short yard and a spur inside.',
    steps: atlasDoubleTrackYard(6, 1, 0),
    feeders: [{ at: innerFeed(6, 1), source: 'packB' }],
    roster: 2,
    table: board(60, 36),
  },
  {
    id: 'atlas-4x4-double-track-yard',
    name: '4 × 4 ft, double-track main with yard',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 2,
    description:
      'A square board: two trains on a double-track main round the edge, with a short yard and a spur in the middle.',
    steps: atlasDoubleTrackYard(4, 4, 0),
    feeders: [{ at: innerFeed(4, 4), source: 'packB' }],
    roster: 2,
    table: board(48, 48),
  },
  {
    id: 'atlas-3x5-oval-yard',
    name: '3 × 5 ft, oval with yard',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'first layout',
    trains: 1,
    description:
      'An oval with a two-track yard and a spur inside it, with room round the outside for scenery.',
    steps: atlasOvalYard(6, 2),
    table: board(60, 36),
  },
  {
    id: 'kato-30x60-double-track-crossover',
    name: '30 × 60 in, double-track with crossover',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'some experience',
    trains: 2,
    description:
      'Two trains on a double-track main sized for a small table, with a double crossover to change tracks.',
    steps: katoDoubleTrackSheet(3, 0),
    feeders: [{ at: 'p' + (3 + 2 * 0 + 8 + 3 + 1), source: 'packB' }],
    roster: 2,
    table: board(60, 30),
  },
  {
    id: 'kato-5x9-double-track-crossover',
    name: '5 × 9 ft, double-track with crossover',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'some experience',
    trains: 2,
    description:
      'A ping-pong table: two trains on a long double-track main with a double crossover, and the whole middle open for scenery.',
    steps: katoDoubleTrackSheet(7, 2),
    feeders: [{ at: 'p' + (7 + 2 * 2 + 8 + 7 + 1), source: 'packB' }],
    roster: 2,
    table: board(108, 60),
  },
  {
    id: 'atlas-4x8-twice-around-yard-siding',
    name: '4 × 8, twice around with yard and passing siding',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 2,
    description:
      'The twice-around with more to do: the track laps the sheet twice, climbing over itself on piers; a passing siding on the level stretch lets one train wait for another; and a three-track yard sits beside the main line.',
    steps: atlasSheetTwiceAroundSiding(),
    slackJoints: 2,
    ramps: [
      { from: 'p5.0', to: 'p22.0', z: [0, PIER] },
      { from: 'p22.1', to: 'p37.1', z: [PIER, 0] },
    ],
    support: 'piers',
    rules: { clearance: PIER },
    table: SHEET,
  },
  {
    id: 'atlas-4x8-double-track-two-yards',
    name: '4 × 8, double-track main with two yards',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 2,
    description:
      'A full sheet of plywood: two trains on a double-track main, with a three-track yard at each end of the open middle, one to make up trains and one to break them down.',
    steps: atlasDoubleTrackYard(12, 3, 3, 3),
    feeders: [{ at: innerFeed(12, 3), source: 'packB' }],
    roster: 2,
    table: SHEET,
  },
  {
    id: 'atlas-5x9-double-track-two-yards',
    name: '5 × 9 ft, double-track main with two yards',
    shape: 'table',
    catalog: 'atlas-c80',
    difficulty: 'some experience',
    trains: 2,
    description:
      'A ping-pong table: a long double-track main with a three-track yard on each side of the middle, long enough to hold whole trains.',
    steps: atlasDoubleTrackYard(16, 6, 7, 7),
    feeders: [{ at: innerFeed(16, 6), source: 'packB' }],
    roster: 2,
    table: board(108, 60),
  },
  {
    id: 'kato-4x8-double-track-sidings',
    name: '4 × 8 ft, double-track with crossover and sidings',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'some experience',
    trains: 2,
    description:
      'Two trains on a double-track main round a 4 × 8 ft sheet, a double crossover to change tracks, and two sidings inside for a third train or a string of cars.',
    steps: katoDoubleTrackSheet(6, 1, 2),
    feeders: [{ at: 'p' + (6 + 2 * 1 + 8 + 6 + 1), source: 'packB' }],
    roster: 2,
    table: board(96, 48),
  },
  {
    id: 'kato-5x9-double-track-sidings',
    name: '5 × 9 ft, double-track with crossover and sidings',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'some experience',
    trains: 2,
    description:
      'A ping-pong table: two trains on a long double-track main, a double crossover, and two long sidings inside.',
    steps: katoDoubleTrackSheet(7, 2, 3),
    feeders: [{ at: 'p' + (7 + 2 * 2 + 8 + 7 + 1), source: 'packB' }],
    roster: 2,
    table: board(108, 60),
  },
  {
    id: 'kato-2x4-oval-yard',
    name: '2 × 4, oval with yard',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'some experience',
    trains: 1,
    description:
      'A 2 × 4 ft board with a three-track yard inside the oval, off #4 turnouts that set the tracks 33 mm apart. Short locomotives and cars run best on curves this tight.',
    steps: katoOvalYard(0, K.c249, 249, 3, false),
    table: SMALL,
    margin: 2 * IN,
  },
  {
    id: 'kato-coffee-table-siding-spurs',
    name: 'coffee table, passing siding and spurs',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'some experience',
    trains: 2,
    description:
      'A 24 × 48 in shadow-box coffee table with more to do under the glass: a passing siding where one train waits for another, and two spurs off #4 turnouts.',
    steps: katoOvalYard(0, K.c249, 249, 2, true),
    // The siding is 0.03 mm shorter than the main beside it.
    slackJoints: 1,
    table: COFFEE,
    margin: 2 * IN,
  },
  {
    id: 'kato-30x60-oval-siding-yard',
    name: '30 × 60 in, passing siding and yard',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'some experience',
    trains: 2,
    description:
      'An oval on 282 mm radius curves with a passing siding in one straight and a three-track yard off the other, all on #4 turnouts.',
    steps: katoOvalYard(1, K.curve, 282, 3, true),
    // The siding is 0.03 mm shorter than the main beside it.
    slackJoints: 1,
    table: board(60, 30),
  },
  {
    id: 'kato-3x6-oval-siding-yard',
    name: '3 × 6 ft, passing siding and yard',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'some experience',
    trains: 2,
    description:
      'An oval on 315 mm radius curves with a long passing siding and a four-track yard inside it, the yard tracks 33 mm apart.',
    steps: katoOvalYard(2, K.c315, 315, 4, true),
    // The siding is 0.03 mm shorter than the main beside it.
    slackJoints: 1,
    table: board(72, 36),
  },
  {
    id: 'kato-door-oval-siding-yard',
    name: 'door layout, passing siding and yard',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'some experience',
    trains: 2,
    description:
      'A 36 × 80 in hollow-core door: a long oval with a passing siding and a five-track yard inside it.',
    steps: katoOvalYard(3, K.curve, 282, 5, true),
    // The siding is 0.03 mm shorter than the main beside it.
    slackJoints: 1,
    table: { type: 'door', minWidth: 80 * IN, minDepth: 36 * IN },
  },
  {
    id: 'kato-4x8-double-track-yard',
    name: '4 × 8 ft, double-track with crossover and yard',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'some experience',
    trains: 2,
    description:
      'Two trains on a double-track main round a 4 × 8 ft sheet, a double crossover to change tracks, and a four-track yard inside on #4 turnouts.',
    steps: katoDoubleTrackYard(6, 1, 4),
    feeders: [{ at: katoYardFeed(6, 1), source: 'packB' }],
    roster: 2,
    table: board(96, 48),
  },
  {
    id: 'kato-5x9-double-track-yard',
    name: '5 × 9 ft, double-track with crossover and yard',
    shape: 'table',
    catalog: 'kato-unitrack',
    difficulty: 'some experience',
    trains: 2,
    description:
      'A ping-pong table: two trains on a long double-track main, a double crossover, and a six-track yard inside on #4 turnouts.',
    steps: katoDoubleTrackYard(7, 2, 6),
    feeders: [{ at: katoYardFeed(7, 2), source: 'packB' }],
    roster: 2,
    table: board(108, 60),
  },
  {
    id: 'kato-shelf-yard',
    name: 'shelf, three-track yard',
    shape: 'shelf',
    catalog: 'kato-unitrack',
    difficulty: 'first layout',
    trains: 1,
    description:
      'A shelf with a lead and three yard tracks 33 mm apart, off a ladder of #4 turnouts. Sort cars between the tracks.',
    steps: katoShelfYard(),
    table: SHELF,
  },
]
