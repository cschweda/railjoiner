import { z } from 'zod'
import {
  EPS,
  EPS_ANGLE,
  angleDiff,
  dist,
  follow,
  normalizeDeg,
  type Pose,
  type Primitive,
} from '../geometry'

/**
 * A track piece as plain data, in its own coordinates. See "Pieces" in docs/DESIGN.md.
 *
 * Connection point 0 is the origin, with the piece extending along +x. Rail `a` is on the
 * left and rail `b` on the right when looking along the piece from connection point 0.
 */
export interface Connection {
  x: number
  y: number
  /** The direction pointing out of the piece at this end. */
  heading: number
}

/** A centerline between two connection points, as a chain starting at `from`. */
export interface TrackPath {
  from: number
  to: number
  parts: Primitive[]
}

export interface PieceDef {
  connections: Connection[]
  paths: TrackPath[]
  /** Dead-end track that leaves a connection point and stops, as on a bumper. Drawn, not travelled. */
  stubs?: { from: number; parts: Primitive[] }[]
  /** For pieces with moving parts: state name to the indices of the paths it connects. */
  routes?: Record<string, number[]>
  defaultRoute?: string
}

/**
 * Bounds on every number in a piece. A layout is a file anyone can hand you, so its numbers
 * are limited to what a model railroad could plausibly need: lengths and radii up to 100 m,
 * curvature no tighter than a 1 mm radius.
 */
export const MAX_LENGTH = 100_000
const positive = z.number().positive().max(MAX_LENGTH)
const finite = z.number().min(-MAX_LENGTH).max(MAX_LENGTH)
const angle = z.number().min(-3600).max(3600)
const curvature = z.number().min(-1).max(1)

export const primitiveSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('line'), length: positive }),
  z.strictObject({ kind: z.literal('arc'), radius: positive, sweep: angle }),
  z.strictObject({ kind: z.literal('spiral'), length: positive, k0: curvature, k1: curvature }),
])

/** How a catalog describes a piece: a constructor and its numbers, or explicit data. */
export const geometrySpecSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('straight'), length: positive }),
  z.strictObject({ type: z.literal('curve'), radius: positive, angle: positive }),
  z.strictObject({
    type: z.literal('turnout'),
    hand: z.enum(['left', 'right']),
    length: positive,
    divergeRadius: positive,
    divergeAngle: positive,
    /** Straight track before the diverging arc starts. */
    divergeLead: z.number().nonnegative().optional(),
    /** Straight track after the diverging arc ends. */
    divergeTail: z.number().nonnegative().optional(),
  }),
  z.strictObject({
    type: z.literal('crossing'),
    angle: positive,
    lengthA: positive,
    lengthB: positive,
  }),
  /** A short track that ends in a stop. It has one connection point. */
  z.strictObject({ type: z.literal('bumper'), length: positive }),
  /** Flex track: sold by the section, shaped where it is laid. It has no fixed geometry. */
  z.strictObject({ type: z.literal('flex'), length: positive }),
  z.strictObject({
    type: z.literal('explicit'),
    connections: z.array(z.strictObject({ x: finite, y: finite, heading: finite })).min(1),
    paths: z.array(
      z.strictObject({
        from: z.number().int().nonnegative(),
        to: z.number().int().nonnegative(),
        parts: z.array(primitiveSchema).min(1),
      }),
    ),
    routes: z.record(z.string(), z.array(z.number().int().nonnegative())).optional(),
    defaultRoute: z.string().optional(),
  }),
])

export type GeometrySpec = z.infer<typeof geometrySpecSchema>

/** The pose of travel into the piece at a connection point. */
export function inward(c: Connection): Pose {
  return { x: c.x, y: c.y, rot: normalizeDeg(c.heading + 180) }
}

/**
 * Checks that every path really ends at the connection point it names, heading outward.
 * Returns a list of problems; empty means the piece is consistent.
 */
export function validatePiece(def: PieceDef): string[] {
  const problems: string[] = []
  def.paths.forEach((path, i) => {
    const from = def.connections[path.from]
    const to = def.connections[path.to]
    if (!from || !to) {
      problems.push(`path ${i} names a connection point that does not exist`)
      return
    }
    const end = follow(inward(from), path.parts)
    if (dist(end, to) > EPS) {
      problems.push(
        `path ${i} ends ${dist(end, to).toExponential(2)} mm from connection ${path.to}`,
      )
    }
    if (Math.abs(angleDiff(end.rot, to.heading)) > EPS_ANGLE) {
      problems.push(`path ${i} arrives at connection ${path.to} with the wrong heading`)
    }
  })
  for (const stub of def.stubs ?? []) {
    if (!def.connections[stub.from])
      problems.push('a stub names a connection point that does not exist')
  }
  for (const [name, indices] of Object.entries(def.routes ?? {})) {
    if (indices.some((i) => !def.paths[i])) problems.push(`route "${name}" names a missing path`)
  }
  if (def.defaultRoute && !def.routes?.[def.defaultRoute]) {
    problems.push(`default route "${def.defaultRoute}" is not defined`)
  }
  const origin = def.connections[0]
  if (origin && (origin.x !== 0 || origin.y !== 0)) {
    problems.push('connection point 0 must be the origin')
  }
  return problems
}
