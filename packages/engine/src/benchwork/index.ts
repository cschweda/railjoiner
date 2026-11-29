import { cutFlex, type FlexCut } from '../flex'
import {
  BRACE_LENGTH,
  BRACKET_SPACING,
  CASTER_HEIGHT,
  LEG_SPAN,
  LUMBER,
  SHEET,
  STOCK_LENGTH,
  STYLES,
  type Lumber,
  type StyleId,
} from './styles'

export * from './styles'

export type Point = [number, number]

/** The benchwork part of a layout document. */
export interface Benchwork {
  type: StyleId
  /** The tabletop outline, clockwise on screen, in millimeters. */
  outline: Point[]
  railHeight: number
  crossMemberSpacing: number
  lumber: Lumber
  legs: Lumber
  /** Indices of outline edges you can stand at. Absent means every edge. */
  reachable?: number[]
  /** The room or furniture the layout has to fit in, if the user has said. */
  space?: { width: number; depth: number }
  /**
   * For a coffee table: the clear height from the ground of the layout to the underside of
   * the glass. Absent means the default, 6 in.
   */
  clearHeight?: number
}

export interface Board {
  lumber: Lumber
  role: 'rail' | 'cross member' | 'leg' | 'brace'
  /** The cut length. */
  length: number
  /** Where it sits in the top view, along its centerline. Legs and braces have a point only. */
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface Frame {
  boards: Board[]
  /** Leg positions, for the drawing. */
  legs: { x: number; y: number }[]
  /** Bracket positions along the wall edges, for a shelf. */
  brackets: { x: number; y: number }[]
  /** True when the outline has sloping edges, so only the rails could be laid out. */
  partial: boolean
}

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
  width: number
  depth: number
}

export function boundsOf(outline: readonly Point[]): Bounds {
  const xs = outline.map((p) => p[0])
  const ys = outline.map((p) => p[1])
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  const maxX = Math.max(...xs)
  const maxY = Math.max(...ys)
  return { minX, minY, maxX, maxY, width: maxX - minX, depth: maxY - minY }
}

/** The area of the outline, by the shoelace formula. */
export function areaOf(outline: readonly Point[]): number {
  let twice = 0
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length]!
    twice += p[0] * q[1] - q[0] * p[1]
  })
  return Math.abs(twice) / 2
}

export function pointInOutline(x: number, y: number, outline: readonly Point[]): boolean {
  let inside = false
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length]!
    if (p[1] > y !== q[1] > y && x < ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]) + p[0]) {
      inside = !inside
    }
  })
  return inside
}

function distanceToSegment(x: number, y: number, a: Point, b: Point): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const lengthSquared = dx * dx + dy * dy
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / lengthSquared))
  return Math.hypot(x - (a[0] + t * dx), y - (a[1] + t * dy))
}

/** The outline's edges as pairs of points, in order. */
export const edgesOf = (outline: readonly Point[]): [Point, Point][] =>
  outline.map((p, i) => [p, outline[(i + 1) % outline.length]!])

/** How far a point is from the nearest edge you can stand at. */
export function reachTo(x: number, y: number, benchwork: Benchwork): number {
  const edges = edgesOf(benchwork.outline)
  const reachable = benchwork.reachable ?? edges.map((_, i) => i)
  let nearest = Infinity
  for (const i of reachable) {
    const edge = edges[i]
    if (edge) nearest = Math.min(nearest, distanceToSegment(x, y, edge[0], edge[1]))
  }
  return nearest
}

/** Whether the tabletop fits a space, turned either way. */
export function fitsIn(
  outline: readonly Point[],
  space: { width: number; depth: number },
): boolean {
  const b = boundsOf(outline)
  const eps = 0.5
  return (
    (b.width <= space.width + eps && b.depth <= space.depth + eps) ||
    (b.width <= space.depth + eps && b.depth <= space.width + eps)
  )
}

const TOLERANCE = 0.01

/**
 * Lays out the frame under the tabletop: rails round the outline, cross members across the
 * short way at the chosen spacing, and legs or brackets to hold it up.
 */
export function buildFrame(benchwork: Benchwork): Frame {
  const style = STYLES[benchwork.type]
  const boards: Board[] = []
  const legs: { x: number; y: number }[] = []
  const brackets: { x: number; y: number }[] = []
  if (!style.frame) return { boards, legs, brackets, partial: false }

  const outline = benchwork.outline
  const edges = edgesOf(outline)
  const t = LUMBER[benchwork.lumber].thickness
  const b = boundsOf(outline)
  const square = edges.every(
    ([p, q]) => Math.abs(p[0] - q[0]) < TOLERANCE || Math.abs(p[1] - q[1]) < TOLERANCE,
  )
  // Cross members run the short way; the rails that run the long way are cut full length
  // and the others fit between them.
  const crossRunsAlongY = b.width >= b.depth

  for (const [p, q] of edges) {
    const length = Math.hypot(q[0] - p[0], q[1] - p[1])
    const alongX = Math.abs(p[1] - q[1]) < TOLERANCE
    const full = !square || alongX === crossRunsAlongY
    boards.push({
      lumber: benchwork.lumber,
      role: 'rail',
      length: full ? length : Math.max(0, length - 2 * t),
      x1: p[0],
      y1: p[1],
      x2: q[0],
      y2: q[1],
    })
  }

  if (square && benchwork.crossMemberSpacing > 0) {
    // Scan across the long axis; at each position, the outline cuts the line into spans.
    const [lo, hi] = crossRunsAlongY ? [b.minX, b.maxX] : [b.minY, b.maxY]
    const railPositions = edges
      .filter(([p, q]) =>
        crossRunsAlongY ? Math.abs(p[0] - q[0]) < TOLERANCE : Math.abs(p[1] - q[1]) < TOLERANCE,
      )
      .map(([p]) => (crossRunsAlongY ? p[0] : p[1]))
    const count = Math.min(500, Math.floor((hi - lo) / benchwork.crossMemberSpacing))
    for (let k = 1; k <= count; k++) {
      const at = lo + k * benchwork.crossMemberSpacing
      if (railPositions.some((r) => Math.abs(r - at) < 2 * t)) continue
      const cuts: number[] = []
      for (const [p, q] of edges) {
        const [a0, a1, c] = crossRunsAlongY ? [p[0], q[0], p[1]] : [p[1], q[1], p[0]]
        const same = crossRunsAlongY ? Math.abs(p[1] - q[1]) : Math.abs(p[0] - q[0])
        if (same < TOLERANCE && at > Math.min(a0, a1) && at < Math.max(a0, a1)) cuts.push(c)
      }
      cuts.sort((m, n) => m - n)
      for (let i = 0; i + 1 < cuts.length; i += 2) {
        const from = cuts[i]!
        const to = cuts[i + 1]!
        boards.push({
          lumber: benchwork.lumber,
          role: 'cross member',
          length: Math.max(0, to - from - 2 * t),
          x1: crossRunsAlongY ? at : from,
          y1: crossRunsAlongY ? from : at,
          x2: crossRunsAlongY ? at : to,
          y2: crossRunsAlongY ? to : at,
        })
      }
    }
  }

  if (style.support === 'legs' || style.support === 'casters') {
    // A leg at every corner, and more along any edge too long to span.
    for (const [p, q] of edges) {
      const length = Math.hypot(q[0] - p[0], q[1] - p[1])
      const spans = Math.max(1, Math.ceil(length / LEG_SPAN - 1e-9))
      for (let k = 0; k < spans; k++) {
        legs.push({ x: p[0] + ((q[0] - p[0]) * k) / spans, y: p[1] + ((q[1] - p[1]) * k) / spans })
      }
    }
    const top = benchwork.railHeight - style.foam - style.plywood
    const legLength = Math.max(0, top - (style.support === 'casters' ? CASTER_HEIGHT : 0))
    for (const leg of legs) {
      boards.push({
        lumber: benchwork.legs,
        role: 'leg',
        length: legLength,
        x1: leg.x,
        y1: leg.y,
        x2: leg.x,
        y2: leg.y,
      })
      // Braces only earn their place on legs long enough to rack.
      if (legLength > BRACE_LENGTH) {
        boards.push({
          lumber: '1x2',
          role: 'brace',
          length: BRACE_LENGTH,
          x1: leg.x,
          y1: leg.y,
          x2: leg.x,
          y2: leg.y,
        })
      }
    }
  }

  if (style.support === 'brackets') {
    // Brackets go on the wall edges: the ones you cannot stand at.
    const reachable = new Set(benchwork.reachable ?? [])
    edges.forEach(([p, q], i) => {
      if (reachable.has(i) || (benchwork.reachable === undefined && i !== 0)) return
      const length = Math.hypot(q[0] - p[0], q[1] - p[1])
      const count = Math.min(200, Math.floor(length / BRACKET_SPACING) + 1)
      for (let k = 0; k < count; k++) {
        const along = count === 1 ? 0.5 : k / (count - 1)
        brackets.push({ x: p[0] + (q[0] - p[0]) * along, y: p[1] + (q[1] - p[1]) * along })
      }
    })
  }

  return { boards, legs, brackets, partial: !square }
}

export interface CutLine {
  lumber: Lumber
  role: Board['role']
  length: number
  quantity: number
}

export interface StockLine {
  lumber: Lumber
  /** Whole 8 ft boards to buy. */
  boards: number
  offcuts: number[]
  /** Cuts longer than a stock board: they need a longer board or a splice. */
  tooLong: number[]
}

export interface CutList {
  cuts: CutLine[]
  stock: StockLine[]
  foamSheets: number
  plywoodSheets: number
  brackets: number
  casters: number
  foldingLegSets: number
  /** One leveling T-nut and bolt per leg. */
  levelers: number
}

function sheetsFor(outline: readonly Point[]): number {
  const b = boundsOf(outline)
  const fits =
    (b.width <= SHEET.length && b.depth <= SHEET.width) ||
    (b.width <= SHEET.width && b.depth <= SHEET.length)
  // More than one sheet: allow 15% for the waste between pieces.
  return fits ? 1 : Math.max(2, Math.ceil((areaOf(outline) * 1.15) / (SHEET.width * SHEET.length)))
}

/** Everything to cut and buy for the frame: boards by length, then by 8 ft stock, then sheets. */
export function cutList(benchwork: Benchwork, frame: Frame = buildFrame(benchwork)): CutList {
  const style = STYLES[benchwork.type]
  const groups = new Map<string, CutLine>()
  for (const board of frame.boards) {
    // Group to the nearest half millimeter, so equal cuts are listed once.
    const length = Math.round(board.length * 2) / 2
    const key = `${board.lumber}|${board.role}|${length}`
    const line = groups.get(key)
    if (line) line.quantity++
    else groups.set(key, { lumber: board.lumber, role: board.role, length, quantity: 1 })
  }
  const order: Board['role'][] = ['rail', 'cross member', 'leg', 'brace']
  const cuts = [...groups.values()].sort(
    (a, b) => order.indexOf(a.role) - order.indexOf(b.role) || b.length - a.length,
  )

  const byLumber = new Map<Lumber, number[]>()
  for (const board of frame.boards) {
    byLumber.set(board.lumber, [...(byLumber.get(board.lumber) ?? []), board.length])
  }
  const stock: StockLine[] = []
  for (const [lumber, lengths] of byLumber) {
    const tooLong = lengths.filter((l) => l > STOCK_LENGTH + 0.5)
    const cut: FlexCut = cutFlex(
      lengths.filter((l) => l <= STOCK_LENGTH + 0.5 && l > 0),
      STOCK_LENGTH,
    )
    stock.push({ lumber, boards: cut.sections, offcuts: cut.offcuts, tooLong })
  }

  const legCount = frame.legs.length
  return {
    cuts,
    stock,
    foamSheets: style.foam > 0 ? sheetsFor(benchwork.outline) : 0,
    plywoodSheets: style.plywood > 0 ? sheetsFor(benchwork.outline) : 0,
    brackets: frame.brackets.length,
    casters: style.support === 'casters' ? legCount : 0,
    foldingLegSets: style.support === 'folding-legs' ? 2 : 0,
    levelers: style.support === 'legs' ? legCount : 0,
  }
}

export type OutlineShape =
  | { kind: 'rectangle'; width: number; depth: number }
  | { kind: 'L'; width: number; depth: number; cutWidth: number; cutDepth: number }
  | { kind: 'U'; width: number; depth: number; cutWidth: number; cutDepth: number }

/** A tabletop outline from a few numbers. L cuts the lower right corner; U cuts the lower middle. */
export function outlineFor(shape: OutlineShape): Point[] {
  const { width: w, depth: d } = shape
  if (shape.kind === 'rectangle') {
    return [
      [0, 0],
      [w, 0],
      [w, d],
      [0, d],
    ]
  }
  const cw = Math.min(Math.max(shape.cutWidth, 1), w - 1)
  const cd = Math.min(Math.max(shape.cutDepth, 1), d - 1)
  if (shape.kind === 'L') {
    return [
      [0, 0],
      [w, 0],
      [w, d - cd],
      [w - cw, d - cd],
      [w - cw, d],
      [0, d],
    ]
  }
  const side = (w - cw) / 2
  return [
    [0, 0],
    [w, 0],
    [w, d],
    [w - side, d],
    [w - side, d - cd],
    [side, d - cd],
    [side, d],
    [0, d],
  ]
}

/** Reads the numbers back out of an outline that `outlineFor` could have made, or null. */
export function shapeOf(outline: readonly Point[]): OutlineShape | null {
  const b = boundsOf(outline)
  const same = (shape: OutlineShape): boolean => {
    const made = outlineFor(shape)
    return (
      made.length === outline.length &&
      made.every(
        (p, i) =>
          Math.abs(p[0] + b.minX - outline[i]![0]) < 0.5 &&
          Math.abs(p[1] + b.minY - outline[i]![1]) < 0.5,
      )
    )
  }
  const base = { width: b.width, depth: b.depth }
  if (outline.length === 4) {
    const shape: OutlineShape = { kind: 'rectangle', ...base }
    return same(shape) ? shape : null
  }
  if (outline.length === 6) {
    const shape: OutlineShape = {
      kind: 'L',
      ...base,
      cutWidth: b.maxX - outline[3]![0],
      cutDepth: b.maxY - outline[3]![1],
    }
    return same(shape) ? shape : null
  }
  if (outline.length === 8) {
    const shape: OutlineShape = {
      kind: 'U',
      ...base,
      cutWidth: outline[3]![0] - outline[6]![0],
      cutDepth: b.maxY - outline[4]![1],
    }
    return same(shape) ? shape : null
  }
  return null
}

// ------------------------------------------------------------------ the shadow box

/** Clear height under the glass: the default, and the range that makes sense in N scale. */
export const CLEAR_HEIGHT = { default: 6 * 25.4, min: 5 * 25.4, max: 8 * 25.4 } as const
/** Tempered glass for a table top, 1/4 in. */
const GLASS = 6.35
/** The sides are 3/4 in stock: plywood ripped to height, or boards. */
const SIDE = 19.05
/** The gap left round the glass so that it lifts out. */
const GLASS_GAP = 1.5

export interface ShadowBox {
  /** Clear height from the ground of the layout to the underside of the glass. */
  clear: number
  /** The four sides, 3/4 in thick and `sideHeight` tall: two long, two short. */
  sides: { length: number; quantity: number }[]
  sideHeight: number
  /** Total length of 3/4 in square strip for the ledge the glass rests on. */
  ledge: number
  /** How far below the top edge of the sides the top of the ledge is fixed. */
  ledgeDrop: number
  glass: { width: number; depth: number; thickness: number }
  /** Height of the top of the glass from the floor. */
  top: number
}

/**
 * The case and glass for a coffee table built from scratch: four sides fixed round the frame,
 * rising past the layout, with a ledge inside for the glass to rest on. Null for other styles
 * and for a tabletop that is not a rectangle, where the glass has to be made to a template.
 */
export function shadowBox(benchwork: Benchwork): ShadowBox | null {
  if (benchwork.type !== 'coffee-table') return null
  const shape = shapeOf(benchwork.outline)
  if (shape?.kind !== 'rectangle') return null
  const style = STYLES[benchwork.type]
  const clear = Math.max(
    CLEAR_HEIGHT.min,
    Math.min(CLEAR_HEIGHT.max, benchwork.clearHeight ?? CLEAR_HEIGHT.default),
  )
  const long = Math.max(shape.width, shape.depth)
  const short = Math.min(shape.width, shape.depth)
  return {
    clear,
    // The long sides cover the ends of the short ones.
    sides: [
      { length: long + 2 * SIDE, quantity: 2 },
      { length: short, quantity: 2 },
    ],
    // From the bottom of the frame to the top of the glass.
    sideHeight: LUMBER[benchwork.lumber].depth + style.foam + style.plywood + clear + GLASS,
    ledge: 2 * (long + short),
    ledgeDrop: GLASS,
    glass: { width: long - 2 * GLASS_GAP, depth: short - 2 * GLASS_GAP, thickness: GLASS },
    top: benchwork.railHeight + clear + GLASS,
  }
}
