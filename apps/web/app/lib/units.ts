export type Units = 'in' | 'mm'

/** A length for display. Documents store millimeters; inches are the default display. */
export function formatLength(mm: number, units: Units): string {
  if (units === 'mm') return `${Math.round(mm)} mm`
  const inches = mm / 25.4
  return `${Number(inches.toFixed(inches < 10 ? 2 : 1))} in`
}

/** The footprint of an outline, as "36 × 80 in". */
export function formatFootprint(
  outline: readonly (readonly [number, number])[],
  units: Units,
): string {
  const xs = outline.map((p) => p[0])
  const ys = outline.map((p) => p[1])
  const w = Math.max(...xs) - Math.min(...xs)
  const h = Math.max(...ys) - Math.min(...ys)
  const [a, b] = [Math.min(w, h), Math.max(w, h)]
  if (units === 'mm') return `${Math.round(a)} × ${Math.round(b)} mm`
  return `${Number((a / 25.4).toFixed(1))} × ${Number((b / 25.4).toFixed(1))} in`
}
