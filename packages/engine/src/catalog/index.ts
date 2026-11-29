import { z } from 'zod'
import { buildPiece, geometrySpecSchema, type PieceDef } from '../pieces'

/** How a part is sold: on its own in packs, or only inside an assortment pack. */
const soldAsSchema = z.union([
  z.strictObject({ packOf: z.number().int().positive() }),
  z.strictObject({ assortment: z.string(), perPack: z.number().int().positive() }),
])

export const catalogPartSchema = z.strictObject({
  /** `maker-line:partNumber`, with a suffix for a piece that only comes in an assortment. */
  id: z.string().regex(/^[a-z0-9-]+:[A-Za-z0-9./-]+$/),
  maker: z.string().min(1),
  line: z.string().min(1),
  partNumber: z.string().min(1),
  name: z.string().min(1),
  /** The maker's own name for the size, shown as written ("11 in radius", "R282-45"). */
  nominal: z.string().min(1),
  kind: z.enum(['track', 'flex', 'accessory', 'assortment']),
  geometry: geometrySpecSchema.optional(),
  soldAs: soldAsSchema,
  upc: z.string().nullable(),
  /**
   * For a piece with routes: `routing` feeds only the frog rail of the route it is set to;
   * `isolating` connects nothing along a path that is not part of the route it is set to, as
   * in a double crossover whose two tracks stay separate. Absent means every path is live.
   */
  powerRouting: z.enum(['none', 'routing', 'isolating']).optional(),
  /** False until the part number, pack size and every dimension are checked against the maker. */
  verified: z.boolean(),
  notes: z.string().optional(),
})

export const catalogSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  maker: z.string().min(1),
  line: z.string().min(1),
  /** Raised whenever a dimension changes. Layouts record the version they were built with. */
  catalogVersion: z.number().int().positive(),
  /** Set when sections need separate rail joiners. Unitrack does not. */
  joiner: z.strictObject({ part: z.string(), perJoint: z.number().int().positive() }).optional(),
  /**
   * The maker's piers for raised track: a set of graded piers for the ramps, and full-height
   * piers of `height` millimeters for track that has finished climbing.
   */
  piers: z
    .strictObject({
      set: z.string(),
      perSet: z.number().int().positive(),
      top: z.string(),
      height: z.number().positive().max(500),
    })
    .optional(),
  parts: z.array(catalogPartSchema).min(1),
})

export type CatalogPart = z.infer<typeof catalogPartSchema>
export type Catalog = z.infer<typeof catalogSchema>

/** The catalog a part id belongs to: the text before the colon. */
export const catalogIdOf = (partId: string): string => partId.slice(0, partId.indexOf(':'))

/** Looks parts up by id across the loaded catalogs and builds their geometry once. */
export class PartIndex {
  private readonly parts = new Map<string, CatalogPart>()
  private readonly defs = new Map<string, PieceDef>()
  readonly catalogs: ReadonlyMap<string, Catalog>

  constructor(catalogs: readonly Catalog[]) {
    this.catalogs = new Map(catalogs.map((c) => [c.id, c]))
    for (const catalog of catalogs) for (const part of catalog.parts) this.parts.set(part.id, part)
  }

  part(id: string): CatalogPart | undefined {
    return this.parts.get(id)
  }

  /** The length of one section of a flex part, or undefined if the part is not flex. */
  flexLength(id: string): number | undefined {
    const geometry = this.parts.get(id)?.geometry
    return geometry?.type === 'flex' ? geometry.length : undefined
  }

  /** The fixed geometry of a sectional part. Undefined for flex and for unknown parts. */
  def(id: string): PieceDef | undefined {
    const cached = this.defs.get(id)
    if (cached) return cached
    const geometry = this.parts.get(id)?.geometry
    // Flex has no fixed shape: each laid run carries its own segments.
    if (!geometry || geometry.type === 'flex') return undefined
    const def = buildPiece(geometry)
    this.defs.set(id, def)
    return def
  }
}
