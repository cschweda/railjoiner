import { describe, expect, it } from 'vitest'
import { EPS, JOIN_SLACK, PartIndex, validatePiece, type Catalog } from '@railjoiner/engine'
import { catalogIndex, catalogSchema } from './index'
import { atlasOval, atlasOvalWithSiding, katoOval, katoOvalWithSiding, layPlan } from './plans'

const catalogs: Catalog[] = await Promise.all(catalogIndex.map((c) => c.load()))
const index = new PartIndex(catalogs)

describe.each(catalogs)('$name catalog', (catalog) => {
  it('matches the schema', () => {
    expect(catalogSchema.safeParse(catalog).success).toBe(true)
  })

  it('has unique ids that carry the catalog id', () => {
    const ids = catalog.parts.map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id.startsWith(`${catalog.id}:`)).toBe(true)
  })

  it('gives every track part consistent geometry', () => {
    for (const part of catalog.parts) {
      if (part.kind === 'flex') {
        expect(index.flexLength(part.id), part.id).toBeGreaterThan(0)
        continue
      }
      if (part.kind !== 'track') {
        expect(part.geometry, part.id).toBeUndefined()
        continue
      }
      const def = index.def(part.id)
      expect(def, part.id).toBeDefined()
      expect(validatePiece(def!), part.id).toEqual([])
    }
  })

  it('points assortment pieces and joiners at parts that exist', () => {
    for (const part of catalog.parts) {
      if ('assortment' in part.soldAs) {
        expect(index.part(part.soldAs.assortment)?.kind, part.id).toBe('assortment')
      }
    }
    if (catalog.joiner) expect(index.part(catalog.joiner.part)?.kind).toBe('accessory')
  })

  it('explains every unverified entry', () => {
    for (const part of catalog.parts) {
      if (!part.verified) expect(part.notes, part.id).toBeTruthy()
    }
  })
})

describe('closed loops', () => {
  it.each([
    ['Atlas Code 80', atlasOval(), 20],
    ['Kato Unitrack', katoOval(), 12],
  ])('%s oval closes with zero gap', (_name, steps, count) => {
    const { pieces, graph } = layPlan(index, steps)
    expect(Object.keys(pieces)).toHaveLength(count)
    expect(graph.openEnds).toEqual([])
    expect(graph.loops).toBe(1)
    expect(graph.slackJoints).toEqual([])
    for (const joint of graph.joints) expect(joint.gap).toBeLessThanOrEqual(EPS)
  })

  it('Atlas Code 80 oval with passing siding: main line exact, siding within slack', () => {
    const { graph } = layPlan(index, atlasOvalWithSiding())
    expect(graph.openEnds).toEqual([])
    expect(graph.loops).toBe(2)
    // Only the joint where the siding meets the far turnout relies on slack.
    expect(graph.slackJoints).toHaveLength(1)
    expect(graph.slackJoints[0]!.gap).toBeLessThan(0.1)
    expect(graph.slackJoints[0]!.gap).toBeLessThanOrEqual(JOIN_SLACK.gap)
  })

  it('Kato Unitrack oval with passing siding: main line exact, siding within slack', () => {
    const { graph } = layPlan(index, katoOvalWithSiding())
    expect(graph.openEnds).toEqual([])
    expect(graph.loops).toBe(2)
    expect(graph.slackJoints).toHaveLength(1)
    expect(graph.slackJoints[0]!.gap).toBeLessThan(0.7)
  })
})
