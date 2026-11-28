import { cosd, normalizeDeg, sind, type Pose } from './vec'

/** A straight run of centerline. */
export interface Line {
  kind: 'line'
  length: number
}

/** A circular arc. Positive `sweep` bends right (clockwise on screen), negative bends left. */
export interface Arc {
  kind: 'arc'
  radius: number
  sweep: number
}

/**
 * A clothoid: curvature changes evenly from `k0` to `k1` along its length. This is the
 * easement that lets a train ease into a curve. Curvature is in radians per millimeter,
 * positive bending right.
 */
export interface Spiral {
  kind: 'spiral'
  length: number
  k0: number
  k1: number
}

export type Primitive = Line | Arc | Spiral

const DEG = 180 / Math.PI

export function primitiveLength(p: Primitive): number {
  return p.kind === 'arc' ? (p.radius * Math.abs(p.sweep) * Math.PI) / 180 : p.length
}

/** The tightest curvature anywhere on the primitive, in radians per millimeter. */
export function maxCurvature(p: Primitive): number {
  if (p.kind === 'line') return 0
  if (p.kind === 'arc') return 1 / p.radius
  return Math.max(Math.abs(p.k0), Math.abs(p.k1))
}

// Four-point Gauss-Legendre nodes and weights on [-1, 1].
const GL = [
  [-0.8611363115940526, 0.3478548451374538],
  [-0.3399810435848563, 0.6521451548625461],
  [0.3399810435848563, 0.6521451548625461],
  [0.8611363115940526, 0.3478548451374538],
] as const
const PANELS = 8
/** The most points one primitive is ever flattened into. */
const MAX_STEPS = 2000

/** The pose reached after travelling a fraction `t` (0 to 1) of the primitive from `start`. */
export function along(start: Pose, p: Primitive, t = 1): Pose {
  if (p.kind === 'line') {
    return {
      x: start.x + p.length * t * cosd(start.rot),
      y: start.y + p.length * t * sind(start.rot),
      rot: start.rot,
    }
  }
  if (p.kind === 'spiral') {
    // Heading is exact; position is the integral of the heading, done numerically.
    const u = p.length * t
    const rate = (p.k1 - p.k0) / (2 * p.length)
    const theta0 = start.rot / DEG
    const theta = (s: number) => theta0 + p.k0 * s + rate * s * s
    let x = 0
    let y = 0
    const h = u / PANELS
    for (let i = 0; i < PANELS; i++) {
      const mid = (i + 0.5) * h
      for (const [node, weight] of GL) {
        const angle = theta(mid + (node * h) / 2)
        x += weight * Math.cos(angle)
        y += weight * Math.sin(angle)
      }
    }
    return {
      x: start.x + (x * h) / 2,
      y: start.y + (y * h) / 2,
      rot: normalizeDeg(theta(u) * DEG),
    }
  }
  const sign = p.sweep >= 0 ? 1 : -1
  // The center sits to the right of travel for a right-hand bend, to the left otherwise.
  const cx = start.x - sign * p.radius * sind(start.rot)
  const cy = start.y + sign * p.radius * cosd(start.rot)
  const rot = start.rot + p.sweep * t
  return {
    x: cx + sign * p.radius * sind(rot),
    y: cy - sign * p.radius * cosd(rot),
    rot: normalizeDeg(rot),
  }
}

/** Follows a chain of primitives and returns the pose at the end. */
export function follow(start: Pose, parts: readonly Primitive[]): Pose {
  let pose = start
  for (const part of parts) pose = along(pose, part)
  return pose
}

/** The same chain travelled from its other end. */
export function reverseChain(parts: readonly Primitive[]): Primitive[] {
  return [...parts].reverse().map((p): Primitive => {
    if (p.kind === 'line') return p
    if (p.kind === 'arc') return { ...p, sweep: -p.sweep }
    return { kind: 'spiral', length: p.length, k0: -p.k1, k1: -p.k0 }
  })
}

export interface PathPoint {
  x: number
  y: number
  /** Distance along the chain from its start. */
  s: number
}

/** The chain as a polyline, close enough for drawing a spiral and for finding crossings. */
export function flatten(start: Pose, parts: readonly Primitive[], tolerance = 0.25): PathPoint[] {
  const points: PathPoint[] = [{ x: start.x, y: start.y, s: 0 }]
  let pose = start
  let s = 0
  for (const part of parts) {
    const length = primitiveLength(part)
    const k = maxCurvature(part)
    // Chord steps short enough that the curve never strays more than the tolerance.
    const wanted = k === 0 ? 1 : Math.max(2, Math.ceil(length / Math.sqrt((8 * tolerance) / k)))
    // Capped, so a nonsense segment in an imported file cannot ask for millions of points.
    const steps = Number.isFinite(wanted) ? Math.min(wanted, MAX_STEPS) : MAX_STEPS
    for (let i = 1; i <= steps; i++) {
      const p = along(pose, part, i / steps)
      points.push({ x: p.x, y: p.y, s: s + (length * i) / steps })
    }
    pose = along(pose, part)
    s += length
  }
  return points
}

const fmt = (n: number): string => {
  const r = Math.round(n * 1000) / 1000
  return Object.is(r, -0) ? '0' : String(r)
}

/** SVG path data for a chain of primitives starting at `start`. */
export function svgPath(start: Pose, parts: readonly Primitive[]): string {
  let pose = start
  let d = `M${fmt(pose.x)} ${fmt(pose.y)}`
  for (const part of parts) {
    const end = along(pose, part)
    if (part.kind === 'line') {
      d += `L${fmt(end.x)} ${fmt(end.y)}`
    } else if (part.kind === 'arc') {
      const large = Math.abs(part.sweep) > 180 ? 1 : 0
      const cw = part.sweep >= 0 ? 1 : 0
      d += `A${fmt(part.radius)} ${fmt(part.radius)} 0 ${large} ${cw} ${fmt(end.x)} ${fmt(end.y)}`
    } else {
      for (const p of flatten(pose, [part], 0.05).slice(1)) d += `L${fmt(p.x)} ${fmt(p.y)}`
    }
    pose = end
  }
  return d
}
