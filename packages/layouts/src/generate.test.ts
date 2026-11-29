import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { catalogIndex } from '@railjoiner/catalogs'
import {
  PartIndex,
  buildGraph,
  layoutChecks,
  parseLayout,
  rulesOf,
  serializeLayout,
  type Catalog,
} from '@railjoiner/engine'
import { buildPremade } from './build'
import { PREMADE } from './defs'
import { premadeIndex, premadeLoaders } from './index'

/**
 * The files in `data/` are generated from `defs.ts`. This test builds each layout, checks it,
 * and compares it with the file on disk. Run `pnpm --filter @railjoiner/layouts generate` to
 * rewrite the files after changing a definition or a catalog.
 */
const update = process.env.UPDATE_LAYOUTS === '1'
const dir = fileURLToPath(new URL('./data/', import.meta.url))
const catalogs: Catalog[] = await Promise.all(catalogIndex.map((c) => c.load()))
const index = new PartIndex(catalogs)
const built = PREMADE.map((def) => ({ def, ...buildPremade(def, index) }))

function check(file: string, text: string): void {
  const path = dir + file
  if (update) {
    mkdirSync(dir, { recursive: true })
    writeFileSync(path, text)
  }
  expect(existsSync(path), `${file} is missing: run the generate script`).toBe(true)
  expect(readFileSync(path, 'utf8'), `${file} is out of date: run the generate script`).toBe(text)
}

describe.each(built)('$def.id', ({ def, doc, entry }) => {
  const graph = buildGraph(doc.track, index)

  it('is a valid layout document', () => {
    expect(parseLayout(JSON.parse(serializeLayout(doc)))).toMatchObject({
      ok: true,
      migratedFrom: null,
    })
  })

  it('closes, with no open ends', () => {
    expect(graph.openEnds).toEqual([])
    if (def.shape !== 'shelf' && !def.pointToPoint) expect(graph.loops).toBeGreaterThanOrEqual(1)
    expect(graph.unknownPieces).toEqual([])
    expect(graph.slackJoints).toHaveLength(def.slackJoints ?? 0)
  })

  it('passes every layout check on its own tabletop', () => {
    // A turnout over a cross member is advice about the frame, which the builder can shift;
    // it is not a fault in the track plan.
    const problems = layoutChecks(graph, rulesOf(doc), doc.benchwork).filter(
      (c) => c.kind !== 'slack' && c.kind !== 'cross-member',
    )
    expect(problems).toEqual([])
  })

  it('matches its generated file and has a loader', () => {
    check(`${def.id}.layout.json`, serializeLayout(doc))
    expect(premadeLoaders[def.id], `add ${def.id} to premadeLoaders`).toBeTypeOf('function')
    expect(entry.pieces).toBe(def.steps.length + (def.flex?.length ?? 0))
  })
})

describe('the index', () => {
  it('matches the generated file and lists every layout once', () => {
    check(
      'index.json',
      JSON.stringify(
        built.map((b) => b.entry),
        null,
        2,
      ) + '\n',
    )
    expect(new Set(PREMADE.map((d) => d.id)).size).toBe(PREMADE.length)
    expect(update || premadeIndex.map((e) => e.id)).toEqual(update || PREMADE.map((d) => d.id))
  })
})
