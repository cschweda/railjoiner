import { describe, expect, it } from 'vitest'
import {
  EPS,
  along,
  angleDiff,
  arcHeadingTo,
  chainLength,
  cutFlex,
  fitFlex,
  flatten,
  follow,
  maxCurvature,
  reverseChain,
  type Pose,
  type Primitive,
} from '../src'

const start: Pose = { x: 100, y: 50, rot: 20 }

/** Fits a run and checks that it really arrives where it was asked to. */
function fitted(end: Pose, minRadius = 200): Primitive[] {
  const fit = fitFlex(start, end, minRadius)
  expect(fit.ok, JSON.stringify(fit)).toBe(true)
  if (!fit.ok) return []
  const arrived = follow(start, fit.segments)
  expect(Math.hypot(arrived.x - end.x, arrived.y - end.y)).toBeLessThan(EPS)
  expect(Math.abs(angleDiff(arrived.rot, end.rot))).toBeLessThan(1e-7)
  expect(chainLength(fit.segments)).toBeCloseTo(fit.length, 9)
  return fit.segments
}

describe('spirals', () => {
  it('with constant curvature match an arc', () => {
    const arc = along({ x: 0, y: 0, rot: 0 }, { kind: 'arc', radius: 300, sweep: 40 })
    const length = (300 * 40 * Math.PI) / 180
    const spiral = along(
      { x: 0, y: 0, rot: 0 },
      { kind: 'spiral', length, k0: 1 / 300, k1: 1 / 300 },
    )
    expect(spiral.x).toBeCloseTo(arc.x, 9)
    expect(spiral.y).toBeCloseTo(arc.y, 9)
    expect(spiral.rot).toBeCloseTo(arc.rot, 9)
  })

  it('reverse to the same curve travelled the other way', () => {
    const parts: Primitive[] = [
      { kind: 'line', length: 40 },
      { kind: 'spiral', length: 120, k0: 0, k1: 1 / 250 },
      { kind: 'arc', radius: 250, sweep: -30 },
    ]
    const end = follow(start, parts)
    const back = follow({ x: end.x, y: end.y, rot: end.rot + 180 }, reverseChain(parts))
    expect(Math.hypot(back.x - start.x, back.y - start.y)).toBeLessThan(EPS)
    expect(Math.abs(angleDiff(back.rot, start.rot + 180))).toBeLessThan(1e-7)
  })

  it('flatten to points that stay on the curve', () => {
    const points = flatten({ x: 0, y: 0, rot: 0 }, [{ kind: 'arc', radius: 100, sweep: 90 }], 0.1)
    for (const p of points) expect(Math.abs(Math.hypot(p.x, p.y - 100) - 100)).toBeLessThan(1e-9)
    expect(points.at(-1)!.s).toBeCloseTo((Math.PI * 100) / 2, 9)
  })
})

describe('flattening', () => {
  it('is capped, however extreme the segment', () => {
    const points = flatten({ x: 0, y: 0, rot: 0 }, [{ kind: 'spiral', length: 1e5, k0: 1, k1: 1 }])
    expect(points.length).toBeLessThanOrEqual(2001)
  })
})

describe('fitting flex', () => {
  it('lays a straight run as a line', () => {
    const end = along(start, { kind: 'line', length: 300 })
    expect(fitted(end)).toEqual([{ kind: 'line', length: expect.closeTo(300, 9) }])
  })

  it('fits a bend, starting and ending with no curvature', () => {
    const end = along(start, { kind: 'arc', radius: 400, sweep: 60 })
    const segments = fitted(end)
    expect(segments).toHaveLength(3)
    const [first, , last] = segments as [Primitive, Primitive, Primitive]
    expect(first.kind === 'spiral' && first.k0).toBe(0)
    expect(last.kind === 'spiral' && last.k1).toBe(0)
    // Easing in and out means the tightest point is tighter than the plain arc would be.
    const k = Math.max(...segments.map(maxCurvature))
    expect(1 / k).toBeLessThan(400)
    expect(1 / k).toBeGreaterThan(200)
  })

  it('fits an S-bend onto a parallel line, straight through the middle', () => {
    const offset = along(
      { ...along(start, { kind: 'line', length: 400 }), rot: start.rot + 90 },
      {
        kind: 'line',
        length: 60,
      },
    )
    const segments = fitted({ x: offset.x, y: offset.y, rot: start.rot })
    const middle = segments[1]!
    expect(middle.kind).toBe('spiral')
    if (middle.kind === 'spiral') expect(Math.sign(middle.k0)).toBe(-Math.sign(middle.k1))
  })

  it('fits a half turn', () => {
    const end = along(start, { kind: 'arc', radius: 300, sweep: -180 })
    fitted(end, 150)
  })

  it('refuses a run tighter than the minimum radius, and says how tight', () => {
    const end = along(start, { kind: 'arc', radius: 120, sweep: 90 })
    const fit = fitFlex(start, end, 250)
    expect(fit).toMatchObject({ ok: false, reason: 'too-tight' })
    if (!fit.ok && fit.reason === 'too-tight') expect(fit.minRadius).toBeLessThan(120)
  })

  it('refuses two ends in the same place', () => {
    expect(fitFlex(start, { ...start, rot: 90 }, 200)).toEqual({ ok: false, reason: 'no-fit' })
  })

  it('aims a free end along a single arc', () => {
    const end = along(start, { kind: 'arc', radius: 350, sweep: 50 })
    expect(arcHeadingTo(start, end)).toBeCloseTo(end.rot, 9)
  })
})

describe('cutting flex', () => {
  it('uses whole sections first and reports what is left', () => {
    expect(cutFlex([1000], 762)).toEqual({
      sections: 2,
      offcuts: [expect.closeTo(524, 6)],
      innerJoints: 1,
    })
  })
  it('cuts short runs from one section and from offcuts', () => {
    const cut = cutFlex([300, 300, 500], 762)
    expect(cut.sections).toBe(2)
    expect(cut.innerJoints).toBe(0)
    expect(cut.offcuts.reduce((a, b) => a + b, 0)).toBeCloseTo(2 * 762 - 1100, 6)
  })
  it('needs nothing for no runs', () => {
    expect(cutFlex([], 762)).toEqual({ sections: 0, offcuts: [], innerJoints: 0 })
  })
})
