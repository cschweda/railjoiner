import {
  SNAP,
  addPiece,
  attachPlacement,
  endpointId,
  findSnap,
  inward,
  movePiece,
  nextId,
  normalizeDeg,
  pieceEndpoints,
  removePieces,
  rotate,
  svgPath,
  type CatalogPart,
  type Endpoint,
  type LayoutStore,
  type PartIndex,
  type PieceDef,
  type Placement,
  type TrackGraph,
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
  /** The selected piece, if any. */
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
  readOnly(): boolean
  /** Says what just happened, for the status line and screen readers. */
  announce(message: string): void
  selectionChanged(selection: EditorSelection): void
}

const NS = 'http://www.w3.org/2000/svg'
const MIN_WIDTH = 60
const MAX_WIDTH = 30000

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

const pieceOf = (endpoint: string): string => endpoint.slice(0, endpoint.lastIndexOf('.'))
const indexOf = (endpoint: string): number => Number(endpoint.slice(endpoint.lastIndexOf('.') + 1))

interface Drag {
  id: string
  pointerId: number
  startX: number
  startY: number
  origin: Placement
  pose: { x: number; y: number; rot: number }
  moved: boolean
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

export class EditorView {
  private readonly svg: SVGSVGElement
  private readonly bench: SVGGElement
  private readonly track: SVGGElement
  private readonly ends: SVGGElement
  private readonly ghost: SVGGElement
  private readonly pathCache = new Map<string, string>()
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
  private armed: { part: string; attach: number } | null = null
  /** Where the ghost sits when there is no open end to attach to. */
  private free = { x: 200, y: 200, rot: 0 }
  private drag: Drag | null = null
  private pan: Pan | null = null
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
    const part = this.host.index().part(partId)
    if (!part || !this.host.index().def(partId)) return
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
      else this.placeFreeGhostInView()
    }
    this.armed = { part: partId, attach: 0 }
    this.render()
    this.focusCurrent()
    const where = this.sel.end ? 'at the open end' : 'on the table'
    this.host.announce(
      `${part.partNumber}, ${spoken(part.name)}, ready ${where}. F turns it, Enter places it, Escape cancels.`,
    )
    this.emitSelection()
  }

  /** Selects a piece by id, for the pieces table. */
  select(pieceId: string, focus = true): void {
    if (!this.host.store.doc.track.pieces[pieceId]) return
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

    if (this.sel.piece && !doc.track.pieces[this.sel.piece]) this.sel = { piece: null, end: null }
    if (this.sel.end && (!graph.endpoints.has(this.sel.end) || graph.partner.has(this.sel.end))) {
      this.sel.end = null
    }
    if (this.host.readOnly()) this.armed = null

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
    for (const [id, placement] of Object.entries(doc.track.pieces)) {
      const part = index.part(placement.part)
      const def = index.def(placement.part)
      const selected = this.sel.piece === id && !this.sel.end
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
      const joined = def.connections.filter((_, k) => graph.partner.has(endpointId(id, k))).length
      g.setAttribute('aria-label', pieceLabel(part, joined, def.connections.length))
      if (selected) g.setAttribute('aria-current', 'true')
      const d = this.pathFor(placement.part, def)
      el('path', { d, class: 'ed-ring' }, g)
      el('path', { d, class: 'ed-ring-gap' }, g)
      el('path', { d, class: 'ed-hit' }, g)
      el('path', { d, class: 'ed-line' }, g)
      if (def.routes) {
        const mark = el('g', { 'data-mark': '0 0 0' }, g)
        el('circle', { r: 5.5, class: 'ed-turnout' }, mark)
      }
      if (this.sel.piece === id) {
        for (const c of def.connections) {
          const mark = el('g', { 'data-mark': `${c.x} ${c.y} 0` }, g)
          el('rect', { x: -6, y: -6, width: 12, height: 12, class: 'ed-handle' }, mark)
        }
      }
    }

    this.ends.replaceChildren()
    for (const end of graph.openEnds) {
      const part = index.part(doc.track.pieces[end.piece]?.part ?? '')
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

  private renderGhost(): void {
    this.ghost.replaceChildren()
    const placement = this.ghostPlacement()
    if (!placement) return
    const def = this.host.index().def(placement.part)
    if (!def) return
    const g = el(
      'g',
      { transform: `translate(${placement.x} ${placement.y}) rotate(${placement.rot})` },
      this.ghost,
    )
    el('path', { d: this.pathFor(placement.part, def), class: 'ed-hit ed-ghost-hit' }, g)
    el('path', { d: this.pathFor(placement.part, def), class: 'ed-ghost-line' }, g)
  }

  private ghostPlacement(): Placement | null {
    if (!this.armed) return null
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

  private pathFor(partId: string, def: PieceDef): string {
    let d = this.pathCache.get(partId)
    if (d === undefined) {
      d = def.paths.map((p) => svgPath(inward(def.connections[p.from]!), p.parts)).join('')
      this.pathCache.set(partId, d)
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
      this.fit()
      return
    }
    // Keep the scale and the centre; change only how much is shown.
    const scale = this.mmPerPx()
    const cy = this.view.y + this.view.h / 2
    this.view.h = (this.view.w / width) * height
    this.view.y = cy - this.view.h / 2
    void scale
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
    const empty = Object.keys(this.host.store.doc.track.pieces).length === 0
    this.free = empty
      ? { x: minX + 300, y: minY + 150, rot: 0 }
      : { x: this.view.x + this.view.w / 2, y: this.view.y + this.view.h / 2, rot: 0 }
  }

  // ---------------------------------------------------------------- selection and focus

  private setSelection(piece: string | null, end: string | null, fwd?: number): void {
    this.sel = { piece, end }
    if (fwd !== undefined) this.fwd = fwd
    else if (piece) {
      const placement = this.host.store.doc.track.pieces[piece]
      const def = placement && this.host.index().def(placement.part)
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

  private partOf(
    pieceId: string,
  ): { part: CatalogPart; def: PieceDef; placement: Placement } | null {
    const placement = this.host.store.doc.track.pieces[pieceId]
    const part = placement && this.host.index().part(placement.part)
    const def = placement && this.host.index().def(placement.part)
    return placement && part && def ? { part, def, placement } : null
  }

  private announceSelection(): void {
    if (!this.sel.piece) return
    const info = this.partOf(this.sel.piece)
    if (!info) return
    const graph = this.host.graph()
    if (this.sel.end) {
      this.host.announce(`open end of ${spoken(info.part.name)}, ${info.part.partNumber}`)
      return
    }
    const joined = info.def.connections.filter((_, k) =>
      graph.partner.has(endpointId(this.sel.piece!, k)),
    ).length
    this.host.announce(pieceLabel(info.part, joined, info.def.connections.length))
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
    const pieces = Object.keys(this.host.store.doc.track.pieces)
    if (!this.sel.piece) {
      if (pieces[0]) this.select(pieces[0])
      else this.host.announce('the plan is empty. choose a part from the part strip to start.')
      return
    }
    const info = this.partOf(this.sel.piece)
    if (!info) return
    const graph = this.host.graph()

    if (this.sel.end) {
      // On an open end: forward goes nowhere, back returns to the piece.
      if (direction === 1 && indexOf(this.sel.end) === this.fwd) {
        this.host.announce('open end. nothing joined here yet.')
        return
      }
      if (direction === -1 && indexOf(this.sel.end) !== this.fwd) {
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
      const next = this.partOf(pieceOf(partner))
      const entered = indexOf(partner)
      // Keep "forward" pointing the same way along the line after the move.
      const fwd = direction === 1 && next ? this.through(next.def, entered) : entered
      this.setSelection(pieceOf(partner), null, fwd)
    }
    this.render()
    this.focusCurrent()
    this.announceSelection()
  }

  private chooseBranch(step: 1 | -1): void {
    const info = this.sel.piece ? this.partOf(this.sel.piece) : null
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
    this.render()
    this.focusCurrent()
    this.host.announce(
      `${ends.indexOf(next) + 1} of ${ends.length}: ${this.currentElement().getAttribute('aria-label')}`,
    )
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
    const part = this.host.index().part(this.armed.part)
    const def = this.host.index().def(this.armed.part)
    if (!part || !def) return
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
    const info = this.partOf(this.sel.piece)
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

  private deleteSelected(): void {
    if (!this.sel.piece || !this.canEdit()) return
    const id = this.sel.piece
    const info = this.partOf(id)
    const before = this.host.graph()
    // After deleting, land on the end this piece was joined to, so Delete walks back along the line.
    const neighbours = (info?.def.connections ?? [])
      .map((_, k) => before.partner.get(endpointId(id, k)))
      .filter((p): p is string => Boolean(p))
    const back = info
      ? before.partner.get(endpointId(id, this.through(info.def, this.fwd)))
      : undefined
    const landing = back ?? neighbours[0]
    this.host.store.commit(
      `deleted ${info?.part.partNumber ?? 'piece'}`,
      removePieces(this.host.store.doc, [id]),
    )
    if (landing) this.setSelection(pieceOf(landing), landing, indexOf(landing))
    else this.setSelection(null, null)
    this.render()
    this.focusCurrent()
    this.host.announce(`deleted ${info?.part.partNumber ?? 'piece'}`)
  }

  // ---------------------------------------------------------------- keyboard

  private onKeyDown(e: KeyboardEvent): void {
    const mod = e.ctrlKey || e.metaKey
    const key = e.key
    const handled = (): void => {
      e.preventDefault()
      e.stopPropagation()
    }

    if (mod && key.toLowerCase() === 'z') {
      handled()
      if (!this.canEdit()) return
      const done = e.shiftKey ? this.host.store.redo() : this.host.store.undo()
      if (!done) this.host.announce(e.shiftKey ? 'nothing to redo' : 'nothing to undo')
      this.render()
      this.focusCurrent()
      return
    }
    if (mod && key.toLowerCase() === 'y') {
      handled()
      if (!this.canEdit()) return
      if (!this.host.store.redo()) this.host.announce('nothing to redo')
      this.render()
      this.focusCurrent()
      return
    }
    if (mod) return

    if (e.altKey && key.startsWith('Arrow')) {
      handled()
      const step = e.shiftKey ? 10 : 1
      const dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0
      const dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0
      if (this.armed && !this.sel.end) {
        this.free.x += dx
        this.free.y += dy
        this.renderGhost()
      } else {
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
      case 'R':
        handled()
        if (this.armed && !this.sel.end) {
          this.free.rot = normalizeDeg(this.free.rot + (e.shiftKey ? 1 : 15))
          return this.renderGhost()
        }
        return this.moveSelected({ rot: e.shiftKey ? 1 : 15 }, 'turned')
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
      this.setSelection(pieceOf(id), id, indexOf(id))
      this.render()
      this.focusCurrent()
      this.announceSelection()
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
      const placement = this.host.store.doc.track.pieces[id]
      if (placement && !this.host.readOnly()) {
        this.drag = {
          id,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          origin: placement,
          pose: { x: placement.x, y: placement.y, rot: placement.rot },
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
    if (this.pointers.has(e.pointerId))
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })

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

    // A ghost with no open end to attach to follows the pointer.
    if (this.armed && !this.sel.end && e.pointerType === 'mouse') {
      const p = this.toWorld(e.clientX, e.clientY)
      this.free.x = p.x
      this.free.y = p.y
      this.renderGhost()
    }
  }

  /** Moves the dragged piece on screen only, snapping to a nearby open end. */
  private dragTo(dx: number, dy: number): void {
    const drag = this.drag!
    const def = this.host.index().def(drag.origin.part)
    if (!def) return
    const graph = this.host.graph()
    const tentative: Placement = { ...drag.origin, x: drag.origin.x + dx, y: drag.origin.y + dy }
    // Ends that are open now, or will be once this piece is pulled away from them.
    const targets: Endpoint[] = []
    for (const end of graph.endpoints.values()) {
      if (end.piece === drag.id) continue
      const partner = graph.partner.get(end.id)
      if (!partner || pieceOf(partner) === drag.id) targets.push(end)
    }
    const snap = findSnap(
      pieceEndpoints(drag.id, tentative, def),
      targets,
      SNAP.distancePx * this.mmPerPx(),
      SNAP.heading,
    )
    const placed = snap
      ? attachPlacement(drag.origin.part, def, snap.moving.index, snap.target)
      : tentative
    drag.pose = { x: placed.x, y: placed.y, rot: placed.rot }
    drag.snapped = Boolean(snap)
    const g = this.svg.querySelector<SVGGElement>(`[data-piece="${drag.id}"]`)
    g?.setAttribute('transform', `translate(${placed.x} ${placed.y}) rotate(${placed.rot})`)
    g?.classList.toggle('is-snapped', drag.snapped)
    this.ends.setAttribute('visibility', 'hidden')
  }

  private cancelDrag(): void {
    if (!this.drag) return
    this.drag = null
    this.ends.removeAttribute('visibility')
    this.render()
  }

  private onPointerUp(e: PointerEvent): void {
    this.pointers.delete(e.pointerId)
    if (this.svg.hasPointerCapture(e.pointerId)) this.svg.releasePointerCapture(e.pointerId)
    if (this.pointers.size < 2) this.pinch = null

    if (this.drag && e.pointerId === this.drag.pointerId) {
      const drag = this.drag
      this.drag = null
      this.ends.removeAttribute('visibility')
      if (drag.moved && e.type === 'pointerup') {
        const info = this.partOf(drag.id)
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
      // A plain click on the table: place a free ghost there, or clear the selection.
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
