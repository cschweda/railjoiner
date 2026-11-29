import {
  follow,
  maxCurvature,
  normalizeDeg,
  primitiveLength,
  rotate,
  sub,
  type Pose,
  type Primitive,
} from '../geometry'

/**
 * Flex track. A run is stored as a resolved chain of segments (see "Flex track" in
 * docs/DESIGN.md); this module fits that chain between two poses.
 *
 * The fitted shape is three spirals end to end. Curvature starts at zero, rises evenly to
 * one value, changes evenly to a second, and falls evenly back to zero. So the run leaves
 * and arrives straight, never has a kink in its curvature, and an S-bend passes through
 * straight in the middle: easements everywhere, with no separate arc to blend into.
 */

export type FlexFit =
  | { ok: true; segments: Primitive[]; length: number; minRadius: number }
  | { ok: false; reason: 'no-fit' }
  | { ok: false; reason: 'too-tight'; minRadius: number }

/** The share of the run's length given to each end spiral. */
const EASE = 0.25

function chain(length: number, ka: number, kb: number): Primitive[] {
  return [
    { kind: 'spiral', length: EASE * length, k0: 0, k1: ka },
    { kind: 'spiral', length: (1 - 2 * EASE) * length, k0: ka, k1: kb },
    { kind: 'spiral', length: EASE * length, k0: kb, k1: 0 },
  ]
}

interface Solution {
  length: number
  ka: number
  kb: number
}

/**
 * Solves for the run that ends at `target` (in the start's own frame) having turned `turn`
 * radians in all. The turn fixes the sum of the two curvatures for any length, leaving two
 * unknowns, the length and the split between the curvatures, for the two position equations.
 */
function solve(target: { x: number; y: number }, turn: number): Solution | null {
  const c = Math.hypot(target.x, target.y)
  const build = (u: readonly [number, number]): Solution => {
    const length = u[0] * c
    const sum = (2 * turn) / (length * (1 - EASE))
    return { length, ka: sum / 2 + u[1] / c, kb: sum / 2 - u[1] / c }
  }
  const residual = (u: readonly [number, number]): [number, number] => {
    if (u[0] <= 0.2) return [1e3, 1e3]
    const s = build(u)
    const end = follow({ x: 0, y: 0, rot: 0 }, chain(s.length, s.ka, s.kb))
    return [(end.x - target.x) / c, (end.y - target.y) / c]
  }
  const norm = (r: readonly [number, number]) => Math.hypot(r[0], r[1])

  // A single arc with this turn has this length; it is the natural place to start.
  const half = turn / 2
  const arcLength = Math.abs(half) < 1e-6 ? 1 : half / Math.sin(half)
  let best: Solution | null = null
  for (const l0 of [arcLength, 1.05, 1.3, 1.8]) {
    for (const d0 of [0, 1.5, -1.5, 4, -4, 8, -8]) {
      let u: [number, number] = [Math.abs(l0), d0]
      let r = residual(u)
      for (let iteration = 0; iteration < 40 && norm(r) > 1e-13; iteration++) {
        const h = 1e-6
        const r0 = residual([u[0] + h, u[1]])
        const r1 = residual([u[0], u[1] + h])
        const a = (r0[0] - r[0]) / h
        const b = (r1[0] - r[0]) / h
        const cc = (r0[1] - r[1]) / h
        const d = (r1[1] - r[1]) / h
        const det = a * d - b * cc
        if (Math.abs(det) < 1e-14) break
        const step: [number, number] = [(-r[0] * d + r[1] * b) / det, (r[0] * cc - r[1] * a) / det]
        // Halve the step until it actually gets closer.
        let scale = 1
        let next = r
        let moved: [number, number] = u
        for (let k = 0; k < 10; k++) {
          moved = [u[0] + scale * step[0], u[1] + scale * step[1]]
          next = residual(moved)
          if (norm(next) < norm(r)) break
          scale /= 2
        }
        if (norm(next) >= norm(r)) break
        u = moved
        r = next
      }
      if (norm(r) > 1e-11 || u[0] > 6) continue
      const s = build(u)
      const tight = Math.max(Math.abs(s.ka), Math.abs(s.kb))
      const bestTight = best ? Math.max(Math.abs(best.ka), Math.abs(best.kb)) : Infinity
      // Prefer the gentlest run; between equals, the shortest.
      if (
        tight < bestTight - 1e-12 ||
        (Math.abs(tight - bestTight) <= 1e-12 && s.length < best!.length)
      ) {
        best = s
      }
    }
  }
  return best
}

/**
 * Fits a flex run from `start` to `end`. Both poses give the direction of travel along the
 * run at that point. Fails when no smooth run exists, or when it would be tighter than
 * `minRadius`.
 */
export function fitFlex(start: Pose, end: Pose, minRadius: number): FlexFit {
  const target = rotate(sub(end, start), -start.rot)
  const c = Math.hypot(target.x, target.y)
  if (c < 1) return { ok: false, reason: 'no-fit' }
  const turnDeg = normalizeDeg(end.rot - start.rot)
  const turn = (turnDeg * Math.PI) / 180

  if (Math.abs(target.y) < 1e-9 && Math.abs(turn) < 1e-12 && target.x > 0) {
    return {
      ok: true,
      segments: [{ kind: 'line', length: target.x }],
      length: target.x,
      minRadius: Infinity,
    }
  }

  // Past about 150 degrees the run could wrap either way round; try both and keep the gentler.
  const turns = Math.abs(turnDeg) > 150 ? [turn, turn - Math.sign(turn) * 2 * Math.PI] : [turn]
  let best: Solution | null = null
  for (const candidate of turns) {
    const s = solve(target, candidate)
    if (!s) continue
    const tight = Math.max(Math.abs(s.ka), Math.abs(s.kb))
    if (!best || tight < Math.max(Math.abs(best.ka), Math.abs(best.kb))) best = s
  }
  if (!best) return { ok: false, reason: 'no-fit' }

  const segments = chain(best.length, best.ka, best.kb)
  const k = Math.max(...segments.map(maxCurvature))
  const radius = k === 0 ? Infinity : 1 / k
  if (radius < minRadius - 1e-6) return { ok: false, reason: 'too-tight', minRadius: radius }
  return { ok: true, segments, length: best.length, minRadius: radius }
}

/** The total length of a chain of segments. */
export const chainLength = (parts: readonly Primitive[]): number =>
  parts.reduce((sum, p) => sum + primitiveLength(p), 0)

/**
 * The heading at which a single arc leaving `start` arrives at `point`. Used when the far
 * end of a flex run is free: the run bends evenly toward wherever the end is dragged.
 */
export function arcHeadingTo(start: Pose, point: { x: number; y: number }): number {
  const local = rotate(sub(point, start), -start.rot)
  const chord = (Math.atan2(local.y, local.x) * 180) / Math.PI
  return normalizeDeg(start.rot + 2 * chord)
}

export interface FlexCut {
  /** Whole sections to buy. */
  sections: number
  /** The pieces left over, longest first, in millimeters. */
  offcuts: number[]
  /** Joints inside runs that are longer than one section. */
  innerJoints: number
}

/**
 * Cuts flex runs from whole sections. A run longer than a section takes whole sections
 * first; what remains of each run is cut from the longest offcut that fits, or a new section.
 */
export function cutFlex(runs: readonly number[], sectionLength: number): FlexCut {
  let sections = 0
  let innerJoints = 0
  const remainders: number[] = []
  for (const run of runs) {
    const whole = Math.floor(run / sectionLength + 1e-9)
    const rest = run - whole * sectionLength
    sections += whole
    if (rest > 1e-6) remainders.push(rest)
    innerJoints += whole + (rest > 1e-6 ? 1 : 0) - 1
  }
  const offcuts: number[] = []
  for (const piece of remainders.sort((a, b) => b - a)) {
    offcuts.sort((a, b) => a - b)
    const at = offcuts.findIndex((o) => o >= piece - 1e-6)
    if (at >= 0) {
      offcuts[at]! -= piece
    } else {
      sections++
      offcuts.push(sectionLength - piece)
    }
  }
  return {
    sections,
    offcuts: offcuts.filter((o) => o > 1).sort((a, b) => b - a),
    innerJoints: Math.max(0, innerJoints),
  }
}
