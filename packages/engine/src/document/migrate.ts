import { z } from 'zod'
import { CURRENT_VERSION, layoutSchema, type LayoutDocument } from './schema'

/**
 * Each step turns a document of version N into version N + 1. Steps are pure functions with a
 * fixture and a test each. See "Versions and migration" in docs/DESIGN.md.
 */
type Step = (doc: Record<string, unknown>) => Record<string, unknown>

const IN = 25.4
const asRecord = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
const asArray = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? (v as Record<string, unknown>[]) : []
const num = (v: unknown): number => (typeof v === 'number' ? v : 0)

/**
 * Version 0 is the pre-release shape from design draft 5: inches, arrays, stored joints,
 * turnout positions and owned inventory inside the document.
 */
const fromV0: Step = (doc) => {
  const track = asRecord(doc.track)
  const pieces: Record<string, unknown> = {}
  for (const p of asArray(track.pieces)) {
    const elev = num(p.elev) * IN
    pieces[String(p.id)] = {
      part: p.part,
      x: num(p.x) * IN,
      y: num(p.y) * IN,
      rot: num(p.rot),
      // Draft 5 had one height per piece. Two is right for straights and curves; a turnout's
      // third height is restored when the piece is next resolved against its catalog.
      z: [elev, elev],
    }
  }
  // Stored joints are dropped (they are derived now), except that an insulated one becomes a gap.
  const gaps: Record<string, unknown> = {}
  for (const j of asArray(track.joints)) {
    if (j.insulated === true) {
      const key = [String(j.a), String(j.b)].sort()[0]!
      gaps[key] = { rails: 'both' }
    }
  }
  const benchwork = asRecord(doc.benchwork)
  const scale = (v: unknown) => (typeof v === 'number' ? v * IN : v)
  const outline = Array.isArray(benchwork.outline)
    ? (benchwork.outline as unknown[]).map((pt) =>
        Array.isArray(pt) ? [num(pt[0]) * IN, num(pt[1]) * IN] : pt,
      )
    : benchwork.outline
  const catalogs: Record<string, number> = {}
  for (const p of Object.values(pieces)) {
    const part = String((p as { part: unknown }).part)
    if (part.includes(':')) catalogs[part.slice(0, part.indexOf(':'))] = 1
  }
  // `units`, `owned` and `track.turnoutState` are no longer part of a layout document.
  return {
    version: 1,
    id: typeof doc.id === 'string' ? doc.id : 'imported',
    name: typeof doc.name === 'string' ? doc.name : 'imported layout',
    scale: doc.scale ?? 'N',
    catalogs,
    benchwork: {
      ...benchwork,
      outline,
      railHeight: scale(benchwork.railHeight),
      crossMemberSpacing: scale(benchwork.crossMemberSpacing),
    },
    track: { pieces, flex: {}, gaps },
    ...(doc.wiring !== undefined ? { wiring: doc.wiring } : {}),
    ...(doc.terrain !== undefined ? { terrain: doc.terrain } : {}),
    ...(doc.scenery !== undefined ? { scenery: doc.scenery } : {}),
    ...(doc.roster !== undefined ? { roster: doc.roster } : {}),
  }
}

const STEPS: Record<number, Step> = { 0: fromV0 }

export type ParseResult =
  | { ok: true; doc: LayoutDocument; migratedFrom: number | null }
  | { ok: false; reason: 'not-a-layout' | 'newer' | 'invalid'; message: string }

/** A draft 5 document also said `version: 1`; its array of pieces gives it away. */
function versionOf(raw: Record<string, unknown>): number | null {
  if (Array.isArray(asRecord(raw.track).pieces)) return 0
  return typeof raw.version === 'number' && Number.isInteger(raw.version) ? raw.version : null
}

/** Validates a parsed JSON value as a layout, migrating older versions up to the current one. */
export function parseLayout(raw: unknown): ParseResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, reason: 'not-a-layout', message: 'This file is not a Railjoiner layout.' }
  }
  let doc = raw as Record<string, unknown>
  const from = versionOf(doc)
  if (from === null || from < 0) {
    return { ok: false, reason: 'not-a-layout', message: 'This file is not a Railjoiner layout.' }
  }
  if (from > CURRENT_VERSION) {
    return {
      ok: false,
      reason: 'newer',
      message:
        'This layout was saved by a newer version of Railjoiner. Reload the app to update it.',
    }
  }
  for (let v = from; v < CURRENT_VERSION; v++) {
    const step = STEPS[v]
    if (!step) {
      return { ok: false, reason: 'invalid', message: `No migration from version ${v}.` }
    }
    doc = step(doc)
  }
  const parsed = layoutSchema.safeParse(doc)
  if (!parsed.success) {
    return { ok: false, reason: 'invalid', message: z.prettifyError(parsed.error) }
  }
  return { ok: true, doc: parsed.data, migratedFrom: from < CURRENT_VERSION ? from : null }
}

/** Parses the text of a `.layout.json` file. */
export function parseLayoutText(text: string): ParseResult {
  try {
    return parseLayout(JSON.parse(text))
  } catch {
    return { ok: false, reason: 'not-a-layout', message: 'This file is not valid JSON.' }
  }
}

/** The text of a `.layout.json` file. */
export const serializeLayout = (doc: LayoutDocument): string => JSON.stringify(doc, null, 2) + '\n'
