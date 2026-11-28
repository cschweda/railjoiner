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

export type Primitive = Line | Arc

export function primitiveLength(p: Primitive): number {
  return p.kind === 'line' ? p.length : (p.radius * Math.abs(p.sweep) * Math.PI) / 180
}

/** The pose reached after travelling a fraction `t` (0 to 1) of the primitive from `start`. */
export function along(start: Pose, p: Primitive, t = 1): Pose {
  if (p.kind === 'line') {
    return {
      x: start.x + p.length * t * cosd(start.rot),
      y: start.y + p.length * t * sind(start.rot),
      rot: start.rot,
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
    } else {
      const large = Math.abs(part.sweep) > 180 ? 1 : 0
      const cw = part.sweep >= 0 ? 1 : 0
      d += `A${fmt(part.radius)} ${fmt(part.radius)} 0 ${large} ${cw} ${fmt(end.x)} ${fmt(end.y)}`
    }
    pose = end
  }
  return d
}
