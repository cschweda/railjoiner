import { cosd, follow, normalizeDeg, sind, type Primitive } from '../geometry'
import { inward, type Connection, type GeometrySpec, type PieceDef } from './model'

const ORIGIN: Connection = { x: 0, y: 0, heading: 180 }

function endOf(parts: Primitive[]): Connection {
  const end = follow(inward(ORIGIN), parts)
  return { x: end.x, y: end.y, heading: end.rot }
}

export function straight(length: number): PieceDef {
  const parts: Primitive[] = [{ kind: 'line', length }]
  return { connections: [ORIGIN, endOf(parts)], paths: [{ from: 0, to: 1, parts }] }
}

/**
 * A curve that bends right when entered at connection point 0. Joined by its other end it
 * bends left, so one part serves both directions.
 */
export function curve(radius: number, angle: number): PieceDef {
  const parts: Primitive[] = [{ kind: 'arc', radius, sweep: angle }]
  return { connections: [ORIGIN, endOf(parts)], paths: [{ from: 0, to: 1, parts }] }
}

export interface TurnoutParams {
  hand: 'left' | 'right'
  length: number
  divergeRadius: number
  divergeAngle: number
  divergeLead?: number
  divergeTail?: number
}

/** Connection 0 is the points, 1 the straight leg, 2 the diverging leg. */
export function turnout(p: TurnoutParams): PieceDef {
  const through: Primitive[] = [{ kind: 'line', length: p.length }]
  const diverge: Primitive[] = []
  if (p.divergeLead) diverge.push({ kind: 'line', length: p.divergeLead })
  diverge.push({
    kind: 'arc',
    radius: p.divergeRadius,
    sweep: p.hand === 'right' ? p.divergeAngle : -p.divergeAngle,
  })
  if (p.divergeTail) diverge.push({ kind: 'line', length: p.divergeTail })
  return {
    connections: [ORIGIN, endOf(through), endOf(diverge)],
    paths: [
      { from: 0, to: 1, parts: through },
      { from: 0, to: 2, parts: diverge },
    ],
    routes: { straight: [0], diverge: [1] },
    defaultRoute: 'straight',
  }
}

/** Two straight tracks crossing at their midpoints. Track A is 0 to 1, track B is 2 to 3. */
export function crossing(angle: number, lengthA: number, lengthB: number): PieceDef {
  const cx = lengthA / 2
  const hx = (lengthB / 2) * cosd(angle)
  const hy = (lengthB / 2) * sind(angle)
  return {
    connections: [
      ORIGIN,
      { x: lengthA, y: 0, heading: 0 },
      { x: cx - hx, y: -hy, heading: normalizeDeg(angle + 180) },
      { x: cx + hx, y: hy, heading: angle },
    ],
    paths: [
      { from: 0, to: 1, parts: [{ kind: 'line', length: lengthA }] },
      { from: 2, to: 3, parts: [{ kind: 'line', length: lengthB }] },
    ],
  }
}

/** A short track ending in a stop: one connection point and a stub of rail. */
export function bumper(length: number): PieceDef {
  return {
    connections: [ORIGIN],
    paths: [],
    stubs: [{ from: 0, parts: [{ kind: 'line', length }] }],
  }
}

/** Turns a catalog geometry description into piece data. */
export function buildPiece(spec: GeometrySpec): PieceDef {
  switch (spec.type) {
    case 'straight':
      return straight(spec.length)
    case 'curve':
      return curve(spec.radius, spec.angle)
    case 'turnout':
      return turnout(spec)
    case 'crossing':
      return crossing(spec.angle, spec.lengthA, spec.lengthB)
    case 'bumper':
      return bumper(spec.length)
    case 'flex':
      // A section straight out of the box. A laid run carries its own segments instead.
      return straight(spec.length)
    case 'explicit':
      return {
        connections: spec.connections,
        paths: spec.paths,
        routes: spec.routes,
        defaultRoute: spec.defaultRoute,
      }
  }
}
