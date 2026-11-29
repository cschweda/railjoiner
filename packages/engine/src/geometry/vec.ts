/**
 * Plane geometry in millimeters and degrees.
 *
 * Coordinates are screen-style: x to the right, y down. A heading of 0 points along +x and
 * positive angles turn clockwise on screen, so a positive sweep is a right-hand bend.
 */

export interface Vec {
  x: number
  y: number
}

/** A position with a direction. `rot` is a heading in degrees. */
export interface Pose extends Vec {
  rot: number
}

const RAD = Math.PI / 180

/** Exact sine and cosine at multiples of 90 degrees, so right angles stay right. */
export function cosd(deg: number): number {
  const m = (((deg % 360) + 360) % 360) / 90
  if (m === 0) return 1
  if (m === 1 || m === 3) return 0
  if (m === 2) return -1
  return Math.cos(deg * RAD)
}

export function sind(deg: number): number {
  const m = (((deg % 360) + 360) % 360) / 90
  if (m === 0 || m === 2) return 0
  if (m === 1) return 1
  if (m === 3) return -1
  return Math.sin(deg * RAD)
}

export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y })
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y })
export const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y)

export function rotate(v: Vec, deg: number): Vec {
  const c = cosd(deg)
  const s = sind(deg)
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c }
}

/** Normalizes an angle to the range (-180, 180]. */
export function normalizeDeg(deg: number): number {
  let d = deg % 360
  if (d > 180) d -= 360
  if (d <= -180) d += 360
  return d
}

/** The smallest signed turn from heading `b` to heading `a`. */
export const angleDiff = (a: number, b: number): number => normalizeDeg(a - b)

/** Places a point given in a local frame into the frame `pose` sits in. */
export function toWorld(pose: Pose, local: Vec): Vec {
  return add(pose, rotate(local, pose.rot))
}

/** Places a local pose into the frame `parent` sits in. */
export function compose(parent: Pose, local: Pose): Pose {
  const p = toWorld(parent, local)
  return { x: p.x, y: p.y, rot: normalizeDeg(parent.rot + local.rot) }
}
