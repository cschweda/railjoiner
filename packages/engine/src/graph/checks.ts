import { maxCurvature } from '../geometry'
import { REACH, buildFrame, pointInOutline, reachTo, type Benchwork } from '../benchwork'
import { crossingReport } from './crossings'
import { itemGrade } from './heights'
import { itemIdOf, type TrackGraph } from './index'

/** The limits a plan is checked against. Every number is a default the user can change. */
export interface Rules {
  /** The tightest curve allowed, in millimeters. */
  minRadius: number
  /** The steepest grade allowed, as a percentage. */
  maxGrade: number
  /** The least height between a track and one passing over it, in millimeters. */
  clearance: number
}

/** 9 3/4 in radius, 4% grade and 2 in overhead: the N scale defaults in docs/BENCHWORK.md. */
export const DEFAULT_RULES: Rules = { minRadius: 9.75 * 25.4, maxGrade: 4, clearance: 2 * 25.4 }

/** How close to a cross member's centerline a turnout motor is in the way, in millimeters. */
const MOTOR_CLEARANCE = 25

export interface Check {
  kind:
    | 'open-end'
    | 'slack'
    | 'radius'
    | 'grade'
    | 'clearance'
    | 'unknown-part'
    /** A turnout further from a reachable edge than is comfortable; `value` is the distance. */
    | 'reach'
    /** A turnout sitting over a cross member, where its motor would go. */
    | 'cross-member'
    /** Track that runs off the tabletop. */
    | 'off-table'
    /** A hill over the track with too little foam for a tunnel; `value` is the foam there is. */
    | 'tunnel-low'
    /** A structure standing too close to the track. */
    | 'structure-foul'
    /** The plan is too large for the crossing search to finish, so clearances are not all checked. */
    | 'unchecked'
  /** Pieces involved; the first is the one to show. */
  items: string[]
  /** The measured value: a gap, a radius, a grade or a clearance. */
  value: number
}

/** The layout checks list: everything the engine can see wrong with the track. */
export function layoutChecks(
  graph: TrackGraph,
  rules: Rules = DEFAULT_RULES,
  benchwork?: Benchwork,
): Check[] {
  const checks: Check[] = []
  for (const end of graph.openEnds) checks.push({ kind: 'open-end', items: [end.piece], value: 0 })
  for (const joint of graph.slackJoints) {
    checks.push({ kind: 'slack', items: [itemIdOf(joint.a), itemIdOf(joint.b)], value: joint.gap })
  }
  for (const item of graph.items.values()) {
    if (!item.def) continue
    const k = Math.max(0, ...item.def.paths.flatMap((p) => p.parts.map(maxCurvature)))
    if (k > 0 && 1 / k < rules.minRadius - 1e-6) {
      checks.push({ kind: 'radius', items: [item.id], value: 1 / k })
    }
    const grade = itemGrade(item)
    if (grade > rules.maxGrade + 1e-9)
      checks.push({ kind: 'grade', items: [item.id], value: grade })
  }
  const report = crossingReport(graph)
  if (!report.complete) checks.push({ kind: 'unchecked', items: [], value: 0 })
  for (const crossing of report.crossings) {
    if (crossing.clearance < rules.clearance - 1e-9) {
      checks.push({ kind: 'clearance', items: [crossing.a, crossing.b], value: crossing.clearance })
    }
  }
  for (const id of graph.unknownPieces) checks.push({ kind: 'unknown-part', items: [id], value: 0 })
  if (benchwork) {
    const offTable = new Set<string>()
    for (const end of graph.endpoints.values()) {
      if (!pointInOutline(end.x, end.y, benchwork.outline)) offTable.add(end.piece)
    }
    for (const id of offTable) checks.push({ kind: 'off-table', items: [id], value: 0 })
    const cross = buildFrame(benchwork).boards.filter((b) => b.role === 'cross member')
    for (const item of graph.items.values()) {
      // A turnout's points are at its origin; that is where its motor sits.
      if (!item.def?.routes) continue
      const { x, y } = item.placement
      const reach = reachTo(x, y, benchwork)
      if (reach > REACH.comfortable) checks.push({ kind: 'reach', items: [item.id], value: reach })
      const over = cross.some((b) => {
        const along = Math.abs(b.x1 - b.x2) < 0.01
        const off = along ? Math.abs(x - b.x1) : Math.abs(y - b.y1)
        const [lo, hi] = along ? [b.y1, b.y2] : [b.x1, b.x2]
        const at = along ? y : x
        return off < MOTOR_CLEARANCE && at >= Math.min(lo, hi) && at <= Math.max(lo, hi)
      })
      if (over) checks.push({ kind: 'cross-member', items: [item.id], value: 0 })
    }
  }
  return checks
}
