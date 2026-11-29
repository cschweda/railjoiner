import {
  BufferAttribute,
  BufferGeometry,
  DirectionalLight,
  Matrix4,
  Mesh,
  Scene,
  type InstancedMesh,
  type Material,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Scene3D } from './scene'

/**
 * "Render a photo": path-traces the view the 3D scene is showing, in the browser, and gives
 * back a PNG. The path tracer is a separate download, fetched the first time a photo is
 * asked for; nothing else in the app needs it.
 *
 * Light comes from the sun already in the scene and from a plain gradient sky. A picture
 * gets cleaner with every pass, so the number of passes is the quality.
 */

export interface PhotoJob {
  /** Stops the render. `done` then resolves to null. */
  cancel(): void
  /** The finished picture as a PNG, or null if it was cancelled. Rejects if it cannot be made. */
  done: Promise<Blob | null>
}

export const PHOTO_PASSES = { min: 1, max: 2000 } as const

const nextFrame = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => resolve()))

const SUN_BOOST = 1.5
const SKY_LIGHT = 0.7

/** The most triangles an instanced mesh is expanded to for a photo. */
const MAX_EXPANDED = 2_000_000

/**
 * A plain copy of the scene for the path tracer: one mesh, one material, no instancing. The
 * path tracer does not draw instanced meshes (the ties and the trees) and muddles a mesh that
 * has several materials (the table), so each is turned into ordinary meshes here. Hidden
 * things, such as the locomotive the cab view rides in, are left out.
 */
function plainCopy(source: Scene): { scene: Scene; made: BufferGeometry[] } {
  const scene = new Scene()
  const made: BufferGeometry[] = []
  source.updateMatrixWorld(true)
  const add = (geometry: BufferGeometry, material: Material, world: Matrix4): void => {
    const mesh = new Mesh(geometry, material)
    mesh.matrixAutoUpdate = false
    mesh.matrix.copy(world)
    scene.add(mesh)
  }
  source.traverseVisible((node) => {
    if ((node as DirectionalLight).isDirectionalLight) {
      const sun = node as DirectionalLight
      // The sky does the filling in a photo, so the sun can be stronger and cast real shadows.
      const copy = new DirectionalLight(sun.color, sun.intensity * SUN_BOOST)
      copy.position.copy(sun.position)
      scene.add(copy)
      return
    }
    const mesh = node as Mesh
    if (!mesh.isMesh || !mesh.geometry) return
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const instanced = mesh as InstancedMesh
    if (instanced.isInstancedMesh) {
      const each = (mesh.geometry.index?.count ?? mesh.geometry.attributes.position!.count) / 3
      const count = Math.min(instanced.count, Math.floor(MAX_EXPANDED / Math.max(1, each)))
      const matrix = new Matrix4()
      const copies: BufferGeometry[] = []
      for (let i = 0; i < count; i++) {
        instanced.getMatrixAt(i, matrix)
        copies.push(mesh.geometry.clone().applyMatrix4(matrix))
      }
      const merged = copies.length ? mergeGeometries(copies) : null
      for (const copy of copies) copy.dispose()
      if (merged) {
        made.push(merged)
        add(merged, materials[0]!, mesh.matrixWorld)
      }
      return
    }
    if (materials.length < 2 || mesh.geometry.groups.length === 0) {
      add(mesh.geometry, materials[0]!, mesh.matrixWorld)
      return
    }
    // One mesh per material: each group of the geometry becomes a geometry of its own.
    const flat = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry
    for (const group of mesh.geometry.groups) {
      const material = materials[group.materialIndex ?? 0]
      if (!material) continue
      const part = new BufferGeometry()
      for (const [name, attribute] of Object.entries(flat.attributes)) {
        const size = attribute.itemSize
        const array = (attribute.array as Float32Array).slice(
          group.start * size,
          (group.start + group.count) * size,
        )
        part.setAttribute(name, new BufferAttribute(array, size))
      }
      made.push(part)
      add(part, material, mesh.matrixWorld)
    }
    if (flat !== mesh.geometry) flat.dispose()
  })
  return { scene, made }
}

export function renderPhoto(
  scene3d: Scene3D,
  options: { passes: number; onProgress?: (done: number, total: number) => void },
): PhotoJob {
  let cancelled = false
  const total = Math.max(
    PHOTO_PASSES.min,
    Math.min(PHOTO_PASSES.max, Math.round(options.passes) || PHOTO_PASSES.min),
  )
  const done = (async (): Promise<Blob | null> => {
    const { WebGLPathTracer, GradientEquirectTexture } = await import('three-gpu-pathtracer')
    if (cancelled) return null
    const shot = scene3d.beginPhoto()
    const { renderer, camera } = shot
    const { scene, made } = plainCopy(shot.scene)
    const sky = new GradientEquirectTexture()
    sky.topColor.set(0x6ea4e0)
    sky.bottomColor.set(0xdfe9f2)
    sky.update()
    scene.background = sky
    scene.environment = sky
    scene.environmentIntensity = SKY_LIGHT
    const tracer = new WebGLPathTracer(renderer)
    try {
      tracer.bounces = 4
      tracer.filterGlossyFactor = 0.5
      tracer.dynamicLowRes = false
      tracer.fadeDuration = 0
      tracer.renderDelay = 0
      tracer.minSamples = 1
      tracer.setScene(scene, camera)
      while (tracer.samples < total) {
        await nextFrame()
        if (cancelled) return null
        tracer.renderSample()
        options.onProgress?.(Math.min(total, Math.floor(tracer.samples)), total)
      }
      // Taken in the same task as the last pass, before the browser clears the canvas.
      return await new Promise<Blob | null>((resolve) =>
        renderer.domElement.toBlob(resolve, 'image/png'),
      )
    } finally {
      tracer.dispose()
      sky.dispose()
      for (const geometry of made) geometry.dispose()
      shot.end()
    }
  })()
  return { cancel: () => void (cancelled = true), done }
}
