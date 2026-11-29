import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { catalogIndex, structureSpec } from '@railjoiner/catalogs'
import {
  PartIndex,
  buildGraph,
  layoutChecks,
  parseLayout,
  pointInOutline,
  rulesOf,
  sceneryChecks,
  serializeLayout,
  solveCircuit,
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

  it('comes with a scene that is on the table and clear of the track', () => {
    const terrain = doc.terrain!
    const scenery = doc.scenery!
    expect(sceneryChecks(graph, terrain, scenery, structureSpec, rulesOf(doc).clearance)).toEqual(
      [],
    )
    const on = (x: number, y: number) => pointInOutline(x, y, doc.benchwork.outline)
    for (const hill of Object.values(terrain.hills)) {
      for (const [x, y] of hill.layers[0]!) expect(on(x, y)).toBe(true)
    }
    for (const lake of Object.values(terrain.water)) {
      for (const [x, y] of lake.outline) expect(on(x, y)).toBe(true)
    }
    for (const s of Object.values(scenery.structures)) expect(on(s.x, s.y)).toBe(true)
    for (const t of Object.values(scenery.trees)) expect(on(t.x, t.y)).toBe(true)
    // Every layout has room for something.
    expect(
      Object.keys(terrain.hills).length +
        Object.keys(terrain.water).length +
        Object.keys(scenery.trees).length,
    ).toBeGreaterThan(0)
  })

  it('is wired so that every piece of track has power and nothing shorts', () => {
    const wiring = doc.wiring!
    const circuit = solveCircuit(graph, doc.track.gaps, wiring, {}, index)
    expect([...circuit.shorted]).toEqual([])
    // A siding behind a power-routing turnout is dead until the turnout is thrown, as on the
    // real thing, and a yard track may need some turnouts thrown and others not. So a piece
    // only counts as dead if none of these settings feeds it: all thrown, all thrown but
    // one, and all straight but one or two (the way into a track of a yard ladder).
    const turnouts = [...graph.items.values()].filter((i) => i.def?.routes).map((i) => i.id)
    const all = (way: string) => Object.fromEntries(turnouts.map((id) => [id, way]))
    const settings = [
      all('diverge'),
      ...turnouts.map((id) => ({ ...all('diverge'), [id]: 'straight' })),
      ...turnouts.flatMap((a, i) =>
        turnouts.slice(i).map((b) => ({ ...all('straight'), [a]: 'diverge', [b]: 'diverge' })),
      ),
    ]
    const others = settings.map((set) => solveCircuit(graph, doc.track.gaps, wiring, set, index))
    for (const other of others) expect([...other.shorted]).toEqual([])
    const dead = [...graph.items.values()]
      .filter((item) => item.def && item.def.paths.length > 0)
      .filter((item) =>
        item.def!.paths.every((_, k) =>
          [circuit, ...others].every((c) => c.supply(item.id, k) === null),
        ),
      )
      .map((item) => item.id)
    expect(dead).toEqual([])
    // Each train stands at a feeder of its own, and a second pack feeds track of its own.
    const feeders = Object.values(wiring.feeders)
    expect(feeders.length).toBeGreaterThanOrEqual(Object.keys(doc.roster ?? {}).length)
    for (const feeder of feeders) {
      expect(circuit.supply(feeder.at, 0)?.pack, `feeder at ${feeder.at}`).toBe(feeder.source)
    }
  })

  it('fits the table it is named for', () => {
    if (def.table?.minWidth) expect(entry.width).toBeCloseTo(def.table.minWidth, 3)
    if (def.table?.minDepth && def.shape === 'table') {
      expect(entry.depth).toBeCloseTo(def.table.minDepth, 3)
    }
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
