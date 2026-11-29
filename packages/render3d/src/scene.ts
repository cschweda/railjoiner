import {
  boundsOf,
  heightOnPath,
  poseOnPath,
  type LayoutDocument,
  type Terrain,
  type TrackGraph,
  type TrackPosition,
} from '@railjoiner/engine'
import {
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh as ThreeMesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Shape,
  Vector3,
  WebGLRenderer,
} from 'three'
import { TRACK, buildTrack, type Mesh } from './track'

/**
 * The 3D view of a layout: the table, the track and a train, seen from overhead, from
 * trackside or from the cab. Three.js is used directly; nothing here touches Vue.
 *
 * This file is only ever loaded on demand, the first time a 3D view is opened.
 */

export type CameraMode = 'overhead' | 'trackside' | 'cab'

/** Daylight colors. The scene is always lit as daytime, whatever the page's theme. */
const COLOR = {
  sky: 0xd5e5f2,
  ground: 0xb7c78e,
  edge: 0x8f9a72,
  roadbed: 0xada696,
  incline: 0x9aa878,
  pier: 0xb9b6ae,
  road: 0x5c5f63,
  rail: 0x4a4f55,
  tie: 0x5b4a3a,
  loco: 0x23272b,
  locoTop: 0xff4a1c,
  cars: [0x8c6a4a, 0x9fa9b5, 0xd9c9a8, 0x6e8052, 0xb5533c],
}

const FOAM = 50
/** Car body, in millimeters: about 10 ft wide and 11 ft tall at 1:160. */
const BODY = { width: 18, height: 20, clearance: 4 }
/** What the scene needs to draw the scenery. Positions are layout coordinates, in millimeters. */
export interface SceneryInput {
  terrain: Terrain
  /** True for the carved, finished look; false for bare stepped foam. */
  finished: boolean
  structures: {
    x: number
    y: number
    rot: number
    /** Height of the ground it stands on. */
    ground: number
    width: number
    depth: number
    height: number
    roof: 'gable' | 'flat'
    walls: number
    top: number
  }[]
  trees: { x: number; y: number; size: number; ground: number }[]
  portals: { x: number; y: number; z: number; rot: number }[]
  /** Roads, each a line of points down its middle. They lie flat on the table. */
  roads?: { points: readonly (readonly [number, number])[]; width: number }[]
}

const HILL = {
  finished: () => new MeshStandardMaterial({ color: 0x8da068, roughness: 1, side: DoubleSide }),
  // Foam board, alternating two shades so the layers can be counted.
  bare: (k: number) =>
    new MeshStandardMaterial({ color: k % 2 === 0 ? 0xe8b9c4 : 0xdda3b1, roughness: 0.9 }),
}

/**
 * A smooth skin over a hill's layers. Every layer has the same number of points, in the same
 * order, so each can be joined to the next with a band of triangles.
 */
function loft(
  layers: readonly (readonly (readonly [number, number])[])[],
  sheet: number,
): BufferGeometry {
  const positions: number[] = []
  const indices: number[] = []
  const n = layers[0]!.length
  const rings: { points: readonly (readonly [number, number])[]; y: number }[] = layers.map(
    (points, k) => ({ points, y: k * sheet }),
  )
  // The summit: the top layer drawn in toward its middle, at the full height.
  const top = layers.at(-1)!
  const cx = top.reduce((sum, p) => sum + p[0], 0) / n
  const cy = top.reduce((sum, p) => sum + p[1], 0) / n
  rings.push({
    points: top.map(([x, y]) => [cx + (x - cx) * 0.45, cy + (y - cy) * 0.45] as const),
    y: layers.length * sheet,
  })
  for (const ring of rings) for (const [x, y] of ring.points) positions.push(x, ring.y, y)
  for (let r = 0; r + 1 < rings.length; r++) {
    for (let i = 0; i < n; i++) {
      const a = r * n + i
      const b = r * n + ((i + 1) % n)
      indices.push(a, a + n, b, b, a + n, b + n)
    }
  }
  const apex = positions.length / 3
  positions.push(cx, layers.length * sheet, cy)
  const last = (rings.length - 1) * n
  for (let i = 0; i < n; i++) indices.push(last + i, apex, last + ((i + 1) % n))
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/** The engineer's eye, about 9 ft above the rail at 1:160. */
const CAB_EYE = 17

function geometryOf(mesh: Mesh): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(mesh.positions, 3))
  geometry.setIndex(mesh.indices)
  geometry.computeVertexNormals()
  return geometry
}

export class Scene3D {
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(50, 1, 2, 40_000)
  private readonly layout = new Group()
  private readonly train = new Group()
  private readonly scenery = new Group()
  private readonly resize: ResizeObserver
  private vehicles: Group[] = []
  private vehiclesMade = ''
  private graph: TrackGraph | null = null
  private mode: CameraMode = 'trackside'
  private center = new Vector3()
  private span = 2000
  /** Trackside camera: angle round the table, height angle, and distance as a share of the span. */
  private orbit = { azimuth: -0.6, elevation: 0.5, distance: 1.25 }
  private head: { position: Vector3; direction: Vector3 } | null = null
  private triangles = 0
  private complete = true
  private tracing = false

  constructor(private readonly container: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true })
    this.renderer.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1))
    this.scene.background = new Color(COLOR.sky)
    this.scene.add(new HemisphereLight(0xffffff, 0x8a8f7a, 1.6))
    this.scene.add(new AmbientLight(0xffffff, 0.35))
    const sun = new DirectionalLight(0xffffff, 1.9)
    sun.position.set(-0.5, 1, 0.35)
    this.scene.add(sun)
    this.scene.add(this.layout, this.scenery, this.train)

    const canvas = this.renderer.domElement
    canvas.setAttribute('aria-hidden', 'true')
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'
    container.appendChild(canvas)
    this.resize = new ResizeObserver(() => this.onResize())
    this.resize.observe(container)
    this.onResize()
  }

  destroy(): void {
    this.resize.disconnect()
    this.clear(this.layout)
    this.clear(this.train)
    this.clear(this.scenery)
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  private clear(group: Group): void {
    group.traverse((node) => {
      const mesh = node as ThreeMesh
      mesh.geometry?.dispose()
      const material = mesh.material
      if (Array.isArray(material)) material.forEach((m) => m.dispose())
      else material?.dispose()
    })
    group.clear()
  }

  private onResize(): void {
    const width = Math.max(1, this.container.clientWidth)
    const height = Math.max(1, this.container.clientHeight)
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.render()
  }

  /** Rebuilds the table and the track from the layout. */
  setLayout(doc: LayoutDocument, graph: TrackGraph): void {
    this.graph = graph
    this.clear(this.layout)

    // The table: the benchwork outline as a slab of foam with its top at height zero.
    const outline = doc.benchwork.outline
    const shape = new Shape()
    outline.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)))
    shape.closePath()
    const slab = new ExtrudeGeometry(shape, { depth: FOAM, bevelEnabled: false })
    // The shape is drawn in X and Y and extruded along Z; lay it flat, extruding downward.
    slab.applyMatrix4(new Matrix4().makeRotationX(Math.PI / 2))
    this.layout.add(
      new ThreeMesh(slab, [
        new MeshStandardMaterial({ color: COLOR.ground, roughness: 1 }),
        new MeshStandardMaterial({ color: COLOR.edge, roughness: 1 }),
      ]),
    )

    const support = doc.track.support ?? 'foam'
    const track = buildTrack(graph, support)
    if (track.support.indices.length > 0) {
      this.layout.add(
        new ThreeMesh(
          geometryOf(track.support),
          new MeshStandardMaterial({
            color: support === 'piers' ? COLOR.pier : COLOR.incline,
            roughness: 1,
            side: DoubleSide,
          }),
        ),
      )
    }
    this.layout.add(
      new ThreeMesh(
        geometryOf(track.roadbed),
        new MeshStandardMaterial({ color: COLOR.roadbed, roughness: 0.95 }),
      ),
      new ThreeMesh(
        geometryOf(track.rails),
        // Rail sides face both ways depending on which rail they are, so draw both faces.
        new MeshStandardMaterial({
          color: COLOR.rail,
          roughness: 0.45,
          metalness: 0.6,
          side: DoubleSide,
        }),
      ),
    )
    if (track.ties.length > 0) {
      const ties = new InstancedMesh(
        new BoxGeometry(TRACK.tieWidth, 0.5, TRACK.tieLength),
        new MeshStandardMaterial({ color: COLOR.tie, roughness: 1 }),
        track.ties.length,
      )
      const matrix = new Matrix4()
      const turn = new Quaternion()
      const up = new Vector3(0, 1, 0)
      const one = new Vector3(1, 1, 1)
      track.ties.forEach((tie, i) => {
        turn.setFromAxisAngle(up, (-tie.rot * Math.PI) / 180)
        matrix.compose(new Vector3(tie.x, tie.z + 0.25, tie.y), turn, one)
        ties.setMatrixAt(i, matrix)
      })
      this.layout.add(ties)
    }
    this.triangles = (track.roadbed.indices.length + track.rails.indices.length) / 3
    this.complete = track.complete

    const points = [...outline]
    for (const e of graph.endpoints.values()) points.push([e.x, e.y])
    const b = boundsOf(points)
    this.center.set(b.minX + b.width / 2, 0, b.minY + b.depth / 2)
    this.span = Math.max(b.width, b.depth, 300)
    this.render()
  }

  /** Rebuilds the hills, water, structures, trees and tunnel portals. */
  setScenery(input: SceneryInput): void {
    this.clear(this.scenery)
    const { terrain } = input
    const flat = new Matrix4().makeRotationX(Math.PI / 2)
    const shapeOf = (outline: readonly (readonly [number, number])[]): Shape => {
      const shape = new Shape()
      outline.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)))
      shape.closePath()
      return shape
    }

    // Roads: a flat band along each stretch, a hair above the table.
    const roads: Mesh = { positions: [], indices: [] }
    for (const road of input.roads ?? []) {
      for (let i = 0; i + 1 < road.points.length; i++) {
        const [x1, y1] = road.points[i]!
        const [x2, y2] = road.points[i + 1]!
        const length = Math.hypot(x2 - x1, y2 - y1)
        if (length < 0.01) continue
        // Each stretch runs half a width past its ends, so the corners are filled.
        const ux = (x2 - x1) / length
        const uy = (y2 - y1) / length
        const half = road.width / 2
        const base = roads.positions.length / 3
        for (const [along, across] of [
          [-half, -half],
          [-half, half],
          [length + half, half],
          [length + half, -half],
        ] as const) {
          const ax =
            i === 0 && along < 0 ? 0 : i + 2 === road.points.length && along > 0 ? length : along
          roads.positions.push(x1 + ux * ax - uy * across, 0.4, y1 + uy * ax + ux * across)
        }
        roads.indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
      }
    }
    if (roads.indices.length > 0) {
      this.scenery.add(
        new ThreeMesh(
          geometryOf(roads),
          new MeshStandardMaterial({ color: COLOR.road, roughness: 1, side: DoubleSide }),
        ),
      )
    }

    for (const hill of Object.values(terrain.hills)) {
      if (input.finished) {
        this.scenery.add(new ThreeMesh(loft(hill.layers, terrain.sheet), HILL.finished()))
      } else {
        // Bare foam: each layer a slab, stepped like the real stack.
        hill.layers.forEach((layer, k) => {
          const slab = new ExtrudeGeometry(shapeOf(layer), {
            depth: terrain.sheet,
            bevelEnabled: false,
          })
          slab.applyMatrix4(flat)
          slab.translate(0, (k + 1) * terrain.sheet, 0)
          this.scenery.add(new ThreeMesh(slab, HILL.bare(k)))
        })
      }
    }

    for (const water of Object.values(terrain.water)) {
      const surface = new ExtrudeGeometry(shapeOf(water.outline), {
        depth: 0.6,
        bevelEnabled: false,
      })
      surface.applyMatrix4(flat)
      surface.translate(0, 0.9, 0)
      this.scenery.add(
        new ThreeMesh(surface, new MeshStandardMaterial({ color: 0x6fa6d2, roughness: 0.25 })),
      )
    }

    for (const structure of input.structures) {
      const group = new Group()
      const walls = new ThreeMesh(
        new BoxGeometry(structure.width, structure.height, structure.depth),
        new MeshStandardMaterial({ color: structure.walls, roughness: 0.9 }),
      )
      walls.position.y = structure.height / 2
      group.add(walls)
      const top = new MeshStandardMaterial({ color: structure.top, roughness: 0.9 })
      if (structure.roof === 'gable') {
        // A triangular prism along the length of the building.
        const rise = structure.depth * 0.32
        const gable = new Shape()
        gable.moveTo(-structure.depth / 2 - 1.5, 0)
        gable.lineTo(structure.depth / 2 + 1.5, 0)
        gable.lineTo(0, rise)
        gable.closePath()
        const roof = new ExtrudeGeometry(gable, { depth: structure.width + 3, bevelEnabled: false })
        roof.translate(0, 0, -(structure.width + 3) / 2)
        roof.rotateY(Math.PI / 2)
        const mesh = new ThreeMesh(roof, top)
        mesh.position.y = structure.height
        group.add(mesh)
      } else {
        const roof = new ThreeMesh(
          new BoxGeometry(structure.width + 2, 1.5, structure.depth + 2),
          top,
        )
        roof.position.y = structure.height + 0.75
        group.add(roof)
      }
      group.position.set(structure.x, structure.ground, structure.y)
      group.rotation.y = (-structure.rot * Math.PI) / 180
      this.scenery.add(group)
    }

    if (input.trees.length > 0) {
      const trees = new InstancedMesh(
        new ConeGeometry(6, 18, 7),
        new MeshStandardMaterial({ color: 0x4c7a45, roughness: 1 }),
        input.trees.length,
      )
      const matrix = new Matrix4()
      const still = new Quaternion()
      input.trees.forEach((tree, i) => {
        matrix.compose(
          new Vector3(tree.x, tree.ground + 9 * tree.size, tree.y),
          still,
          new Vector3(tree.size, tree.size, tree.size),
        )
        trees.setMatrixAt(i, matrix)
      })
      this.scenery.add(trees)
    }

    // A tunnel mouth: a dark frame where the track goes into the hill.
    for (const portal of input.portals) {
      const mouth = new ThreeMesh(
        new BoxGeometry(3, 26, 24),
        new MeshStandardMaterial({ color: 0x1b1d20, roughness: 1 }),
      )
      mouth.position.set(portal.x, portal.z + 13, portal.y)
      mouth.rotation.y = (-portal.rot * Math.PI) / 180
      this.scenery.add(mouth)
    }
    this.render()
  }

  setCamera(mode: CameraMode): void {
    this.mode = mode
    const loco = this.vehicles[0]
    if (loco && this.head) loco.visible = mode !== 'cab'
    this.render()
  }

  /** Turns the trackside camera round the table, tilts it, or moves it in and out. */
  moveOrbit(change: { azimuth?: number; elevation?: number; zoom?: number }): void {
    const o = this.orbit
    o.azimuth += change.azimuth ?? 0
    o.elevation = Math.min(1.45, Math.max(0.06, o.elevation + (change.elevation ?? 0)))
    o.distance = Math.min(3, Math.max(0.15, o.distance * (change.zoom ?? 1)))
    this.render()
  }

  /**
   * Puts the vehicles where they are now and draws a frame. `locos` marks the locomotives;
   * the first vehicle is the locomotive the cab view rides in.
   */
  place(
    positions: readonly TrackPosition[],
    lengths: readonly number[],
    locos: readonly boolean[] = [true],
  ): void {
    const graph = this.graph
    if (!graph) return
    // The vehicles are built once and moved after that; a different train is built afresh.
    const made = lengths.map((l, i) => `${l}${locos[i] ? 'L' : ''}`).join(',')
    if (made !== this.vehiclesMade) {
      for (const vehicle of this.vehicles) {
        this.train.remove(vehicle)
        vehicle.traverse((o) => {
          if (o instanceof ThreeMesh) {
            o.geometry.dispose()
            ;(o.material as MeshStandardMaterial).dispose()
          }
        })
      }
      this.vehicles = []
      this.vehiclesMade = made
    }
    while (this.vehicles.length < positions.length) {
      const i = this.vehicles.length
      const length = lengths[i] ?? 80
      const vehicle = new Group()
      const body = new ThreeMesh(
        new BoxGeometry(length - 3, BODY.height, BODY.width),
        new MeshStandardMaterial({
          color: locos[i] ? COLOR.loco : COLOR.cars[i % COLOR.cars.length]!,
          roughness: 0.7,
        }),
      )
      body.position.y = BODY.clearance + BODY.height / 2
      vehicle.add(body)
      if (locos[i]) {
        // The locomotive's hood, so the front can be told from the back.
        const hood = new ThreeMesh(
          new BoxGeometry(length * 0.45, 3, BODY.width * 0.7),
          new MeshStandardMaterial({ color: COLOR.locoTop, roughness: 0.6 }),
        )
        hood.position.set(length * 0.22, BODY.clearance + BODY.height + 1.5, 0)
        vehicle.add(hood)
      }
      this.train.add(vehicle)
      this.vehicles.push(vehicle)
    }
    const railTop = TRACK.roadbedHeight + TRACK.railHeight
    this.head = null
    this.vehicles.forEach((vehicle, i) => {
      const position = positions[i]
      const item = position && graph.items.get(position.item)
      if (!position || !item?.def) {
        vehicle.visible = false
        return
      }
      const pose = poseOnPath(item, position.path, position.s)
      const height = heightOnPath(item, position.path, position.s) + railTop
      const facing = ((position.dir > 0 ? pose.rot : pose.rot + 180) * Math.PI) / 180
      // From the cab you look out of the locomotive, not at it.
      vehicle.visible = !(i === 0 && this.mode === 'cab')
      vehicle.position.set(pose.x, height, pose.y)
      vehicle.rotation.y = -facing
      if (i === 0) {
        const direction = new Vector3(Math.cos(facing), 0, Math.sin(facing))
        const half = (lengths[0] ?? 100) / 2
        this.head = {
          position: new Vector3(pose.x, height, pose.y).addScaledVector(direction, half),
          direction,
        }
      }
    })
    this.render()
  }

  private aim(): void {
    const camera = this.camera
    if (this.mode === 'cab' && this.head) {
      camera.fov = 62
      camera.near = 2
      camera.position.copy(this.head.position)
      camera.position.y += CAB_EYE
      camera.up.set(0, 1, 0)
      camera.lookAt(
        this.head.position.x + this.head.direction.x * 400,
        this.head.position.y + CAB_EYE * 0.35,
        this.head.position.z + this.head.direction.z * 400,
      )
    } else if (this.mode === 'overhead') {
      camera.fov = 40
      camera.near = 10
      const height =
        (this.span * 0.62) /
        Math.tan((camera.fov * Math.PI) / 360) /
        Math.max(1, camera.aspect * 0.62)
      camera.position.set(this.center.x, Math.max(height, this.span * 0.7), this.center.z)
      // "Up" is away from the viewer, so the plan reads the same way round as the 2D views.
      camera.up.set(0, 0, -1)
      camera.lookAt(this.center)
    } else {
      camera.fov = 45
      camera.near = 5
      const o = this.orbit
      const distance = this.span * o.distance
      camera.position.set(
        this.center.x + distance * Math.cos(o.elevation) * Math.sin(o.azimuth),
        distance * Math.sin(o.elevation),
        this.center.z + distance * Math.cos(o.elevation) * Math.cos(o.azimuth),
      )
      camera.up.set(0, 1, 0)
      camera.lookAt(this.center)
    }
    camera.updateProjectionMatrix()
  }

  render(): void {
    // While a photo is being made the canvas belongs to the path tracer.
    if (this.tracing) return
    this.aim()
    this.renderer.render(this.scene, this.camera)
  }

  /**
   * Hands the renderer, the scene and the camera as it is now aimed to the photo renderer,
   * and holds ordinary drawing off until `end` is called.
   */
  beginPhoto(): { renderer: WebGLRenderer; scene: Scene; camera: PerspectiveCamera; end(): void } {
    this.aim()
    this.camera.updateMatrixWorld()
    this.tracing = true
    return {
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
      end: () => {
        this.tracing = false
        this.render()
      },
    }
  }

  /** Facts about the scene, for tests and for the description read by screen readers. */
  stats(): {
    triangles: number
    vehicles: number
    mode: CameraMode
    camera: [number, number, number]
    /** False when the plan was too large to draw all of its track. */
    complete: boolean
  } {
    return {
      triangles: this.triangles,
      vehicles: this.vehicles.filter((v, i) => v.visible || (i === 0 && this.head !== null)).length,
      mode: this.mode,
      complete: this.complete,
      camera: [this.camera.position.x, this.camera.position.y, this.camera.position.z],
    }
  }
}
