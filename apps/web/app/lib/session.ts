import { reactive, ref, shallowRef } from 'vue'
import {
  DEFAULT_BUY_TEMPLATE,
  EMPTY_WIRING,
  LayoutStore,
  PartIndex,
  buildGraph,
  newLayout,
  parseLayout,
  parseLayoutText,
  renameLayout,
  serializeLayout,
  solveCircuit,
  validateLayout,
  type Catalog,
  type Circuit,
  type LayoutDocument,
  type TrackGraph,
} from '@railjoiner/engine'
import { catalogIndex, loadCatalog } from '@railjoiner/catalogs'
import { loadPremade } from '@railjoiner/layouts'
import type { EditorSelection, EditorView } from '~/editor/EditorView'
import * as db from './db'
import type { Units } from './units'

/**
 * The one open layout and everything around it: the engine store, loaded catalogs, the
 * derived track graph, inventory, settings and saving. The engine owns the document; Vue
 * sees a snapshot in a shallowRef that is replaced on each committed change.
 */

const SETTINGS_KEY = 'railjoiner-settings'
const LAST_KEY = 'railjoiner-last-layout'
const SAVE_DELAY = 300
/** A kept version is taken at most this often while editing. */
const VERSION_INTERVAL = 2 * 60 * 1000
/** After this many unexported changes the app suggests exporting a copy. */
export const EXPORT_NUDGE = 40

const blank = newLayout('blank', 'untitled layout')
const store = new LayoutStore(blank)
const loaded = new Map<string, Catalog>()

export const session = {
  store,
  ready: ref(false),
  /** A message when the app could not start or a file could not be read. */
  problem: ref<string | null>(null),
  /** Something the user should know about the open layout, such as a catalog update. */
  notice: ref<string | null>(null),
  doc: shallowRef<LayoutDocument>(blank),
  graph: shallowRef<TrackGraph>(buildGraph({ pieces: {}, flex: {} }, new PartIndex([]))),
  index: shallowRef(new PartIndex([])),
  /** Which pack feeds which rail, and the blocks the gaps divide the track into. */
  circuit: shallowRef<Circuit>(
    solveCircuit(
      buildGraph({ pieces: {}, flex: {} }, new PartIndex([])),
      {},
      EMPTY_WIRING,
      {},
      new PartIndex([]),
    ),
  ),
  /** How each turnout is set. Session state: not part of the document, never undone. */
  turnouts: shallowRef<Record<string, string>>({}),
  /** How each block and reversing switch is set. Session state too. */
  switches: shallowRef<Record<string, string>>({}),
  /** The track system shown in the part strip. */
  catalogId: ref(catalogIndex[0]!.id),
  /**
   * True when this tab may not change the layout: another tab has it open for writing, or the
   * saved layout has not finished opening yet. It starts true so that nothing typed in the
   * first moments lands on a blank layout that is about to be replaced.
   */
  readOnly: ref(true),
  layouts: ref<Awaited<ReturnType<typeof db.listLayouts>>>([]),
  versions: ref<db.VersionRecord[]>([]),
  inventory: ref<Record<string, number>>({}),
  /** The last thing that happened, shown in the status line and read by screen readers. */
  status: ref(''),
  selection: shallowRef<EditorSelection>({ piece: null, end: null, armed: null }),
  editor: shallowRef<EditorView | null>(null),
  exportedAt: ref<number | null>(null),
  changesSinceExport: ref(0),
  /** Whether the browser granted persistent storage; null until asked. */
  persisted: ref<boolean | null>(null),
  settings: reactive({
    units: 'in' as Units,
    /** 'search' for the default web search, or 'custom' for the user's own shop template. */
    shop: 'search' as 'search' | 'custom',
    customTemplate: '',
  }),
}

export const catalogChoices = catalogIndex.map(({ id, name }) => ({ id, name }))

export function buyTemplate(): string {
  const { shop, customTemplate } = session.settings
  return shop === 'custom' && /^https:\/\/\S+$/.test(customTemplate)
    ? customTemplate
    : DEFAULT_BUY_TEMPLATE
}

export function announce(message: string): void {
  // Clear first so repeating the same message is still announced.
  session.status.value = ''
  queueMicrotask(() => (session.status.value = message))
}

// ------------------------------------------------------------------ derived state

function solve(): void {
  const doc = session.doc.value
  session.circuit.value = solveCircuit(
    session.graph.value,
    doc.track.gaps,
    doc.wiring ?? EMPTY_WIRING,
    session.turnouts.value,
    session.index.value,
    session.switches.value,
  )
}

/** Moves a block or reversing switch. Kept with the session, like turnout positions. */
export function setSwitch(id: string, position: string): void {
  session.switches.value = { ...session.switches.value, [id]: position }
  solve()
  saveSession()
}

function saveSession(): void {
  void db
    .putSession(store.doc.id, {
      turnouts: session.turnouts.value,
      switches: session.switches.value,
    })
    .catch(() => {})
}

/** Throws a turnout. Kept with the session, not the document. */
export function setTurnout(id: string, route: string): void {
  session.turnouts.value = { ...session.turnouts.value, [id]: route }
  solve()
  saveSession()
}

/** The line style a piece is drawn in: one per block, so blocks never differ by color alone. */
export function blockStyle(itemId: string): 'heavy' | 'thin' | 'dashed' {
  const blocks = session.circuit.value.blocks
  if (blocks.length < 2) return 'heavy'
  const order = [...blocks].sort((a, b) => b.length - a.length)
  const at = order.findIndex((block) => block.includes(itemId))
  return (['heavy', 'thin', 'dashed'] as const)[Math.max(0, at) % 3]!
}

function refresh(doc: LayoutDocument): void {
  session.doc.value = doc
  session.graph.value = buildGraph(doc.track, session.index.value)
  solve()
}

async function ensureCatalogs(ids: readonly string[]): Promise<void> {
  const missing = ids.filter((id) => !loaded.has(id) && catalogIndex.some((c) => c.id === id))
  if (missing.length === 0) return
  for (const catalog of await Promise.all(missing.map(loadCatalog))) loaded.set(catalog.id, catalog)
  session.index.value = new PartIndex([...loaded.values()])
}

export async function selectCatalog(id: string): Promise<void> {
  await ensureCatalogs([id])
  session.catalogId.value = id
  refresh(store.doc)
  session.editor.value?.render()
}

// ------------------------------------------------------------------ saving

let saveTimer: ReturnType<typeof setTimeout> | null = null
let lastVersionAt = 0
let channel: BroadcastChannel | null = null
let releaseLock: (() => void) | null = null
let lockedId: string | null = null

/**
 * Saves the layout, and says so if it cannot. A save that fails must never fail silently:
 * the user would go on working on a layout that is not being kept.
 */
async function saveNow(): Promise<void> {
  try {
    await writeLayout()
  } catch (error) {
    session.problem.value =
      'This layout could not be saved in this browser, so recent changes are not being kept. ' +
      'Export a copy now to keep your work. ' +
      (error instanceof Error ? error.message : '')
  }
}

async function writeLayout(): Promise<void> {
  if (session.readOnly.value) return
  // A layout is plain data. Storing a plain copy means nothing a screen left inside it (a
  // reactive array, say) can make the browser's database refuse the whole layout.
  const doc = JSON.parse(JSON.stringify(store.doc)) as LayoutDocument
  // Belt and braces: never overwrite the stored copy with something that would not reopen.
  if (!validateLayout(doc).ok) {
    session.problem.value =
      'This layout could not be saved in its current state. The last saved copy has been kept.'
    return
  }
  const now = Date.now()
  if (session.persisted.value === null) {
    // Ask once, on the first save, so the browser does not evict the only copy. Firefox puts
    // the question to the person and may wait a long time for an answer, so the save never
    // waits for it: the answer is recorded when it comes.
    session.persisted.value = false
    void navigator.storage?.persist?.().then(
      (granted) => (session.persisted.value = granted),
      () => {},
    )
  }
  await db.putLayout({
    id: doc.id,
    name: doc.name,
    updatedAt: now,
    exportedAt: session.exportedAt.value,
    changesSinceExport: session.changesSinceExport.value,
    doc,
  })
  if (now - lastVersionAt > VERSION_INTERVAL) {
    lastVersionAt = now
    await db.addVersion({ layoutId: doc.id, savedAt: now, reason: 'autosave', doc })
    session.versions.value = await db.listVersions(doc.id)
  }
  // What was stashed on the way out of an earlier page is now older than the database.
  clearPending(doc.id)
  session.layouts.value = await db.listLayouts()
  channel?.postMessage({ type: 'saved', id: doc.id })
}

function scheduleSave(): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    void saveNow()
  }, SAVE_DELAY)
}

/**
 * A change made just before the page goes away. The browser's database writes in the
 * background and a page that is closing may not live to see the write finish, so on the way
 * out the unsaved layout is also put where a write cannot be cut short. The next time that
 * layout is opened, the copy is used if it is newer than what the database has.
 */
const PENDING_KEY = 'railjoiner-pending'

function stashPending(): void {
  if (!saveTimer || session.readOnly.value) return
  const doc = store.doc
  if (!validateLayout(doc).ok) return
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify({ id: doc.id, at: Date.now(), doc }))
  } catch {
    // Too big for this store, or storage is blocked: the background write is the only chance.
  }
}

/** The stashed copy of a layout, if there is one and it is newer than `savedAt`. Used once. */
function takePending(id: string, savedAt: number): LayoutDocument | null {
  try {
    const raw = localStorage.getItem(PENDING_KEY)
    if (!raw) return null
    const pending = JSON.parse(raw) as { id?: unknown; at?: unknown; doc?: unknown }
    if (pending.id !== id) return null
    localStorage.removeItem(PENDING_KEY)
    if (typeof pending.at !== 'number' || pending.at <= savedAt) return null
    const parsed = parseLayout(pending.doc)
    return parsed.ok && parsed.migratedFrom === null && parsed.doc.id === id ? parsed.doc : null
  } catch {
    return null
  }
}

function clearPending(id: string): void {
  try {
    const raw = localStorage.getItem(PENDING_KEY)
    if (raw && (JSON.parse(raw) as { id?: unknown }).id === id) {
      localStorage.removeItem(PENDING_KEY)
    }
  } catch {
    // Nothing to clear.
  }
}

/** Writes any pending change at once, for example before the page goes away. */
export async function flushSave(): Promise<void> {
  if (!saveTimer) return
  clearTimeout(saveTimer)
  saveTimer = null
  await saveNow()
}

/**
 * Nothing is kept that this build could not open again. A change that takes the layout past
 * a limit (too many pieces, a number out of range) is undone on the spot and never saved.
 */
let reverting = false

store.subscribe((change) => {
  if (change.kind === 'commit' && !reverting) {
    const valid = validateLayout(change.doc)
    if (!valid.ok) {
      reverting = true
      store.undo()
      reverting = false
      announce('that change would take the layout past what it can hold, so it was not made.')
      return
    }
  }
  refresh(change.doc)
  if (change.kind === 'replace' || reverting) return
  session.changesSinceExport.value++
  if (change.kind !== 'commit') announce(change.label)
  scheduleSave()
})

// ------------------------------------------------------------------ one writer per layout

function takeLock(id: string): Promise<void> {
  releaseLock?.()
  releaseLock = null
  lockedId = id
  const name = `railjoiner-layout-${id}`
  if (!navigator.locks) {
    session.readOnly.value = false
    return Promise.resolve()
  }
  const hold = () =>
    new Promise<void>((release) => {
      releaseLock = release
    })
  return new Promise((settled) => {
    void navigator.locks.request(name, { ifAvailable: true }, (lock) => {
      if (lock) {
        session.readOnly.value = false
        settled()
        return hold()
      }
      session.readOnly.value = true
      settled()
      // Wait in line: when the other tab closes, take over with its latest save.
      void navigator.locks.request(name, async () => {
        if (lockedId !== id) return
        await reloadFromDisk()
        session.readOnly.value = false
        announce('the other tab closed. this layout can be edited here now.')
        session.editor.value?.render()
        return hold()
      })
      return undefined
    })
  })
}

async function reloadFromDisk(): Promise<void> {
  const record = await db.getLayout(store.doc.id)
  const parsed = record && parseLayout(record.doc)
  if (!parsed?.ok) return
  await ensureCatalogs(Object.keys(parsed.doc.catalogs))
  store.replace(parsed.doc, 'updated from the other tab')
  session.editor.value?.render()
}

// ------------------------------------------------------------------ opening

function genId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  return 'lay_' + Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('')
}

async function show(doc: LayoutDocument, record?: db.LayoutRecord): Promise<void> {
  await flushSave()
  session.notice.value = null
  await ensureCatalogs([...Object.keys(doc.catalogs), session.catalogId.value])
  const used = Object.keys(doc.catalogs).find((id) => loaded.has(id))
  if (used) session.catalogId.value = used
  session.exportedAt.value = record?.exportedAt ?? null
  session.changesSinceExport.value = record?.changesSinceExport ?? 0
  lastVersionAt = Date.now()
  await takeLock(doc.id)
  const saved = (await db.getSession(doc.id).catch(() => null)) as {
    turnouts?: unknown
    switches?: unknown
  } | null
  const positions = (value: unknown): Record<string, string> =>
    value && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value).filter(
            (e): e is [string, string] => typeof e[1] === 'string' && e[1].length < 80,
          ),
        )
      : {}
  session.turnouts.value = positions(saved?.turnouts)
  session.switches.value = positions(saved?.switches)
  store.replace(doc)
  noteCatalogChanges()
  session.versions.value = await db.listVersions(doc.id)
  session.selection.value = { piece: null, end: null, armed: null }
  localStorage.setItem(LAST_KEY, doc.id)
  session.editor.value?.render()
  session.editor.value?.fit()
}

/**
 * When a layout was built against an older catalog, dimensions may have been corrected
 * since. Joints are always derived afresh, so say what the plan looks like now and record
 * the catalog versions it has been checked against.
 */
function noteCatalogChanges(): void {
  const doc = store.doc
  const updated: Record<string, number> = {}
  const names: string[] = []
  for (const [id, version] of Object.entries(doc.catalogs)) {
    const catalog = loaded.get(id)
    if (catalog && catalog.catalogVersion > version) {
      updated[id] = catalog.catalogVersion
      names.push(catalog.name)
    }
  }
  if (names.length === 0) return
  const graph = session.graph.value
  session.notice.value =
    `The ${names.join(' and ')} catalog has been updated since this layout was last saved. ` +
    `The plan now has ${graph.openEnds.length} open ends and ${graph.slackJoints.length} joints using slack. ` +
    'Check the list below for anything that no longer closes.'
  if (!session.readOnly.value) {
    store.replace({ ...doc, catalogs: { ...doc.catalogs, ...updated } })
    scheduleSave()
  }
}

export async function openLayout(id: string): Promise<boolean> {
  const record = await db.getLayout(id)
  if (!record) return false
  const parsed = parseLayout(record.doc)
  if (!parsed.ok) {
    session.problem.value = `"${record.name}" could not be opened. ${parsed.message}`
    return false
  }
  if (parsed.migratedFrom !== null) {
    // Keep the copy from before the migration so it can be rolled back.
    await db.addVersion({
      layoutId: id,
      savedAt: Date.now(),
      reason: 'before-migration',
      doc: record.doc,
    })
  }
  // A change made as the page was last closing may not have reached the database.
  const pending = parsed.migratedFrom === null ? takePending(id, record.updatedAt) : null
  await show(pending ?? parsed.doc, record)
  if (parsed.migratedFrom !== null || pending) scheduleSave()
  announce(`opened ${parsed.doc.name}`)
  return true
}

export async function createLayout(name = 'untitled layout'): Promise<void> {
  const doc = newLayout(genId(), name)
  await show(doc)
  await saveNow()
  announce('new layout')
}

/** Starts a new layout as a copy of a premade one. The copy is the user's own from then on. */
export async function openPremade(id: string, options: { scenery?: boolean } = {}): Promise<void> {
  const premade = await loadPremade(id, options)
  await show({ ...premade, id: genId() })
  await saveNow()
  announce(`opened ${premade.name} as a new layout`)
}

export function rename(name: string): void {
  store.commit('renamed layout', renameLayout(store.doc, name))
}

export async function restoreVersion(key: number): Promise<void> {
  const version = session.versions.value.find((v) => v.key === key)
  const parsed = version && parseLayout(version.doc)
  if (!parsed?.ok || session.readOnly.value) return
  await db.addVersion({
    layoutId: store.doc.id,
    savedAt: Date.now(),
    reason: 'before-restore',
    doc: store.doc,
  })
  store.replace({ ...parsed.doc, id: store.doc.id }, 'restored an earlier version')
  session.changesSinceExport.value++
  await saveNow()
  session.versions.value = await db.listVersions(store.doc.id)
  session.editor.value?.render()
  announce('restored an earlier version')
}

// ------------------------------------------------------------------ files

function download(filename: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const slug = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'layout'

export function downloadText(filename: string, text: string, type: string): void {
  download(filename, text, type)
}

export async function exportLayout(): Promise<void> {
  download(`${slug(store.doc.name)}.layout.json`, serializeLayout(store.doc), 'application/json')
  session.exportedAt.value = Date.now()
  session.changesSinceExport.value = 0
  if (!session.readOnly.value) await saveNow()
  announce('exported a copy of this layout')
}

export async function importLayout(file: File): Promise<boolean> {
  const parsed = parseLayoutText(await file.text())
  if (!parsed.ok) {
    session.problem.value = `${file.name} could not be imported. ${parsed.message}`
    announce(session.problem.value)
    return false
  }
  session.problem.value = null
  // An import never overwrites a layout already here: it arrives as its own copy.
  const taken = await db.getLayout(parsed.doc.id)
  const doc = taken ? { ...parsed.doc, id: genId() } : parsed.doc
  await show(doc)
  session.exportedAt.value = Date.now()
  await saveNow()
  announce(`imported ${doc.name}`)
  return true
}

// ------------------------------------------------------------------ inventory and settings

export async function setOwned(partId: string, count: number): Promise<void> {
  const n = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0
  const next = { ...session.inventory.value }
  if (n > 0) next[partId] = n
  else delete next[partId]
  session.inventory.value = next
  await db.setInventory(partId, n)
  channel?.postMessage({ type: 'inventory' })
}

export function saveSettings(): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(session.settings))
}

function loadSettings(): void {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Record<string, unknown>
    if (saved.units === 'in' || saved.units === 'mm') session.settings.units = saved.units
    if (saved.shop === 'search' || saved.shop === 'custom') session.settings.shop = saved.shop
    if (typeof saved.customTemplate === 'string')
      session.settings.customTemplate = saved.customTemplate
  } catch {
    // Unreadable settings fall back to the defaults.
  }
}

// ------------------------------------------------------------------ start

let starting: Promise<void> | null = null

/** Opens storage and the last layout. Safe to call from every page; it runs once. */
export function start(): Promise<void> {
  starting ??= (async () => {
    try {
      loadSettings()
      session.persisted.value = (await navigator.storage?.persisted?.()) ? true : null
      session.inventory.value = await db.getInventory()
      session.layouts.value = await db.listLayouts()
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel('railjoiner')
        channel.onmessage = async (event: MessageEvent<{ type: string; id?: string }>) => {
          if (event.data.type === 'inventory') session.inventory.value = await db.getInventory()
          if (event.data.type === 'saved') {
            session.layouts.value = await db.listLayouts()
            if (session.readOnly.value && event.data.id === store.doc.id) await reloadFromDisk()
          }
        }
      }
      addEventListener('pagehide', () => {
        stashPending()
        void flushSave()
      })
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') void flushSave()
      })
      const last = localStorage.getItem(LAST_KEY)
      const candidates = [last, ...session.layouts.value.map((l) => l.id)].filter(
        (id): id is string => Boolean(id),
      )
      let opened = false
      for (const id of candidates) {
        if (await openLayout(id)) {
          opened = true
          break
        }
      }
      if (!opened) await createLayout('my first layout')
      session.status.value = ''
    } catch (error) {
      session.problem.value =
        'Railjoiner could not open browser storage, so layouts cannot be saved here. ' +
        'Private browsing windows often block it. ' +
        (error instanceof Error ? error.message : '')
      await ensureCatalogs([session.catalogId.value])
      // Storage is unavailable, but the layout can still be worked on for this visit.
      session.readOnly.value = false
      refresh(store.doc)
    } finally {
      session.ready.value = true
    }
  })()
  return starting
}
