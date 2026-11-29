import {
  PartIndex,
  attachPlacement,
  buildGraph,
  endpointId,
  pieceEndpoints,
  type Placement,
  type TrackGraph,
} from '@railjoiner/engine'

/** One piece to add: the part, the connection point that meets the open end, and the exit. */
export interface PlanStep {
  part: string
  /** Connection point joined to the current open end. Default 0. */
  attach?: number
  /** Connection point that becomes the next open end. Default 1. */
  exit?: number
  /** Start this step from a named endpoint instead of the previous exit. */
  from?: string
  /**
   * Start this step at a free pose instead: for a second loop that touches nothing.
   * `heading` is the way the new track runs. The first piece of a plan runs at 180.
   */
  at?: { x: number; y: number; heading: number }
}

/**
 * Lays pieces end to end the way the editor does, for tests and for premade plans.
 * The first piece starts at the origin heading along +x. Pieces are named p1, p2, ...
 */
export function layPlan(
  index: PartIndex,
  steps: readonly PlanStep[],
): { pieces: Record<string, Placement>; graph: TrackGraph } {
  const pieces: Record<string, Placement> = {}
  let cursor = { x: 0, y: 0, heading: 180, z: 0 }
  steps.forEach((step, i) => {
    const def = index.def(step.part)
    if (!def) throw new Error(`unknown part ${step.part}`)
    if (step.from) {
      const [pieceId, k] = step.from.split('.') as [string, string]
      const placed = pieces[pieceId]
      const placedDef = placed && index.def(placed.part)
      const found = placed && placedDef && pieceEndpoints(pieceId, placed, placedDef)[Number(k)]
      if (!found) throw new Error(`no endpoint ${step.from}`)
      cursor = found
    }
    if (step.at) cursor = { ...step.at, z: 0 }
    const id = `p${i + 1}`
    const placement = attachPlacement(step.part, def, step.attach ?? 0, cursor)
    pieces[id] = placement
    const ends = pieceEndpoints(id, placement, def)
    // A bumper has nowhere to go on from: the next step must say where it starts.
    if (ends.length === 1) return
    const exit = ends[step.exit ?? 1]
    if (!exit) throw new Error(`${step.part} has no connection point ${step.exit ?? 1}`)
    cursor = exit
  })
  return { pieces, graph: buildGraph({ pieces, flex: {} }, index) }
}

const repeat = (n: number, step: PlanStep): PlanStep[] => Array.from({ length: n }, () => step)

/** Atlas Code 80: an oval of 11 in curves, clockwise from the top-left turnout. */
export function atlasOval(): PlanStep[] {
  const s5 = { part: 'atlas-c80:2501' }
  const curve = { part: 'atlas-c80:2520' }
  return [...repeat(4, s5), ...repeat(6, curve), ...repeat(4, s5), ...repeat(6, curve)]
}

/**
 * Atlas Code 80: the oval with a passing siding inside the top straight.
 * The siding steps out through three fitter straights on each diagonal so that it comes
 * back to the main line within join slack. See docs/PROGRESS.md.
 */
export function atlasOvalWithSiding(): PlanStep[] {
  const s5 = { part: 'atlas-c80:2501' }
  const s25 = { part: 'atlas-c80:2509-2.5' }
  const s125 = { part: 'atlas-c80:2509-1.25' }
  const s06 = { part: 'atlas-c80:2509-0.625' }
  const curve = { part: 'atlas-c80:2520' }
  const c19 = 'atlas-c80:2526'
  return [
    // Main line, top: right-hand turnout, straights, left-hand turnout entered by its straight leg.
    { part: 'atlas-c80:2701' },
    ...repeat(4, s5),
    s25,
    s06,
    { part: 'atlas-c80:2700', attach: 1, exit: 0 },
    ...repeat(6, curve),
    ...repeat(6, s5),
    s25,
    s06,
    ...repeat(6, curve),
    // Siding, from the first turnout's diverging leg.
    { ...s25, from: endpointId('p1', 2) },
    s125,
    s06,
    { part: c19, attach: 1, exit: 0 },
    s5,
    { part: c19, attach: 1, exit: 0 },
    s06,
    s125,
    s25,
  ]
}

/** Kato Unitrack: an oval of 282 mm curves. */
export function katoOval(): PlanStep[] {
  const s = { part: 'kato-unitrack:20-000' }
  const curve = { part: 'kato-unitrack:20-110' }
  return [...repeat(2, s), ...repeat(4, curve), ...repeat(2, s), ...repeat(4, curve)]
}

/** Kato Unitrack: the oval with a passing siding on #6 turnouts. */
export function katoOvalWithSiding(): PlanStep[] {
  const s248 = { part: 'kato-unitrack:20-000' }
  const s124 = { part: 'kato-unitrack:20-020' }
  const curve = { part: 'kato-unitrack:20-110' }
  const c718 = 'kato-unitrack:20-150'
  return [
    { part: 'kato-unitrack:20-203' },
    s248,
    s248,
    s124,
    { part: 'kato-unitrack:20-202', attach: 1, exit: 0 },
    ...repeat(4, curve),
    ...repeat(4, s248),
    ...repeat(4, curve),
    { part: c718, attach: 1, exit: 0, from: endpointId('p1', 2) },
    s248,
    { part: c718, attach: 1, exit: 0 },
  ]
}
