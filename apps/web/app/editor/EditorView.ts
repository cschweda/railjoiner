import {
  SNAP,
  addFlex,
  addPiece,
  arcHeadingTo,
  attachPlacement,
  chainLength,
  connectionOf,
  endpointId,
  findSnap,
  fitFlex,
  flatten,
  follow,
  flexDef,
  inward,
  itemIdOf,
  movePiece,
  nextId,
  normalizeDeg,
  pieceEndpoints,
  removePieces,
  reshapeFlex,
  reverseChain,
  rotate,
  svgPath,
  type CatalogPart,
  type Endpoint,
  type FlexFit,
  type FlexRun,
  type LayoutStore,
  type PartIndex,
  type PieceDef,
  type Placement,
  type Pose,
  type Rules,
  type TrackGraph,
  type TrackItem,
} from '@railjoiner/engine'
import { attachLabel, joinText, pieceLabel, spoken } from './names'

/**
 * The 2D track editor: a plain TypeScript view over an SVG element.
 *
 * It reads the document from the engine's store and writes only through commits. Drag,
 * pan, zoom, ghost and selection state live here and never touch Vue reactivity.
 * The keyboard model is the one in section 10 of docs/DESIGN.md.
 */

export interface EditorSelection {
  /** The selected piece or flex run, if any. */
  piece: string | null
  /** The selected open end (`piece.index`), if any. */
  end: string | null
  /** The part waiting to be placed, if any. */
  armed: string | null
}

export interface EditorHost {
  store: LayoutStore
  index(): PartIndex
  graph(): TrackGraph
  rules(): Rules
  /** The line style of the block a piece is in. */
  blockStyle(itemId: string): 'heavy' | 'thin' | 'dashed'
  readOnly(): boolean
  /** A length in the user's units, for messages. */
  formatLength(mm: number): string
  /** Says what just happened, for the status line and screen readers. */
  announce(message: string): void
  selectionChanged(selection: EditorSelection): void
  /**
   * A menu was asked for, by right-click or from the keyboard: on a piece (now selected), or
   * on the empty table. `at` is a point on the screen.
   */
  contextMenu?(at: { x: number; y: number }, pieceId: string | null): void
}

const NS = 'http://www.w3.org/2000/svg'
const MIN_WIDTH = 60
const MAX_WIDTH = 30000
/** How far ahead a new free flex end starts, in millimeters. */
const FLEX_AHEAD = 250

function el<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, string | number> = {},
  parent?: Element,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, name)
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value))
  parent?.appendChild(node)
  return node
}

interface Drag {
  id: string
  pointerId: number
  startX: number
  startY: number
  origin: Placement
  def: PieceDef
  pose: { x: number; y: number; rot: number }
  moved: boolean
  snapped: boolean
}

/** Dragging the open end of a flex run to reshape it. */
interface FlexDrag {
  id: string
  end: number
  pointerId: number
  startX: number
  startY: number
  moved: boolean
  run: FlexRun | null
  snapped: boolean
}

interface Pan {
  pointerId: number
  startX: number
  startY: number
  viewX: number
  viewY: number
  moved: boolean
}

/** Where an armed flex run is heading: another open end, or a free point. */
type FlexTarget = { kind: 'end'; id: string } | { kind: 'free'; x: number; y: number; turn: number }

interface Info {
  item: TrackItem
  part: CatalogPart
  def: PieceDef
  placement: Placement
}

export class EditorView {
  private readonly svg: SVGSVGElement
  private readonly bench: SVGGElement
  private readonly track: SVGGElement
  private readonly ends: SVGGElement
  private readonly ghost: SVGGElement
  private readonly pathCache = new WeakMap<PieceDef, string>()
  private readonly pointers = new Map<number, { x: number; y: number }>()
  private readonly resize: ResizeObserver
  private readonly abort = new AbortController()

  private view = { x: 0, y: 0, w: 2400, h: 1200 }
  private fitted = false
  private sel: { piece: string | null; end: string | null } = { piece: null, end: null }
  /** The connection index that "forward" leaves the selected piece by. */
  private fwd = 1
  /** Which branch arrow-key travel takes at a turnout: an index into the legs. */
  private branch = 0
  private armed: { part: string; attach: number; flex: boolean } | null = null
  private flexTarget: FlexTarget | null = null
  /** Where the ghost sits when there is no open end to attach to. */
  private free = { x: 200, y: 200, rot: 0 }
  private drag: Drag | null = null
  private flexDrag: FlexDrag | null = null
  private pan: Pan | null = null
  /** The drawing area's width when the view was last sized, to keep the scale on a resize. */
  private lastWidth = 0
  private pinch: { distance: number; width: number } | null = null

  constructor(
    private readonly container: HTMLElement,
    private readonly host: EditorHost,
  ) {
    this.svg = el('svg', { class: 'ed-svg' })
    this.bench = el('g', { class: 'ed-bench', 'aria-hidden': 'true' }, this.svg)
    this.track = el('g', { class: 'ed-track' }, this.svg)
    this.ends = el('g', { class: 'ed-ends' }, this.svg)
    this.ghost = el('g', { class: 'ed-ghost', 'aria-hidden': 'true' }, this.svg)
    container.appendChild(this.svg)

    const signal = this.abort.signal
    this.svg.addEventListener('pointerdown', (e) => this.onPointerDown(e), { signal })
    this.svg.addEventListener('pointermove', (e) => this.onPointerMove(e), { signal })
    this.svg.addEventListener('pointerup', (e) => this.onPointerUp(e), { signal })
    this.svg.addEventListener('pointercancel', (e) => this.onPointerUp(e), { signal })
    this.svg.addEventListener('wheel', (e) => this.onWheel(e), { signal, passive: false })
    container.addEventListener('keydown', (e) => this.onKeyDown(e), { signal })
    container.addEventListener('contextmenu', (e) => this.onContextMenu(e), { signal })

    this.resize = new ResizeObserver(() => this.onResize())
    this.resize.observe(container)
    this.onResize()
    this.render()
  }

  destroy(): void {
    this.abort.abort()
    this.resize.disconnect()
    this.svg.remove()
  }

  // ---------------------------------------------------------------- public commands

  /** Arms a part from the palette: shows it as a ghost on the selected open end. */
  arm(partId: string): void {
    const index = this.host.index()
    const part = index.part(partId)
    const flex = index.flexLength(partId) !== undefined
    if (!part || (!flex && !index.def(partId))) return
    if (this.host.readOnly()) {
      this.host.announce('this layout is open in another tab and is read-only here')
      return
    }
    const graph = this.host.graph()
    if (!this.sel.end) {
      // Prefer an open end of the selected piece, then any open end in the plan.
      const own = graph.openEnds.filter((e) => e.piece === this.sel.piece)
      const target = own.find((e) => e.index === this.fwd) ?? own[0] ?? graph.openEnds[0]
      if (target) this.setSelection(target.piece, target.id, target.index)
      else if (!flex) this.placeFreeGhostInView()
    }
    if (flex && !this.sel.end) {
      this.host.announce('flex track starts from an open end. lay a piece first, then choose flex.')
      return
    }
    this.armed = { part: partId, attach: 0, flex }
    this.flexTarget = flex ? this.defaultFlexTarget() : null
    this.render()
    this.focusCurrent()
    if (flex) {
      this.host.announce(
        `${part.partNumber}, ${spoken(part.name)}, ${this.flexSummary()} F changes where it goes, Enter places it, Escape cancels.`,
      )
    } else {
      const where = this.sel.end ? 'at the open end' : 'on the table'
      this.host.announce(
        `${part.partNumber}, ${spoken(part.name)}, ready ${where}. F turns it, Enter places it, Escape cancels.`,
      )
    }
    this.emitSelection()
  }

  /** Selects a piece or flex run by id, for the pieces table and the checks list. */
  select(pieceId: string, focus = true): void {
    if (!this.host.graph().items.has(pieceId)) return
    if (this.armed) this.armed = null
    this.setSelection(pieceId, null)
    this.render()
    if (focus) this.focusCurrent()
    this.announceSelection()
  }

  /** Shows the whole benchwork and everything on it. */
  fit(): void {
    const outline = this.host.store.doc.benchwork.outline
    const xs = outline.map((p) => p[0])
    const ys = outline.map((p) => p[1])
    for (const e of this.host.graph().endpoints.values()) {
      xs.push(e.x)
      ys.push(e.y)
    }
    const minX = Math.min(...xs)
    const minY = Math.min(...ys)
    const w = Math.max(Math.max(...xs) - minX, 100)
    const h = Math.max(Math.max(...ys) - minY, 100)
    const { width, height } = this.size()
    const scale = Math.max(w / (width * 0.88), h / (height * 0.84))
    this.view.w = width * scale
    this.view.h = height * scale
    this.view.x = minX + w / 2 - this.view.w / 2
    this.view.y = minY + h / 2 - this.view.h / 2
    this.applyView()
  }

  zoomBy(factor: number): void {
    const rect = this.svg.getBoundingClientRect()
    this.zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor)
  }

  // ---------------------------------------------------------------- rendering

  /** Redraws everything from the current document. Call after every committed change. */
  render(): void {
    const hadFocus = this.container.contains(document.activeElement)
    const doc = this.host.store.doc
    const graph = this.host.graph()
    const index = this.host.index()

    if (this.sel.piece && !graph.items.has(this.sel.piece)) this.sel = { piece: null, end: null }
    if (this.sel.end && (!graph.endpoints.has(this.sel.end) || graph.partner.has(this.sel.end))) {
      this.sel.end = null
    }
    if (this.host.readOnly()) this.armed = null
    if (this.armed?.flex && !this.sel.end) this.armed = null

    this.bench.replaceChildren()
    el(
      'polygon',
      {
        points: doc.benchwork.outline.map((p) => `${p[0]},${p[1]}`).join(' '),
        class: 'ed-outline',
      },
      this.bench,
    )

    this.track.replaceChildren()
    const fed = new Set(Object.values(doc.wiring?.feeders ?? {}).map((f) => f.at))
    // Lower track first, so track that passes over is drawn on top with a gap around it.
    const height = (item: TrackItem) => Math.max(0, ...item.placement.z)
    const items = [...graph.items.values()].sort((a, b) => height(a) - height(b))
    for (const item of items) {
      const { id, placement, def } = item
      const part = index.part(placement.part)
      const g = el(
        'g',
        {
          class: `ed-piece${this.sel.piece === id ? ' is-selected' : ''}`,
          'data-piece': id,
          role: 'img',
          tabindex: -1,
          transform: `translate(${placement.x} ${placement.y}) rotate(${placement.rot})`,
        },
        this.track,
      )
      if (!part || !def) {
        g.setAttribute('aria-label', `unknown part ${placement.part}`)
        const mark = el('g', { 'data-mark': '0 0 0' }, g)
        el('rect', { x: -8, y: -8, width: 16, height: 16, class: 'ed-unknown' }, mark)
        continue
      }
      g.setAttribute('aria-label', this.labelFor({ item, part, def, placement }))
      const block = this.host.blockStyle(id)
      if (block !== 'heavy') g.classList.add(`is-${block}`)
      if (this.sel.piece === id && !this.sel.end) g.setAttribute('aria-current', 'true')
      const d = this.pathFor(def)
      el('path', { d, class: 'ed-ring' }, g)
      el('path', { d, class: 'ed-ring-gap' }, g)
      if (height(item) > 0.5) el('path', { d, class: 'ed-casing' }, g)
      el('path', { d, class: 'ed-hit' }, g)
      el('path', { d, class: 'ed-line' }, g)
      if (def.routes) {
        const mark = el('g', { 'data-mark': '0 0 0' }, g)
        el('circle', { r: 5.5, class: 'ed-turnout' }, mark)
      }
      for (const stub of def.stubs ?? []) {
        // The stop at the end of a bumper: a bar across the track.
        const end = follow(inward(def.connections[stub.from]!), stub.parts)
        const mark = el('g', { 'data-mark': `${end.x} ${end.y} ${end.rot}` }, g)
        el('path', { d: 'M0 -9V9', class: 'ed-stop' }, mark)
      }
      if (fed.has(id)) {
        // A feeder: a square beside the middle of the piece.
        const points = flatten(inward(def.connections[0]!), def.paths[0]?.parts ?? [], 2)
        const mid = points[Math.floor(points.length / 2)] ?? { x: 0, y: 0 }
        const mark = el('g', { 'data-mark': `${mid.x} ${mid.y} 0` }, g)
        el('rect', { x: -6, y: 9, width: 12, height: 12, class: 'ed-feeder' }, mark)
      }
      if (this.sel.piece === id) {
        for (const c of def.connections) {
          const mark = el('g', { 'data-mark': `${c.x} ${c.y} 0` }, g)
          el('rect', { x: -6, y: -6, width: 12, height: 12, class: 'ed-handle' }, mark)
        }
      }
    }

    this.ends.replaceChildren()
    for (const key of Object.keys(doc.track.gaps)) {
      // A gapped joint: a break in the line with a tick each side.
      const end = graph.endpoints.get(key)
      if (!end || !graph.partner.has(key)) continue
      const mark = el(
        'g',
        { 'data-mark': `${end.x} ${end.y} ${end.heading}`, 'aria-hidden': 'true' },
        this.ends,
      )
      el('path', { d: 'M0 -10V10', class: 'ed-gap-break' }, mark)
      el('path', { d: 'M-4 -9V9M4 -9V9', class: 'ed-gap-tick' }, mark)
    }
    for (const end of graph.openEnds) {
      const part = index.part(graph.items.get(end.piece)?.placement.part ?? '')
      const g = el(
        'g',
        {
          class: `ed-end${this.sel.end === end.id ? ' is-selected' : ''}`,
          'data-end': end.id,
          role: 'img',
          tabindex: -1,
          'aria-label': `open end of ${part ? `${spoken(part.name)}, ${part.partNumber}` : 'a piece'}`,
          'data-mark': `${end.x} ${end.y} ${end.heading}`,
        },
        this.ends,
      )
      if (this.sel.end === end.id) g.setAttribute('aria-current', 'true')
      el('rect', { x: -12, y: -14, width: 28, height: 28, class: 'ed-hit-box' }, g)
      el('rect', { x: -9, y: -11, width: 22, height: 22, class: 'ed-end-ring' }, g)
      el('path', { d: 'M0 -8V8', class: 'ed-end-tick' }, g)
      el('rect', { x: -2, y: -6, width: 12, height: 12, class: 'ed-end-mark' }, g)
    }

    this.renderGhost()
    this.sizeMarks()
    this.setTabStop()
    if (hadFocus) this.focusCurrent()
  }

  private labelFor(info: Info): string {
    const graph = this.host.graph()
    const total = info.def.connections.length
    const joined = info.def.connections.filter((_, k) =>
      graph.partner.has(endpointId(info.item.id, k)),
    ).length
    if (info.item.kind === 'flex') {
      const length = this.host.formatLength(chainLength(info.def.paths[0]?.parts ?? []))
      return `flex track, ${info.part.partNumber}, ${length}, ${joinText(joined, total)}`
    }
    return pieceLabel(info.part, joined, total)
  }

  private renderGhost(): void {
    this.ghost.replaceChildren()
    if (!this.armed) return
    if (this.armed.flex) {
      const plan = this.flexPlan()
      if (!plan) return
      if (plan.fit.ok) {
        const d = svgPath(plan.start, plan.fit.segments)
        el('path', { d, class: 'ed-hit ed-ghost-hit' }, this.ghost)
        el('path', { d, class: 'ed-ghost-line' }, this.ghost)
      } else {
        // No run fits: show where it was meant to go, as a thin broken line.
        const d = `M${plan.start.x} ${plan.start.y}L${plan.end.x} ${plan.end.y}`
        el('path', { d, class: 'ed-ghost-line ed-ghost-bad' }, this.ghost)
      }
      return
    }
    const placement = this.ghostPlacement()
    const def = placement && this.host.index().def(placement.part)
    if (!placement || !def) return
    const g = el(
      'g',
      { transform: `translate(${placement.x} ${placement.y}) rotate(${placement.rot})` },
      this.ghost,
    )
    el('path', { d: this.pathFor(def), class: 'ed-hit ed-ghost-hit' }, g)
    el('path', { d: this.pathFor(def), class: 'ed-ghost-line' }, g)
  }

  private ghostPlacement(): Placement | null {
    if (!this.armed || this.armed.flex) return null
    const def = this.host.index().def(this.armed.part)
    if (!def) return null
    const target = this.sel.end ? this.host.graph().endpoints.get(this.sel.end) : undefined
    if (target) {
      return attachPlacement(
        this.armed.part,
        def,
        this.armed.attach % def.connections.length,
        target,
      )
    }
    return { part: this.armed.part, ...this.free, z: def.connections.map(() => 0) }
  }

  private pathFor(def: PieceDef): string {
    let d = this.pathCache.get(def)
    if (d === undefined) {
      d = [...def.paths, ...(def.stubs ?? [])]
        .map((p) => svgPath(inward(def.connections[p.from]!), p.parts))
        .join('')
      this.pathCache.set(def, d)
    }
    return d
  }

  /** Keeps handles, rings and end marks a constant size on screen at any zoom. */
  private sizeMarks(): void {
    const u = this.mmPerPx()
    for (const mark of this.svg.querySelectorAll<SVGGElement>('[data-mark]')) {
      const [x, y, rot] = mark.dataset.mark!.split(' ')
      mark.setAttribute('transform', `translate(${x} ${y}) rotate(${rot}) scale(${u})`)
    }
  }

  private size(): { width: number; height: number } {
    const rect = this.container.getBoundingClientRect()
    return { width: Math.max(rect.width, 1), height: Math.max(rect.height, 1) }
  }

  private mmPerPx(): number {
    return this.view.w / this.size().width
  }

  private applyView(): void {
    const v = this.view
    this.svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`)
    this.sizeMarks()
  }

  private onResize(): void {
    const { width, height } = this.size()
    if (width <= 1 || height <= 1) return
    if (!this.fitted) {
      this.fitted = true
      this.lastWidth = width
      this.fit()
      return
    }
    // Keep the scale and the top left corner, so nothing on the table moves on screen: a
    // drawing area that gets wider or taller shows more to the right and below, and one that
    // shrinks shows less. (The panel beside it changing width is the usual cause.)
    const scale = this.lastWidth > 1 ? this.view.w / this.lastWidth : this.view.w / width
    this.view.w = scale * width
    this.view.h = scale * height
    this.lastWidth = width
    this.applyView()
  }

  private toWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.svg.getBoundingClientRect()
    return {
      x: this.view.x + ((clientX - rect.left) / rect.width) * this.view.w,
      y: this.view.y + ((clientY - rect.top) / rect.height) * this.view.h,
    }
  }

  private zoomAt(clientX: number, clientY: number, factor: number): void {
    const before = this.toWorld(clientX, clientY)
    const w = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, this.view.w * factor))
    const k = w / this.view.w
    this.view.x = before.x - (before.x - this.view.x) * k
    this.view.y = before.y - (before.y - this.view.y) * k
    this.view.w = w
    this.view.h *= k
    this.applyView()
  }

  private placeFreeGhostInView(): void {
    const outline = this.host.store.doc.benchwork.outline
    const minX = Math.min(...outline.map((p) => p[0]))
    const minY = Math.min(...outline.map((p) => p[1]))
    const empty = this.host.graph().items.size === 0
    this.free = empty
      ? { x: minX + 300, y: minY + 150, rot: 0 }
      : { x: this.view.x + this.view.w / 2, y: this.view.y + this.view.h / 2, rot: 0 }
  }

  // ---------------------------------------------------------------- flex

  /** The start of the armed flex run: the selected open end, heading out of it. */
  private flexStart(): (Pose & { z: number }) | null {
    const end = this.sel.end ? this.host.graph().endpoints.get(this.sel.end) : undefined
    return end ? { x: end.x, y: end.y, rot: end.heading, z: end.z } : null
  }

  private freeAhead(start: Pose): FlexTarget {
    const ahead = rotate({ x: FLEX_AHEAD, y: 0 }, start.rot)
    return { kind: 'free', x: start.x + ahead.x, y: start.y + ahead.y, turn: 0 }
  }

  private defaultFlexTarget(): FlexTarget | null {
    const start = this.flexStart()
    if (!start) return null
    const reach = (this.host.index().flexLength(this.armed?.part ?? '') ?? 762) * 1.5
    const near = this.flexCandidates().find((e) => {
      if (Math.hypot(e.x - start.x, e.y - start.y) > reach) return false
      return fitFlex(start, { x: e.x, y: e.y, rot: e.heading + 180 }, this.host.rules().minRadius)
        .ok
    })
    return near ? { kind: 'end', id: near.id } : this.freeAhead(start)
  }

  /** The other open ends a flex run could go to, nearest first. */
  private flexCandidates(): Endpoint[] {
    const start = this.flexStart()
    if (!start) return []
    const far = (e: Endpoint) => Math.hypot(e.x - start.x, e.y - start.y)
    return this.host
      .graph()
      .openEnds.filter((e) => e.id !== this.sel.end && e.piece !== this.sel.piece)
      .sort((a, b) => far(a) - far(b))
  }

  /** The armed flex run as it would be laid: where it starts, where it ends, and the fit. */
  private flexPlan(): {
    start: Pose & { z: number }
    end: Pose
    endZ: number
    fit: FlexFit
  } | null {
    const start = this.flexStart()
    const target = this.flexTarget
    if (!start || !target) return null
    let end: Pose
    let endZ = start.z
    if (target.kind === 'end') {
      const e = this.host.graph().endpoints.get(target.id)
      if (!e || this.host.graph().partner.has(e.id)) return null
      end = { x: e.x, y: e.y, rot: normalizeDeg(e.heading + 180) }
      endZ = e.z
    } else {
      end = {
        x: target.x,
        y: target.y,
        rot: normalizeDeg(arcHeadingTo(start, target) + target.turn),
      }
    }
    return { start, end, endZ, fit: fitFlex(start, end, this.host.rules().minRadius) }
  }

  private flexSummary(): string {
    const plan = this.flexPlan()
    if (!plan) return 'no open end to start from.'
    const label =
      this.flexTarget?.kind === 'end'
        ? this.svg.querySelector(`[data-end="${this.flexTarget.id}"]`)?.getAttribute('aria-label')
        : null
    const where =
      this.flexTarget?.kind === 'end' ? `to the ${label ?? 'open end'}` : 'to a free end'
    if (plan.fit.ok) {
      const radius = Number.isFinite(plan.fit.minRadius)
        ? `tightest radius ${this.host.formatLength(plan.fit.minRadius)}`
        : 'straight'
      return `${where}, ${this.host.formatLength(plan.fit.length)}, ${radius}.`
    }
    return `${where}: ${this.fitProblem(plan.fit)}.`
  }

  private fitProblem(fit: FlexFit): string {
    if (fit.ok) return ''
    if (fit.reason === 'too-tight') {
      const limit = this.host.formatLength(this.host.rules().minRadius)
      return `too tight, ${this.host.formatLength(fit.minRadius)} radius where the minimum is ${limit}`
    }
    return 'no smooth run fits between these ends'
  }

  /** F on an armed flex run: aim at the next open end, and finally at a free end again. */
  private cycleFlexTarget(): void {
    const start = this.flexStart()
    if (!start) return
    const candidates = this.flexCandidates()
    const at = this.flexTarget?.kind === 'end' ? this.flexTarget.id : null
    const next = candidates[at ? candidates.findIndex((e) => e.id === at) + 1 : 0]
    // From a free end, F goes to the nearest open end; past the last one, back to free.
    this.flexTarget =
      next && !(this.flexTarget?.kind === 'free' && candidates.length === 0)
        ? { kind: 'end', id: next.id }
        : this.freeAhead(start)
    this.renderGhost()
    this.host.announce(this.flexSummary())
  }

  private placeFlex(): void {
    const plan = this.flexPlan()
    const part = this.armed && this.host.index().part(this.armed.part)
    if (!plan || !part || !this.armed) return
    if (!plan.fit.ok) {
      this.host.announce(`cannot lay flex here: ${this.fitProblem(plan.fit)}.`)
      return
    }
    const store = this.host.store
    const id = nextId(store.doc.track.flex, 'f')
    const run: FlexRun = {
      part: this.armed.part,
      x: plan.start.x,
      y: plan.start.y,
      rot: plan.start.rot,
      segments: plan.fit.segments,
      z: [plan.start.z, plan.endZ],
    }
    store.commit(`added flex ${part.partNumber}`, addFlex(store.doc, id, run, this.host.index()))

    const graph = this.host.graph()
    let message = `added flex ${part.partNumber}, ${this.host.formatLength(plan.fit.length)}.`
    const far = graph.openEnds.find((e) => e.id === endpointId(id, 1))
    if (far) {
      // A free end: carry on from it.
      this.setSelection(id, far.id, 1)
      this.flexTarget = this.defaultFlexTarget()
    } else {
      const other = graph.openEnds[0]
      if (other) {
        this.setSelection(other.piece, other.id, other.index)
        this.flexTarget = this.defaultFlexTarget()
        message += ` joined. moved to the next open end, ${graph.openEnds.length} left.`
      } else {
        this.armed = null
        this.flexTarget = null
        this.setSelection(id, null)
        message +=
          graph.loops > 0 ? ' the loop is closed. no open ends left.' : ' no open ends left.'
      }
    }
    this.render()
    this.focusCurrent()
    this.host.announce(message)
    this.emitSelection()
  }

  /**
   * A flex run reshaped so that its end `endIndex` arrives at `target`, the other end
   * staying put. `target.rot` is the direction of travel arriving at that end.
   */
  private reshaped(
    id: string,
    endIndex: number,
    target: Pose,
  ): { run: FlexRun; fit: FlexFit } | null {
    const current = this.host.store.doc.track.flex[id]
    const fixed = this.host.graph().endpoints.get(endpointId(id, endIndex === 1 ? 0 : 1))
    if (!current || !fixed) return null
    const start: Pose = { x: fixed.x, y: fixed.y, rot: normalizeDeg(fixed.heading + 180) }
    const fit = fitFlex(start, target, this.host.rules().minRadius)
    if (!fit.ok) return { run: current, fit }
    const run: FlexRun =
      endIndex === 1
        ? { ...current, x: start.x, y: start.y, rot: start.rot, segments: fit.segments }
        : {
            ...current,
            // The moved end is the run's origin: store the chain travelled the other way.
            x: target.x,
            y: target.y,
            rot: normalizeDeg(target.rot + 180),
            segments: reverseChain(fit.segments),
          }
    return { run, fit }
  }

  /** Moves or turns the selected open end of a flex run from the keyboard. */
  private reshapeSelectedEnd(change: { dx?: number; dy?: number; turn?: number }): boolean {
    const end = this.sel.end ? this.host.graph().endpoints.get(this.sel.end) : undefined
    const info = this.sel.piece ? this.info(this.sel.piece) : null
    if (!end || !info || info.item.kind !== 'flex') return false
    if (!this.canEdit()) return true
    const result = this.reshaped(info.item.id, end.index, {
      x: end.x + (change.dx ?? 0),
      y: end.y + (change.dy ?? 0),
      rot: normalizeDeg(end.heading + (change.turn ?? 0)),
    })
    if (!result) return true
    if (!result.fit.ok) {
      this.host.announce(`cannot bend it that far: ${this.fitProblem(result.fit)}.`)
      return true
    }
    this.host.store.commit(
      'reshaped flex',
      reshapeFlex(this.host.store.doc, info.item.id, result.run),
    )
    this.setSelection(info.item.id, endpointId(info.item.id, end.index), this.fwd)
    this.render()
    this.focusCurrent()
    const radius = Number.isFinite(result.fit.minRadius)
      ? `tightest radius ${this.host.formatLength(result.fit.minRadius)}`
      : 'straight'
    this.host.announce(`reshaped flex, ${this.host.formatLength(result.fit.length)}, ${radius}`)
    return true
  }

  // ---------------------------------------------------------------- selection and focus

  private setSelection(piece: string | null, end: string | null, fwd?: number): void {
    this.sel = { piece, end }
    if (fwd !== undefined) this.fwd = fwd
    else if (piece) {
      const def = this.host.graph().items.get(piece)?.def
      this.fwd = def && def.connections.length > 1 ? 1 : 0
    }
    this.emitSelection()
  }

  private emitSelection(): void {
    this.host.selectionChanged({ ...this.sel, armed: this.armed?.part ?? null })
  }

  private currentElement(): SVGElement | HTMLElement {
    const selector = this.sel.end
      ? `[data-end="${this.sel.end}"]`
      : this.sel.piece
        ? `[data-piece="${this.sel.piece}"]`
        : null
    return (selector && this.svg.querySelector<SVGElement>(selector)) || this.container
  }

  /** One tab stop for the whole canvas: the selected thing, or the canvas itself. */
  private setTabStop(): void {
    const current = this.currentElement()
    this.container.tabIndex = current === this.container ? 0 : -1
    if (current !== this.container) current.setAttribute('tabindex', '0')
  }

  focusCurrent(): void {
    this.currentElement().focus({ preventScroll: true })
  }

  /** A piece or flex run with its catalog part, or null if either is missing. */
  private info(id: string): Info | null {
    const item = this.host.graph().items.get(id)
    const part = item && this.host.index().part(item.placement.part)
    return item && part && item.def
      ? { item, part, def: item.def, placement: item.placement }
      : null
  }

  private announceSelection(): void {
    if (!this.sel.piece) return
    const info = this.info(this.sel.piece)
    if (!info) return
    if (this.sel.end) {
      this.host.announce(`open end of ${spoken(info.part.name)}, ${info.part.partNumber}`)
      return
    }
    this.host.announce(this.labelFor(info))
  }

  // ---------------------------------------------------------------- travel along the track

  /** The legs reachable from connection `k` inside a piece. */
  private legs(def: PieceDef, k: number): number[] {
    const out: number[] = []
    for (const path of def.paths) {
      if (path.from === k) out.push(path.to)
      else if (path.to === k) out.push(path.from)
    }
    return out
  }

  /** Where track entered at `k` comes out, taking the chosen branch at a turnout. */
  private through(def: PieceDef, k: number): number {
    const legs = this.legs(def, k)
    return legs[Math.min(this.branch, legs.length - 1)] ?? k
  }

  private travel(direction: 1 | -1): void {
    const first = this.host.graph().items.keys().next().value
    if (!this.sel.piece) {
      if (first) this.select(first)
      else this.host.announce('the plan is empty. choose a part from the part strip to start.')
      return
    }
    const info = this.info(this.sel.piece)
    if (!info) return
    const graph = this.host.graph()

    if (this.sel.end) {
      // On an open end: one way goes nowhere, the other returns to the piece.
      const forwardEnd = connectionOf(this.sel.end) === this.fwd
      if ((direction === 1) === forwardEnd) {
        this.host.announce('open end. nothing joined here yet.')
        return
      }
      this.setSelection(this.sel.piece, null, this.fwd)
      this.render()
      this.focusCurrent()
      this.announceSelection()
      return
    }

    const out = direction === 1 ? this.fwd : this.through(info.def, this.fwd)
    const outId = endpointId(this.sel.piece, out)
    const partner = graph.partner.get(outId)
    if (!partner) {
      this.setSelection(this.sel.piece, outId, this.fwd)
    } else {
      const next = this.info(itemIdOf(partner))
      const entered = connectionOf(partner)
      // Keep "forward" pointing the same way along the line after the move.
      const fwd = direction === 1 && next ? this.through(next.def, entered) : entered
      this.setSelection(itemIdOf(partner), null, fwd)
    }
    this.render()
    this.focusCurrent()
    this.announceSelection()
  }

  private chooseBranch(step: 1 | -1): void {
    const info = this.sel.piece ? this.info(this.sel.piece) : null
    const points =
      info?.def.connections.findIndex((_, k) => this.legs(info.def, k).length > 1) ?? -1
    if (!info || points < 0) {
      this.host.announce('no branch here. up and down choose a route at a turnout.')
      return
    }
    const legs = this.legs(info.def, points)
    this.branch = (this.branch + step + legs.length) % legs.length
    if (this.fwd !== points) this.fwd = legs[this.branch]!
    const names = Object.keys(info.def.routes ?? {})
    this.host.announce(`route: ${names[this.branch] ?? `leg ${this.branch + 1}`}`)
  }

  private cycleOpenEnds(step: 1 | -1): void {
    const ends = this.host.graph().openEnds
    if (ends.length === 0) {
      this.host.announce('no open ends. every piece is joined.')
      return
    }
    const at = ends.findIndex((e) => e.id === this.sel.end)
    const next = ends[(at + step + ends.length) % ends.length]!
    this.setSelection(next.piece, next.id, next.index)
    if (this.armed?.flex) this.flexTarget = this.defaultFlexTarget()
    this.render()
    this.focusCurrent()
    const label = this.currentElement().getAttribute('aria-label')
    this.host.announce(`${ends.indexOf(next) + 1} of ${ends.length}: ${label}`)
  }

  // ---------------------------------------------------------------- editing

  private canEdit(): boolean {
    if (!this.host.readOnly()) return true
    this.host.announce('this layout is open in another tab and is read-only here')
    return false
  }

  /** Places the armed part and moves the selection to the new open end. */
  private place(): void {
    if (!this.armed || !this.canEdit()) return
    if (this.armed.flex) return this.placeFlex()
    const placement = this.ghostPlacement()
    const part = this.host.index().part(this.armed.part)
    const def = this.host.index().def(this.armed.part)
    if (!placement || !part || !def) return
    const store = this.host.store
    const id = nextId(store.doc.track.pieces, 'p')
    const attach = this.armed.attach % def.connections.length
    store.commit(`added ${part.partNumber}`, addPiece(store.doc, id, placement, this.host.index()))

    const graph = this.host.graph()
    const open = graph.openEnds.filter((e) => e.piece === id)
    const preferred = this.through(def, attach)
    const next = open.find((e) => e.index === preferred) ?? open[0]
    const joined = def.connections.length - open.length
    let message = `added ${part.partNumber}, ${joinText(joined, def.connections.length)}.`
    if (next) {
      this.setSelection(id, next.id, next.index)
    } else {
      // The piece closed a gap. Carry on from another open end, or stop.
      const other = graph.openEnds[0]
      if (other) {
        this.setSelection(other.piece, other.id, other.index)
        message += ` moved to the next open end, ${graph.openEnds.length} left.`
      } else {
        this.armed = null
        this.setSelection(id, null)
        message +=
          graph.loops > 0 ? ' the loop is closed. no open ends left.' : ' no open ends left.'
      }
    }
    const slack = graph.slackJoints.length
    if (slack > 0 && !next) message += ` ${slack} joint${slack === 1 ? ' uses' : 's use'} slack.`
    this.render()
    this.focusCurrent()
    this.host.announce(message)
    this.emitSelection()
  }

  private cycleAttach(): void {
    if (!this.armed) return
    if (this.armed.flex) return this.cycleFlexTarget()
    const def = this.host.index().def(this.armed.part)
    if (!def) return
    if (!this.sel.end) {
      this.free.rot = normalizeDeg(this.free.rot + 15)
      this.renderGhost()
      this.host.announce(`turned to ${this.free.rot} degrees`)
      return
    }
    this.armed.attach = (this.armed.attach + 1) % def.connections.length
    this.renderGhost()
    this.host.announce(attachLabel(def, this.armed.attach))
  }

  private disarm(): void {
    this.armed = null
    this.flexTarget = null
    this.renderGhost()
    this.emitSelection()
  }

  private isFree(pieceId: string, def: PieceDef): boolean {
    const graph = this.host.graph()
    return def.connections.every((_, k) => !graph.partner.has(endpointId(pieceId, k)))
  }

  /** Rotates or nudges the selected piece. Only a piece joined to nothing can move this way. */
  private moveSelected(change: { dx?: number; dy?: number; rot?: number }, label: string): void {
    if (!this.sel.piece || !this.canEdit()) return
    const info = this.info(this.sel.piece)
    if (!info) return
    if (!this.isFree(this.sel.piece, info.def)) {
      this.host.announce('this piece is joined. delete it, or drag it free, before moving it.')
      return
    }
    const p = info.placement
    let pose = { x: p.x + (change.dx ?? 0), y: p.y + (change.dy ?? 0), rot: p.rot }
    if (change.rot) {
      // Turn about the middle of the piece so it stays where it is.
      const cs = info.def.connections
      const mid = {
        x: cs.reduce((s, c) => s + c.x, 0) / cs.length,
        y: cs.reduce((s, c) => s + c.y, 0) / cs.length,
      }
      const before = rotate(mid, p.rot)
      const rot = normalizeDeg(p.rot + change.rot)
      const after = rotate(mid, rot)
      pose = { x: p.x + before.x - after.x, y: p.y + before.y - after.y, rot }
    }
    this.host.store.commit(
      `${label} ${info.part.partNumber}`,
      movePiece(this.host.store.doc, this.sel.piece, pose),
    )
    this.setSelection(this.sel.piece, null, this.fwd)
    this.render()
    this.focusCurrent()
    this.host.announce(`${label} ${info.part.partNumber}`)
  }

  /** Right-click, or the menu key: select what was pointed at and ask the page for its menu. */
  private onContextMenu(e: MouseEvent): void {
    if (!this.host.contextMenu) return
    e.preventDefault()
    // Whatever the pointer was doing stops here: a menu is opening, and nothing on the table
    // moves because of it.
    this.cancelDrag()
    this.pan = null
    this.pinch = null
    this.pointers.clear()
    const target = e.target as Element
    const pointed =
      target.closest<SVGGElement>('[data-piece]')?.dataset.piece ??
      (target.closest<SVGGElement>('[data-end]')?.dataset.end
        ? itemIdOf(target.closest<SVGGElement>('[data-end]')!.dataset.end!)
        : null)
    // From the keyboard there is no pointer: the menu is for the piece that is selected.
    const byKeyboard = e.button !== 2 && e.detail === 0
    const id = pointed ?? (byKeyboard ? this.sel.piece : null)
    let at = { x: e.clientX, y: e.clientY }
    if (id && id !== this.sel.piece) {
      if (this.armed) this.disarm()
      this.setSelection(id, null)
      this.render()
      this.announceSelection()
    }
    if (byKeyboard || (!e.clientX && !e.clientY)) {
      const box = (
        (id && this.svg.querySelector(`[data-piece="${id}"]`)) ||
        this.svg
      ).getBoundingClientRect()
      at = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    }
    if (id) this.focusCurrent()
    this.host.contextMenu(at, id)
  }

  /** Deletes the selected piece, as the Delete key does. */
  deleteCurrent(): void {
    this.deleteSelected()
  }

  private deleteSelected(): void {
    if (!this.sel.piece || !this.canEdit()) return
    const id = this.sel.piece
    const info = this.info(id)
    const before = this.host.graph()
    // After deleting, land on the end this piece was joined to, so Delete walks back along the line.
    const neighbours = (info?.def.connections ?? [])
      .map((_, k) => before.partner.get(endpointId(id, k)))
      .filter((p): p is string => Boolean(p))
    const back = info
      ? before.partner.get(endpointId(id, this.through(info.def, this.fwd)))
      : undefined
    const landing = back ?? neighbours[0]
    const name = info
      ? `${info.item.kind === 'flex' ? 'flex ' : ''}${info.part.partNumber}`
      : 'piece'
    this.host.store.commit(`deleted ${name}`, removePieces(this.host.store.doc, [id]))
    if (landing) this.setSelection(itemIdOf(landing), landing, connectionOf(landing))
    else this.setSelection(null, null)
    if (this.armed?.flex) this.flexTarget = this.defaultFlexTarget()
    this.render()
    this.focusCurrent()
    this.host.announce(`deleted ${name}`)
  }

  // ---------------------------------------------------------------- keyboard

  private onKeyDown(e: KeyboardEvent): void {
    const mod = e.ctrlKey || e.metaKey
    const key = e.key
    const handled = (): void => {
      e.preventDefault()
      e.stopPropagation()
    }

    // The menu key, or Shift+F10: the menu for the selected piece. Browsers send their own
    // context-menu event for these too, but not all of them do, so it is handled here.
    if (key === 'ContextMenu' || (key === 'F10' && e.shiftKey)) {
      if (!this.host.contextMenu) return
      handled()
      const id = this.sel.piece
      const box = (
        (id && this.svg.querySelector(`[data-piece="${id}"]`)) ||
        this.svg
      ).getBoundingClientRect()
      this.host.contextMenu({ x: box.left + box.width / 2, y: box.top + box.height / 2 }, id)
      return
    }

    if (mod && (key.toLowerCase() === 'z' || key.toLowerCase() === 'y')) {
      handled()
      if (!this.canEdit()) return
      const redo = key.toLowerCase() === 'y' || e.shiftKey
      const done = redo ? this.host.store.redo() : this.host.store.undo()
      if (!done) this.host.announce(redo ? 'nothing to redo' : 'nothing to undo')
      this.render()
      if (this.armed?.flex) {
        this.flexTarget = this.defaultFlexTarget()
        this.renderGhost()
      }
      this.focusCurrent()
      return
    }
    if (mod) return

    if (e.altKey && key.startsWith('Arrow')) {
      handled()
      const step = e.shiftKey ? 10 : 1
      const dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0
      const dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0
      if (this.armed?.flex) {
        // Moving the far end of the ghost run makes it a free end.
        const plan = this.flexPlan()
        if (!plan) return
        this.flexTarget = { kind: 'free', x: plan.end.x + dx, y: plan.end.y + dy, turn: 0 }
        this.renderGhost()
        this.host.announce(this.flexSummary())
      } else if (this.armed && !this.sel.end) {
        this.free.x += dx
        this.free.y += dy
        this.renderGhost()
      } else if (!this.reshapeSelectedEnd({ dx, dy })) {
        this.moveSelected({ dx, dy }, 'moved')
      }
      return
    }
    if (e.altKey) return

    switch (key) {
      case 'ArrowRight':
        handled()
        return this.travel(1)
      case 'ArrowLeft':
        handled()
        return this.travel(-1)
      case 'ArrowUp':
        handled()
        return this.chooseBranch(-1)
      case 'ArrowDown':
        handled()
        return this.chooseBranch(1)
      case 'End':
        handled()
        return this.cycleOpenEnds(1)
      case 'Home':
        handled()
        return this.cycleOpenEnds(-1)
      case 'Enter':
      case ' ':
        if (!this.armed) return
        handled()
        return this.place()
      case 'f':
      case 'F':
        if (!this.armed) return
        handled()
        return this.cycleAttach()
      case 'r':
      case 'R': {
        handled()
        const turn = e.shiftKey ? 1 : 15
        if (this.armed?.flex) {
          if (this.flexTarget?.kind === 'free') {
            this.flexTarget = { ...this.flexTarget, turn: this.flexTarget.turn + turn }
            this.renderGhost()
            this.host.announce(this.flexSummary())
          } else {
            this.host.announce('this run goes to an open end. press F for a free end to turn.')
          }
          return
        }
        if (this.armed && !this.sel.end) {
          this.free.rot = normalizeDeg(this.free.rot + turn)
          return this.renderGhost()
        }
        if (this.reshapeSelectedEnd({ turn })) return
        return this.moveSelected({ rot: turn }, 'turned')
      }
      case 'Delete':
      case 'Backspace':
        handled()
        return this.deleteSelected()
      case 'Escape':
        if (this.armed) {
          handled()
          this.disarm()
          this.host.announce('cancelled')
        } else if (this.sel.piece) {
          handled()
          this.setSelection(null, null)
          this.render()
          this.focusCurrent()
          this.host.announce('nothing selected')
        }
        return
      case '+':
      case '=':
        handled()
        return this.zoomBy(0.8)
      case '-':
      case '_':
        handled()
        return this.zoomBy(1.25)
      case '0':
        handled()
        return this.fit()
    }
  }

  // ---------------------------------------------------------------- pointer

  private onWheel(e: WheelEvent): void {
    e.preventDefault()
    this.zoomAt(e.clientX, e.clientY, Math.exp(e.deltaY * 0.0015))
  }

  private onPointerDown(e: PointerEvent): void {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    // Control-click is a right-click on a Mac: it opens the menu and must not start a drag,
    // because the button's release goes to the menu and the drag would never end.
    if (e.ctrlKey && e.pointerType === 'mouse') return
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    this.svg.setPointerCapture(e.pointerId)

    if (this.pointers.size === 2) {
      // A second finger turns whatever was happening into a pinch.
      this.cancelDrag()
      this.pan = null
      const [a, b] = [...this.pointers.values()] as [
        { x: number; y: number },
        { x: number; y: number },
      ]
      this.pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, width: this.view.w }
      return
    }

    const target = e.target as Element
    if (target.closest('.ed-ghost') && this.armed) {
      e.preventDefault()
      this.place()
      return
    }
    const endEl = target.closest<SVGGElement>('[data-end]')
    if (endEl) {
      e.preventDefault()
      const id = endEl.dataset.end!
      if (this.armed?.flex && id !== this.sel.end && itemIdOf(id) !== this.sel.piece) {
        // With flex in hand, clicking another open end runs the flex to it.
        this.flexTarget = { kind: 'end', id }
        this.place()
        return
      }
      this.setSelection(itemIdOf(id), id, connectionOf(id))
      if (this.armed?.flex) this.flexTarget = this.defaultFlexTarget()
      this.render()
      this.focusCurrent()
      this.announceSelection()
      const item = this.host.graph().items.get(itemIdOf(id))
      if (item?.kind === 'flex' && !this.armed && !this.host.readOnly()) {
        this.flexDrag = {
          id: item.id,
          end: connectionOf(id),
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          moved: false,
          run: null,
          snapped: false,
        }
      }
      return
    }
    const pieceEl = target.closest<SVGGElement>('[data-piece]')
    if (pieceEl) {
      e.preventDefault()
      const id = pieceEl.dataset.piece!
      if (this.armed) this.disarm()
      this.setSelection(id, null)
      this.render()
      this.focusCurrent()
      this.announceSelection()
      const item = this.host.graph().items.get(id)
      if (item?.def && !this.host.readOnly()) {
        this.drag = {
          id,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          origin: item.placement,
          def: item.def,
          pose: { x: item.placement.x, y: item.placement.y, rot: item.placement.rot },
          moved: false,
          snapped: false,
        }
      }
      return
    }
    this.pan = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      viewX: this.view.x,
      viewY: this.view.y,
      moved: false,
    }
  }

  private onPointerMove(e: PointerEvent): void {
    if (this.pointers.has(e.pointerId)) {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    }

    if (this.pinch && this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()] as [
        { x: number; y: number },
        { x: number; y: number },
      ]
      const distance = Math.hypot(a.x - b.x, a.y - b.y) || 1
      const target = Math.min(
        MAX_WIDTH,
        Math.max(MIN_WIDTH, (this.pinch.width * this.pinch.distance) / distance),
      )
      this.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, target / this.view.w)
      return
    }

    if (this.flexDrag && e.pointerId === this.flexDrag.pointerId) {
      const moved = Math.hypot(e.clientX - this.flexDrag.startX, e.clientY - this.flexDrag.startY)
      if (!this.flexDrag.moved && moved < 4) return
      this.flexDrag.moved = true
      this.dragFlexEnd(this.toWorld(e.clientX, e.clientY))
      return
    }

    if (this.drag && e.pointerId === this.drag.pointerId) {
      const dxPx = e.clientX - this.drag.startX
      const dyPx = e.clientY - this.drag.startY
      if (!this.drag.moved && Math.hypot(dxPx, dyPx) < 4) return
      this.drag.moved = true
      this.dragTo(dxPx * this.mmPerPx(), dyPx * this.mmPerPx())
      return
    }

    if (this.pan && e.pointerId === this.pan.pointerId) {
      const dx = e.clientX - this.pan.startX
      const dy = e.clientY - this.pan.startY
      if (!this.pan.moved && Math.hypot(dx, dy) < 4) return
      this.pan.moved = true
      this.view.x = this.pan.viewX - dx * this.mmPerPx()
      this.view.y = this.pan.viewY - dy * this.mmPerPx()
      this.applyView()
      return
    }

    if (e.pointerType !== 'mouse' || !this.armed) return
    const p = this.toWorld(e.clientX, e.clientY)
    if (this.armed.flex) {
      // The far end of the ghost run follows the pointer, catching on open ends it passes.
      const reach = SNAP.distancePx * this.mmPerPx()
      const near = this.flexCandidates().find((c) => Math.hypot(c.x - p.x, c.y - p.y) < reach)
      this.flexTarget = near
        ? { kind: 'end', id: near.id }
        : { kind: 'free', x: p.x, y: p.y, turn: 0 }
      this.renderGhost()
    } else if (!this.sel.end) {
      // A ghost with no open end to attach to follows the pointer.
      this.free.x = p.x
      this.free.y = p.y
      this.renderGhost()
    }
  }

  /** Ends that are open now, or will be once the dragged piece is pulled away from them. */
  private snapTargets(movingId: string): Endpoint[] {
    const graph = this.host.graph()
    const targets: Endpoint[] = []
    for (const end of graph.endpoints.values()) {
      if (end.piece === movingId) continue
      const partner = graph.partner.get(end.id)
      if (!partner || itemIdOf(partner) === movingId) targets.push(end)
    }
    return targets
  }

  /** Moves the dragged piece on screen only, snapping to a nearby open end. */
  private dragTo(dx: number, dy: number): void {
    const drag = this.drag!
    const tentative: Placement = { ...drag.origin, x: drag.origin.x + dx, y: drag.origin.y + dy }
    const snap = findSnap(
      pieceEndpoints(drag.id, tentative, drag.def),
      this.snapTargets(drag.id),
      SNAP.distancePx * this.mmPerPx(),
      SNAP.heading,
    )
    const placed = snap
      ? attachPlacement(drag.origin.part, drag.def, snap.moving.index, snap.target)
      : tentative
    drag.pose = { x: placed.x, y: placed.y, rot: placed.rot }
    drag.snapped = Boolean(snap)
    const g = this.svg.querySelector<SVGGElement>(`[data-piece="${drag.id}"]`)
    g?.setAttribute('transform', `translate(${placed.x} ${placed.y}) rotate(${placed.rot})`)
    this.ends.setAttribute('visibility', 'hidden')
  }

  /** Reshapes a flex run on screen only, as its open end is dragged. */
  private dragFlexEnd(point: { x: number; y: number }): void {
    const drag = this.flexDrag!
    const graph = this.host.graph()
    const fixed = graph.endpoints.get(endpointId(drag.id, drag.end === 1 ? 0 : 1))
    if (!fixed) return
    const reach = SNAP.distancePx * this.mmPerPx()
    const near = this.snapTargets(drag.id).find(
      (t) => !graph.partner.has(t.id) && Math.hypot(t.x - point.x, t.y - point.y) < reach,
    )
    const start: Pose = { x: fixed.x, y: fixed.y, rot: normalizeDeg(fixed.heading + 180) }
    const target: Pose = near
      ? { x: near.x, y: near.y, rot: normalizeDeg(near.heading + 180) }
      : { x: point.x, y: point.y, rot: arcHeadingTo(start, point) }
    const result = this.reshaped(drag.id, drag.end, target)
    const g = this.svg.querySelector<SVGGElement>(`[data-piece="${drag.id}"]`)
    this.ends.setAttribute('visibility', 'hidden')
    if (!result || !result.fit.ok) {
      // It cannot bend that far: leave the last good shape on screen.
      return
    }
    drag.run = result.run
    drag.snapped = Boolean(near)
    g?.setAttribute(
      'transform',
      `translate(${result.run.x} ${result.run.y}) rotate(${result.run.rot})`,
    )
    const d = this.pathFor(flexDef(result.run.segments))
    for (const path of g?.querySelectorAll('path') ?? []) path.setAttribute('d', d)
    for (const mark of g?.querySelectorAll('[data-mark]') ?? []) mark.remove()
  }

  private cancelDrag(): void {
    if (!this.drag && !this.flexDrag) return
    this.drag = null
    this.flexDrag = null
    this.ends.removeAttribute('visibility')
    this.render()
  }

  private onPointerUp(e: PointerEvent): void {
    this.pointers.delete(e.pointerId)
    if (this.svg.hasPointerCapture(e.pointerId)) this.svg.releasePointerCapture(e.pointerId)
    if (this.pointers.size < 2) this.pinch = null

    if (this.flexDrag && e.pointerId === this.flexDrag.pointerId) {
      const drag = this.flexDrag
      this.flexDrag = null
      this.ends.removeAttribute('visibility')
      if (drag.moved && e.type === 'pointerup') {
        if (drag.run) {
          this.host.store.commit(
            'reshaped flex',
            reshapeFlex(this.host.store.doc, drag.id, drag.run),
          )
          this.host.announce(drag.snapped ? 'reshaped flex, joined' : 'reshaped flex')
        } else {
          this.host.announce('the flex cannot bend that far, so it was left as it was')
        }
      }
      this.render()
      this.focusCurrent()
      return
    }

    if (this.drag && e.pointerId === this.drag.pointerId) {
      const drag = this.drag
      this.drag = null
      this.ends.removeAttribute('visibility')
      if (drag.moved && e.type === 'pointerup') {
        const info = this.info(drag.id)
        const label = `moved ${info?.part.partNumber ?? 'piece'}`
        this.host.store.commit(label, movePiece(this.host.store.doc, drag.id, drag.pose))
        this.setSelection(drag.id, null)
        this.host.announce(drag.snapped ? `${label}, joined` : label)
      }
      this.render()
      this.focusCurrent()
      return
    }

    if (this.pan && e.pointerId === this.pan.pointerId) {
      const pan = this.pan
      this.pan = null
      if (pan.moved || e.type !== 'pointerup') return
      // A plain click on the table: place what is in hand there, or clear the selection.
      if (this.armed?.flex) {
        const p = this.toWorld(e.clientX, e.clientY)
        this.flexTarget = { kind: 'free', x: p.x, y: p.y, turn: 0 }
        this.place()
        return
      }
      if (this.armed && !this.sel.end) {
        const p = this.toWorld(e.clientX, e.clientY)
        this.free.x = p.x
        this.free.y = p.y
        this.place()
        return
      }
      if (this.armed) this.disarm()
      this.setSelection(null, null)
      this.render()
      this.focusCurrent()
    }
  }
}
