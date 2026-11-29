import {
  boundsOf,
  compose,
  endpointId,
  inward,
  poseOnPath,
  routeOf,
  svgPath,
  type Circuit,
  type LayoutDocument,
  type TrackGraph,
  type TrackPosition,
  type TurnoutStates,
} from '@railjoiner/engine'

/**
 * The 2D run view: the plan seen from above with a train on it. A plain TypeScript view;
 * the train is moved by writing transforms straight to the SVG, never through Vue.
 */

const NS = 'http://www.w3.org/2000/svg'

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

export interface RunScene {
  doc: LayoutDocument
  graph: TrackGraph
  circuit: Circuit
  turnouts: TurnoutStates
}

export class RunView {
  private readonly svg: SVGSVGElement
  private readonly track: SVGGElement
  private readonly train: SVGGElement
  private vehicles: SVGRectElement[] = []
  private scene: RunScene | null = null

  constructor(
    container: HTMLElement,
    private readonly onTurnout: (id: string) => void,
  ) {
    this.svg = el('svg', { 'aria-hidden': 'true' })
    this.track = el('g', {}, this.svg)
    this.train = el('g', {}, this.svg)
    container.appendChild(this.svg)
    this.svg.addEventListener('click', (e) => {
      const id = (e.target as Element).closest<SVGElement>('[data-turnout]')?.dataset.turnout
      if (id) this.onTurnout(id)
    })
  }

  destroy(): void {
    this.svg.remove()
  }

  /** Redraws the track: live track solid, dead track thin and broken, turnouts as set. */
  draw(scene: RunScene): void {
    this.scene = scene
    const { doc, graph, circuit, turnouts } = scene
    const points = [...doc.benchwork.outline]
    for (const e of graph.endpoints.values()) points.push([e.x, e.y])
    const b = boundsOf(points)
    const pad = Math.max(b.width, b.depth) * 0.05
    this.svg.setAttribute(
      'viewBox',
      `${b.minX - pad} ${b.minY - pad} ${b.width + 2 * pad} ${b.depth + 2 * pad}`,
    )
    this.track.replaceChildren()
    el(
      'polygon',
      { points: doc.benchwork.outline.map((p) => p.join(',')).join(' '), class: 'ed-outline' },
      this.track,
    )
    for (const item of graph.items.values()) {
      if (!item.def) continue
      item.def.paths.forEach((path, i) => {
        const start = compose(item.placement, inward(item.def!.connections[path.from]!))
        const live = circuit.supply(item.id, i) !== null
        el(
          'path',
          { d: svgPath(start, path.parts), class: `rn-track${live ? '' : ' is-dead'}` },
          this.track,
        )
      })
      for (const stub of item.def.stubs ?? []) {
        const start = compose(item.placement, inward(item.def.connections[stub.from]!))
        el('path', { d: svgPath(start, stub.parts), class: 'rn-track is-dead' }, this.track)
      }
    }
    // Turnouts on top: a ring at the points, with a short line showing the route set.
    const unit = Math.max(b.width, b.depth) / 140
    for (const item of graph.items.values()) {
      const route = routeOf(item, turnouts)
      if (!item.def?.routes || !route) continue
      const end = graph.endpoints.get(endpointId(item.id, 0))!
      const selected = item.def.routes[route]?.[0] ?? 0
      const along = poseOnPath(item, selected, unit * 5)
      el(
        'path',
        { d: `M${end.x} ${end.y}L${along.x} ${along.y}`, class: 'rn-route', 'stroke-width': unit },
        this.track,
      )
      el(
        'circle',
        { cx: end.x, cy: end.y, r: unit * 1.4, class: 'rn-turnout', 'data-turnout': item.id },
        this.track,
      )
    }
  }

  /** Puts the vehicles where they are now. `locos` marks the locomotives. */
  place(
    positions: readonly TrackPosition[],
    lengths: readonly number[],
    locos: readonly boolean[] = [true],
  ): void {
    const scene = this.scene
    if (!scene) return
    while (this.vehicles.length < positions.length) {
      this.vehicles.push(el('rect', { y: -9, height: 18 }, this.train))
    }
    this.vehicles.forEach((rect, i) => {
      const position = positions[i]
      const item = position && scene.graph.items.get(position.item)
      if (!position || !item?.def) {
        rect.setAttribute('visibility', 'hidden')
        return
      }
      const pose = poseOnPath(item, position.path, position.s)
      const length = lengths[i] ?? 80
      rect.removeAttribute('visibility')
      rect.setAttribute('class', locos[i] ? 'rn-loco' : 'rn-car')
      rect.setAttribute('x', String(-length / 2))
      rect.setAttribute('width', String(length))
      const facing = position.dir > 0 ? pose.rot : pose.rot + 180
      rect.setAttribute('transform', `translate(${pose.x} ${pose.y}) rotate(${facing})`)
    })
  }
}
