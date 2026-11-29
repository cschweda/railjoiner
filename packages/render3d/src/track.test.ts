import { describe, expect, it } from 'vitest'
import { PartIndex, buildGraph, newLayout, type Catalog, type Placement } from '@railjoiner/engine'
import { MAX_POINTS, TRACK, buildTrack } from './track'

const catalog: Catalog = {
  id: 'test',
  name: 'Test track',
  maker: 'Test',
  line: 'Code 80',
  catalogVersion: 1,
  parts: [
    {
      id: 'test:S',
      maker: 'Test',
      line: 'Code 80',
      partNumber: 'S',
      name: 'straight',
      nominal: 'straight',
      kind: 'track',
      geometry: { type: 'straight', length: 100 },
      soldAs: { packOf: 1 },
      upc: null,
      verified: true,
    },
    {
      id: 'test:C',
      maker: 'Test',
      line: 'Code 80',
      partNumber: 'C',
      name: 'curve',
      nominal: 'curve',
      kind: 'track',
      geometry: { type: 'curve', radius: 300, angle: 90 },
      soldAs: { packOf: 1 },
      upc: null,
      verified: true,
    },
  ],
}
const index = new PartIndex([catalog])
const graphOf = (pieces: Record<string, Placement>) => buildGraph({ pieces, flex: {} }, index)

describe('track meshes', () => {
  it('put a straight on the ground between its ends, with rails a gauge apart', () => {
    const { rails, roadbed, ties } = buildTrack(
      graphOf({ a: { part: 'test:S', x: 10, y: 20, rot: 0, z: [0, 0] } }),
    )
    const xs = rails.positions.filter((_, i) => i % 3 === 0)
    const ys = rails.positions.filter((_, i) => i % 3 === 1)
    const zs = rails.positions.filter((_, i) => i % 3 === 2)
    expect(Math.min(...xs)).toBeCloseTo(10, 6)
    expect(Math.max(...xs)).toBeCloseTo(110, 6)
    // Layout y becomes scene Z; the rails sit either side of the centerline.
    expect(Math.min(...zs)).toBeCloseTo(20 - TRACK.gauge / 2 - TRACK.railWidth / 2, 6)
    expect(Math.max(...zs)).toBeCloseTo(20 + TRACK.gauge / 2 + TRACK.railWidth / 2, 6)
    expect(Math.max(...ys)).toBeCloseTo(TRACK.roadbedHeight + TRACK.railHeight, 6)
    // A straight is one step: three strips of roadbed and six of rail, two triangles each.
    expect(roadbed.indices).toHaveLength(3 * 6)
    expect(rails.indices).toHaveLength(6 * 6)
    // The roadbed's top faces up: its first triangle's normal has a positive Y.
    const [i0, i1, i2] = roadbed.indices as [number, number, number]
    const v = (i: number) => roadbed.positions.slice(i * 3, i * 3 + 3) as [number, number, number]
    const [a, b, c] = [v(i0), v(i1), v(i2)]
    const normalY = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])
    expect(normalY).toBeGreaterThan(0)
    expect(ties).toHaveLength(Math.round(100 / TRACK.tieSpacing))
    expect(ties.every((t) => t.rot === 0)).toBe(true)
  })

  it('follow a curve and index only vertices that exist', () => {
    const { rails } = buildTrack(graphOf({ a: { part: 'test:C', x: 0, y: 0, rot: 0, z: [0, 0] } }))
    expect(rails.indices.length).toBeGreaterThan(36)
    expect(Math.max(...rails.indices)).toBeLessThan(rails.positions.length / 3)
    expect(rails.positions.every(Number.isFinite)).toBe(true)
  })

  it('raise track on a grade', () => {
    const { roadbed, ties } = buildTrack(
      graphOf({ a: { part: 'test:S', x: 0, y: 0, rot: 0, z: [0, 10] } }),
    )
    const ys = roadbed.positions.filter((_, i) => i % 3 === 1)
    expect(Math.max(...ys)).toBeCloseTo(10 + TRACK.roadbedHeight, 6)
    expect(ties.at(-1)!.z).toBeGreaterThan(ties[0]!.z)
  })

  it('stop at a budget for a plan made to be enormous, and say so', () => {
    const pieces: Record<string, Placement> = {}
    // Five thousand tight curves: far more points than any real layout.
    for (let i = 0; i < 5000; i++)
      pieces[`p${i}`] = { part: 'test:C', x: i, y: 0, rot: 0, z: [0, 0] }
    const built = buildTrack(graphOf(pieces))
    expect(built.complete).toBe(false)
    expect(built.rails.positions.length / 3).toBeLessThanOrEqual(MAX_POINTS * 12)
  })

  it('make nothing for an empty plan', () => {
    expect(buildTrack(graphOf({}))).toEqual({
      roadbed: { positions: [], indices: [] },
      rails: { positions: [], indices: [] },
      ties: [],
      support: { positions: [], indices: [] },
      complete: true,
    })
  })
})

describe('what holds raised track up', () => {
  const raised = () => {
    const doc = newLayout('r', 'r')
    doc.track.pieces.p1 = { part: 'test:S', x: 0, y: 0, rot: 0, z: [0, 0] }
    doc.track.pieces.p2 = { part: 'test:S', x: -100, y: 0, rot: 0, z: [20, 0] }
    doc.track.pieces.p3 = { part: 'test:S', x: -200, y: 0, rot: 0, z: [40, 20] }
    return buildGraph(doc.track, index)
  }

  it('is nothing for track on the table', () => {
    const doc = newLayout('f', 'f')
    doc.track.pieces.p1 = { part: 'test:S', x: 0, y: 0, rot: 0, z: [0, 0] }
    expect(buildTrack(buildGraph(doc.track, index)).support.indices).toHaveLength(0)
  })

  it('is a foam incline under the raised part, from the table to the track', () => {
    const { support } = buildTrack(raised())
    expect(support.indices.length).toBeGreaterThan(0)
    const heights = support.positions.filter((_, i) => i % 3 === 1)
    expect(Math.min(...heights)).toBe(0)
    expect(Math.max(...heights)).toBeCloseTo(40, 3)
  })

  it('is a pier at each raised joint when the layout stands on piers', () => {
    const { support } = buildTrack(raised(), 'piers')
    // Two joints, one of them raised: one pier of eight corners.
    expect(support.positions).toHaveLength(8 * 3)
    expect(Math.max(...support.positions.filter((_, i) => i % 3 === 1))).toBeCloseTo(20, 3)
  })
})
