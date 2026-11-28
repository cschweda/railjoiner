import { describe, expect, it } from 'vitest'
import {
  buildPiece,
  crossing,
  curve,
  geometrySpecSchema,
  straight,
  turnout,
  validatePiece,
} from '../src'

describe('constructors', () => {
  it('build consistent pieces', () => {
    const pieces = [
      straight(127),
      curve(279.4, 30),
      turnout({ hand: 'left', length: 127, divergeRadius: 482.6, divergeAngle: 15 }),
      turnout({
        hand: 'right',
        length: 186,
        divergeRadius: 718,
        divergeAngle: 15,
        divergeLead: 10,
        divergeTail: 5,
      }),
      crossing(30, 100, 100),
      crossing(90, 80, 60),
    ]
    for (const piece of pieces) expect(validatePiece(piece)).toEqual([])
  })

  it('put a right-hand diverging leg on the right, a left-hand one on the left', () => {
    const right = turnout({ hand: 'right', length: 127, divergeRadius: 482.6, divergeAngle: 15 })
    const left = turnout({ hand: 'left', length: 127, divergeRadius: 482.6, divergeAngle: 15 })
    expect(right.connections[2]!.y).toBeGreaterThan(0)
    expect(left.connections[2]!.y).toBeLessThan(0)
    expect(right.routes).toEqual({ straight: [0], diverge: [1] })
  })

  it('cross two tracks at their midpoints', () => {
    const x = crossing(90, 80, 60)
    expect(x.connections[2]).toMatchObject({ x: 40, y: -30 })
    expect(x.connections[3]).toMatchObject({ x: 40, y: 30, heading: 90 })
  })
})

describe('bumpers', () => {
  it('have one connection point and a stub of rail', () => {
    const piece = buildPiece({ type: 'bumper', length: 50 })
    expect(piece.connections).toHaveLength(1)
    expect(piece.paths).toEqual([])
    expect(piece.stubs).toEqual([{ from: 0, parts: [{ kind: 'line', length: 50 }] }])
    expect(validatePiece(piece)).toEqual([])
  })
})

describe('explicit pieces', () => {
  it('are accepted as data and checked', () => {
    const spec = geometrySpecSchema.parse({
      type: 'explicit',
      connections: [
        { x: 0, y: 0, heading: 180 },
        { x: 100, y: 0, heading: 0 },
      ],
      paths: [{ from: 0, to: 1, parts: [{ kind: 'line', length: 100 }] }],
    })
    expect(validatePiece(buildPiece(spec))).toEqual([])
  })

  it('report a path that misses its connection point', () => {
    const problems = validatePiece({
      connections: [
        { x: 0, y: 0, heading: 180 },
        { x: 100, y: 0, heading: 0 },
      ],
      paths: [{ from: 0, to: 1, parts: [{ kind: 'line', length: 99 }] }],
    })
    expect(problems).toHaveLength(1)
  })
})
