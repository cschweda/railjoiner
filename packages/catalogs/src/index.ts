import { catalogSchema, type Catalog } from '@railjoiner/engine'

export { catalogSchema }

export interface CatalogEntry {
  id: string
  name: string
  /** Fetches the catalog file. Each track system is its own file, loaded when selected. */
  load: () => Promise<Catalog>
}

const parse = (mod: { default: unknown }): Catalog => catalogSchema.parse(mod.default)

/** The track systems that ship with the app, in the order they are offered. */
export const catalogIndex: readonly CatalogEntry[] = [
  {
    id: 'atlas-c80',
    name: 'Atlas Code 80',
    load: () => import('./atlas-c80.json').then(parse),
  },
  {
    id: 'kato-unitrack',
    name: 'Kato Unitrack',
    load: () => import('./kato-unitrack.json').then(parse),
  },
  {
    id: 'atlas-c55',
    name: 'Atlas Code 55',
    load: () => import('./atlas-c55.json').then(parse),
  },
  {
    id: 'peco-c55',
    name: 'Peco Code 55',
    load: () => import('./peco-c55.json').then(parse),
  },
]

/** Loads a catalog by id, or rejects if the id is not one that ships with the app. */
export function loadCatalog(id: string): Promise<Catalog> {
  const entry = catalogIndex.find((c) => c.id === id)
  if (!entry) return Promise.reject(new Error(`unknown catalog "${id}"`))
  return entry.load()
}

export * from './plans'
export * from './rolling'
export * from './structures'
