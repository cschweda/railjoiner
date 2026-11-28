import { catalogIdOf, type PartIndex } from '../catalog'
import type { Placement } from '../graph'
import type { Patch } from './patch'
import type { LayoutDocument } from './schema'

/** The next free id with the given prefix: p1, p2, ... */
export function nextId(existing: Readonly<Record<string, unknown>>, prefix: string): string {
  let max = 0
  for (const key of Object.keys(existing)) {
    if (!key.startsWith(prefix)) continue
    const n = Number(key.slice(prefix.length))
    if (Number.isInteger(n) && n > max) max = n
  }
  return `${prefix}${max + 1}`
}

/** Patches that add a piece, recording its catalog's version on first use. */
export function addPiece(
  doc: LayoutDocument,
  id: string,
  placement: Placement,
  index: PartIndex,
): Patch[] {
  const patches: Patch[] = [{ path: ['track', 'pieces', id], value: placement }]
  const catalogId = catalogIdOf(placement.part)
  const catalog = index.catalogs.get(catalogId)
  if (catalog && doc.catalogs[catalogId] === undefined) {
    patches.push({ path: ['catalogs', catalogId], value: catalog.catalogVersion })
  }
  return patches
}

/** Patches that move a piece to a new pose, keeping its part and heights. */
export function movePiece(
  doc: LayoutDocument,
  id: string,
  pose: { x: number; y: number; rot: number },
): Patch[] {
  const piece = doc.track.pieces[id]
  if (!piece) return []
  if (piece.x === pose.x && piece.y === pose.y && piece.rot === pose.rot) return []
  return [{ path: ['track', 'pieces', id], value: { ...piece, ...pose } }]
}

/** Patches that remove pieces, along with any gaps recorded on their endpoints. */
export function removePieces(doc: LayoutDocument, ids: readonly string[]): Patch[] {
  const patches: Patch[] = []
  for (const id of ids) {
    if (!doc.track.pieces[id]) continue
    patches.push({ path: ['track', 'pieces', id], value: undefined })
    for (const key of Object.keys(doc.track.gaps)) {
      if (key.slice(0, key.lastIndexOf('.')) === id) {
        patches.push({ path: ['track', 'gaps', key], value: undefined })
      }
    }
  }
  return patches
}

export function renameLayout(doc: LayoutDocument, name: string): Patch[] {
  const trimmed = name.trim()
  return trimmed && trimmed !== doc.name ? [{ path: ['name'], value: trimmed }] : []
}
