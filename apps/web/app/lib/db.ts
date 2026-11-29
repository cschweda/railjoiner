import { openDB, type DBSchema, type IDBPDatabase } from 'idb'

/**
 * Browser storage, in three stores kept apart (see "Storage and data safety" in the design):
 * layouts (documents), inventory (track the user owns, shared by all layouts) and session
 * (per-layout view state; never part of undo). Kept versions sit beside the layouts.
 */

export interface LayoutRecord {
  id: string
  name: string
  updatedAt: number
  /** When the layout was last exported to a file, or null if never. */
  exportedAt: number | null
  /** Committed changes since the last export. */
  changesSinceExport: number
  /** The document as stored. Validated and migrated when opened. */
  doc: unknown
}

export interface VersionRecord {
  key?: number
  layoutId: string
  savedAt: number
  reason: 'autosave' | 'before-migration' | 'before-restore'
  doc: unknown
}

interface Schema extends DBSchema {
  layouts: { key: string; value: LayoutRecord }
  versions: { key: number; value: VersionRecord; indexes: { byLayout: string } }
  inventory: { key: string; value: number }
  session: { key: string; value: unknown }
}

/** How many earlier versions of each layout are kept. */
export const KEPT_VERSIONS = 5

let dbPromise: Promise<IDBPDatabase<Schema>> | null = null

function db(): Promise<IDBPDatabase<Schema>> {
  dbPromise ??= openDB<Schema>('railjoiner', 1, {
    upgrade(database) {
      database.createObjectStore('layouts', { keyPath: 'id' })
      const versions = database.createObjectStore('versions', {
        keyPath: 'key',
        autoIncrement: true,
      })
      versions.createIndex('byLayout', 'layoutId')
      database.createObjectStore('inventory')
      database.createObjectStore('session')
    },
  })
  return dbPromise
}

export async function listLayouts(): Promise<Omit<LayoutRecord, 'doc'>[]> {
  const all = await (await db()).getAll('layouts')
  return all
    .map(({ id, name, updatedAt, exportedAt, changesSinceExport }) => ({
      id,
      name,
      updatedAt,
      exportedAt,
      changesSinceExport,
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

export const getLayout = async (id: string): Promise<LayoutRecord | undefined> =>
  (await db()).get('layouts', id)

export const putLayout = async (record: LayoutRecord): Promise<void> => {
  await (await db()).put('layouts', record)
}

export async function listVersions(layoutId: string): Promise<VersionRecord[]> {
  const all = await (await db()).getAllFromIndex('versions', 'byLayout', layoutId)
  return all.sort((a, b) => b.savedAt - a.savedAt)
}

/** Stores a version and drops the oldest beyond the number kept. */
export async function addVersion(record: VersionRecord): Promise<void> {
  const database = await db()
  await database.add('versions', record)
  const all = await listVersions(record.layoutId)
  await Promise.all(all.slice(KEPT_VERSIONS).map((v) => database.delete('versions', v.key!)))
}

export async function getInventory(): Promise<Record<string, number>> {
  const database = await db()
  const [keys, values] = await Promise.all([
    database.getAllKeys('inventory'),
    database.getAll('inventory'),
  ])
  return Object.fromEntries(keys.map((key, i) => [key, values[i] ?? 0]))
}

export async function setInventory(partId: string, count: number): Promise<void> {
  const database = await db()
  if (count > 0) await database.put('inventory', count, partId)
  else await database.delete('inventory', partId)
}

export const getSession = async (layoutId: string): Promise<unknown> =>
  (await db()).get('session', layoutId)

export const putSession = async (layoutId: string, value: unknown): Promise<void> => {
  await (await db()).put('session', value, layoutId)
}
