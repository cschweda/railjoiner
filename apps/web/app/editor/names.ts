import type { CatalogPart, PieceDef } from '@railjoiner/engine'

/** Catalog names abbreviate inches as "in"; say the word for screen readers. */
export const spoken = (name: string): string => name.replace(/\bin\b/g, 'inch')

/** "joined at both ends", "joined at 1 of 3 ends", "not joined". */
export function joinText(joined: number, total: number): string {
  if (joined === 0) return 'not joined'
  if (total === 1) return 'joined'
  if (joined === total) return total === 2 ? 'joined at both ends' : `joined at all ${total} ends`
  return `joined at ${joined} of ${total} ends`
}

/** The accessible name of a piece: what it is, its part number, and how it is joined. */
export function pieceLabel(part: CatalogPart, joined: number, total: number): string {
  return `${spoken(part.name)}, ${part.partNumber}, ${joinText(joined, total)}`
}

/** What pressing F just chose: how the ghost piece meets the open end. */
export function attachLabel(def: PieceDef, attach: number): string {
  if (def.routes) {
    const names = [
      'entering by the points',
      'entering by the straight leg',
      'entering by the diverging leg',
    ]
    return names[attach] ?? `entering by leg ${attach + 1}`
  }
  const first = def.paths[0]?.parts[0]
  if (def.connections.length === 2 && first?.kind === 'arc') {
    // Entered at point 0 a curve follows its sweep; entered at point 1 it mirrors.
    const right = first.sweep >= 0 ? attach === 0 : attach === 1
    return right ? 'bending right' : 'bending left'
  }
  return `joined by end ${attach + 1} of ${def.connections.length}`
}
