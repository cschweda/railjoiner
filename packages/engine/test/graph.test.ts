import { describe, expect, it } from 'vitest'
import { attachPlacement, buildGraph, findSnap, pieceEndpoints, type Placement } from '../src'
import { testIndex as index } from './helpers'

const S = 'test:S'
const C = 'test:C'
const flat = (part: string, x: number, y: number, rot = 0, z = [0, 0]): Placement => ({
  part,
  x,
  y,
  rot,
  z,
})

describe('joints', () => {
  it('are derived where ends coincide with opposed headings', () => {
    const graph = buildGraph({ a: flat(S, 0, 0), b: flat(S, 127, 0) }, index)
    expect(graph.joints).toEqual([{ a: 'a.1', b: 'b.0', gap: 0, angle: 0, exact: true }])
    expect(graph.openEnds.map((e) => e.id)).toEqual(['a.0', 'b.1'])
    expect(graph.loops).toBe(0)
  })

  it('use slack for a small gap and report it', () => {
    const graph = buildGraph({ a: flat(S, 0, 0), b: flat(S, 127.4, 0) }, index)
    expect(graph.joints).toHaveLength(1)
    expect(graph.slackJoints).toHaveLength(1)
    expect(graph.slackJoints[0]!.gap).toBeCloseTo(0.4, 9)
  })

  it('do not form across a gap wider than the slack', () => {
    expect(buildGraph({ a: flat(S, 0, 0), b: flat(S, 129, 0) }, index).joints).toEqual([])
  })

  it('do not form between ends that face the same way', () => {
    const graph = buildGraph({ a: flat(S, 0, 0), b: flat(S, 254, 0, 180) }, index)
    // b is reversed so that its end 0 sits on a's end 1, but pointing the same way as it.
    expect(pieceEndpoints('b', flat(S, 127, 0, 180), index.def(S)!)[0]!.heading).toBe(0)
    expect(buildGraph({ a: flat(S, 0, 0), b: flat(S, 127, 0, 180) }, index).joints).toEqual([])
    expect(graph.joints).toHaveLength(1)
  })

  it('do not form between track at different heights', () => {
    const graph = buildGraph({ a: flat(S, 0, 0), b: flat(S, 127, 0, 0, [20, 20]) }, index)
    expect(graph.joints).toEqual([])
  })

  it('give each end at most one partner', () => {
    const graph = buildGraph({ a: flat(S, 0, 0), b: flat(S, 127, 0), c: flat(S, 127.2, 0) }, index)
    expect(graph.joints).toHaveLength(1)
    expect(graph.joints[0]!.b).toBe('b.0')
  })

  it('list pieces whose part is unknown', () => {
    expect(buildGraph({ a: flat('nope:1', 0, 0) }, index).unknownPieces).toEqual(['a'])
  })
})

describe('attaching', () => {
  it('places a piece so the chosen connection point meets the open end', () => {
    const pieces: Record<string, Placement> = { a: flat(S, 0, 0) }
    const open = buildGraph(pieces, index).openEnds.find((e) => e.id === 'a.1')!
    pieces.b = attachPlacement(C, index.def(C)!, 0, open)
    pieces.c = attachPlacement(C, index.def(C)!, 1, buildGraph(pieces, index).endpoints.get('a.0')!)
    const graph = buildGraph(pieces, index)
    expect(graph.joints).toHaveLength(2)
    expect(graph.slackJoints).toEqual([])
    // Entered at point 0 the curve bends right (+y); joined by point 1 it bends the other way.
    expect(graph.endpoints.get('b.1')!.y).toBeGreaterThan(0)
    expect(graph.endpoints.get('c.0')!.y).toBeGreaterThan(0)
  })

  it('counts a closed circle as one loop', () => {
    const pieces: Record<string, Placement> = {}
    let cursor = { x: 0, y: 0, heading: 180, z: 0 }
    for (let i = 0; i < 12; i++) {
      pieces[`p${i}`] = attachPlacement(C, index.def(C)!, 0, cursor)
      cursor = pieceEndpoints(`p${i}`, pieces[`p${i}`]!, index.def(C)!)[1]!
    }
    const graph = buildGraph(pieces, index)
    expect(graph.loops).toBe(1)
    expect(graph.openEnds).toEqual([])
    expect(graph.slackJoints).toEqual([])
  })
})

describe('snapping', () => {
  it('finds the nearest open end that faces the dragged end', () => {
    const def = index.def(S)!
    const moving = pieceEndpoints('b', flat(S, 131, 3, 4), def)
    const targets = pieceEndpoints('a', flat(S, 0, 0), def)
    const snap = findSnap(moving, targets, 10, 15)
    expect(snap?.moving.id).toBe('b.0')
    expect(snap?.target.id).toBe('a.1')
    const snapped = attachPlacement(S, def, snap!.moving.index, snap!.target)
    expect(snapped).toMatchObject({ x: 127, y: 0, rot: 0 })
  })

  it('ignores ends that are too far or at the wrong angle', () => {
    const def = index.def(S)!
    const targets = pieceEndpoints('a', flat(S, 0, 0), def)
    expect(findSnap(pieceEndpoints('b', flat(S, 160, 0), def), targets, 10, 15)).toBeNull()
    expect(findSnap(pieceEndpoints('b', flat(S, 128, 0, 40), def), targets, 10, 15)).toBeNull()
  })
})
