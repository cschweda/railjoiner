import { describe, expect, it } from 'vitest'
import {
  EPS,
  along,
  angleDiff,
  cosd,
  follow,
  normalizeDeg,
  primitiveLength,
  sind,
  svgPath,
} from '../src'

describe('angles', () => {
  it('are exact at right angles', () => {
    expect(cosd(90)).toBe(0)
    expect(sind(180)).toBe(0)
    expect(cosd(-270)).toBe(0)
    expect(sind(-90)).toBe(-1)
  })
  it('normalize to (-180, 180]', () => {
    expect(normalizeDeg(270)).toBe(-90)
    expect(normalizeDeg(-180)).toBe(180)
    expect(angleDiff(10, 350)).toBe(20)
  })
})

describe('primitives', () => {
  it('a line advances along its heading', () => {
    expect(along({ x: 1, y: 2, rot: 90 }, { kind: 'line', length: 10 })).toEqual({
      x: 1,
      y: 12,
      rot: 90,
    })
  })
  it('a positive sweep bends right, toward +y on screen', () => {
    const end = along({ x: 0, y: 0, rot: 0 }, { kind: 'arc', radius: 100, sweep: 90 })
    expect(end.x).toBeCloseTo(100, 9)
    expect(end.y).toBeCloseTo(100, 9)
    expect(end.rot).toBe(90)
  })
  it('a negative sweep bends left', () => {
    const end = along({ x: 0, y: 0, rot: 0 }, { kind: 'arc', radius: 100, sweep: -90 })
    expect(end.y).toBeCloseTo(-100, 9)
  })
  it('twelve 30 degree arcs return to the start within EPS', () => {
    const arc = { kind: 'arc', radius: 279.4, sweep: 30 } as const
    const end = follow({ x: 5, y: 7, rot: 12 }, Array(12).fill(arc))
    expect(Math.hypot(end.x - 5, end.y - 7)).toBeLessThan(EPS)
    expect(angleDiff(end.rot, 12)).toBeCloseTo(0, 9)
  })
  it('measures arc length', () => {
    expect(primitiveLength({ kind: 'arc', radius: 100, sweep: -180 })).toBeCloseTo(Math.PI * 100, 9)
  })
  it('writes SVG path data', () => {
    expect(
      svgPath({ x: 0, y: 0, rot: 0 }, [
        { kind: 'line', length: 10 },
        { kind: 'arc', radius: 10, sweep: 90 },
      ]),
    ).toBe('M0 0L10 0A10 10 0 0 1 20 10')
  })
})
