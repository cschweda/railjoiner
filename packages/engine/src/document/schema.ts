import { z } from 'zod'
import { DEFAULT_RULES, type Rules } from '../graph/checks'
import { STYLE_IDS } from '../benchwork/styles'
import { MAX_LENGTH, primitiveSchema } from '../pieces'
import { SCENERY_LIMITS } from '../scenery'

/** The layout document version this build reads and writes. */
export const CURRENT_VERSION = 1

/** Positions and heights are bounded for the same reason piece dimensions are. */
const finite = z.number().min(-MAX_LENGTH).max(MAX_LENGTH)
/** The most pieces, flex runs or segments a layout file may hold. */
const MAX_ITEMS = 5_000
const MAX_SEGMENTS = 16
/** Ids are short: the app makes ones like `p12`. A file with enormous ids is refused. */
const idKey = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)

export const placementSchema = z.strictObject({
  part: z.string().min(1),
  x: finite,
  y: finite,
  rot: finite,
  /** One height per connection point, in millimeters above the foam base. */
  z: z.array(finite).min(1).max(8),
})

const flexSchema = z.strictObject({
  part: z.string().min(1),
  x: finite,
  y: finite,
  rot: finite,
  segments: z.array(primitiveSchema).min(1).max(MAX_SEGMENTS),
  z: z.tuple([finite, finite]),
})

const gapSchema = z.strictObject({ rails: z.enum(['both', 'a', 'b']) })

export const trackSchema = z.strictObject({
  pieces: z.record(idKey, placementSchema).refine((r) => Object.keys(r).length <= MAX_ITEMS, {
    message: 'too many pieces',
  }),
  flex: z.record(idKey, flexSchema).refine((r) => Object.keys(r).length <= MAX_ITEMS, {
    message: 'too many flex runs',
  }),
  /** Insulated joints, keyed by endpoint (`piece.index`). */
  gaps: z.record(z.string().regex(/^[A-Za-z0-9_-]{1,64}\.\d{1,2}$/), gapSchema),
  /** What holds raised track up: a foam incline (the default) or the maker's piers. */
  support: z.enum(['foam', 'piers']).optional(),
})

/** The limits the plan is checked against. See DEFAULT_RULES for the defaults. */
const rulesSchema = z.strictObject({
  minRadius: z.number().positive().max(MAX_LENGTH),
  maxGrade: z.number().positive().max(100),
  clearance: z.number().positive().max(MAX_LENGTH),
})

const lumberSchema = z.enum(['1x2', '1x3', '1x4', '2x2'])

/** The tabletop and the frame under it. See packages/engine/src/benchwork. */
const benchworkSchema = z.strictObject({
  type: z.enum(STYLE_IDS),
  outline: z
    .array(z.tuple([finite, finite]))
    .min(3)
    .max(256),
  railHeight: z.number().positive().max(MAX_LENGTH),
  crossMemberSpacing: z.number().min(50).max(MAX_LENGTH),
  lumber: lumberSchema,
  legs: lumberSchema,
  /** Indices of outline edges you can stand at. Absent means every edge. */
  reachable: z.array(z.number().int().min(0).max(255)).max(256).optional(),
  /** The room or furniture the layout has to fit in. */
  /** Coffee table only: clear height under the glass. */
  clearHeight: z.number().min(25).max(600).optional(),
  space: z
    .strictObject({
      width: z.number().positive().max(MAX_LENGTH),
      depth: z.number().positive().max(MAX_LENGTH),
    })
    .optional(),
})

/** The most packs, block switches, feeders and trains a layout may hold. */
export const WIRING_LIMITS = { packs: 4, switches: 60, feeders: 400, trains: 4 } as const
const atMost = (n: number, what: string) =>
  [
    (r: Record<string, unknown>) => Object.keys(r).length <= n,
    { message: `too many ${what}` },
  ] as const

const wiringSchema = z.strictObject({
  /** DC, where a pack's voltage drives whatever is on its track, or DCC. Absent means DC. */
  mode: z.enum(['dc', 'dcc']).optional(),
  packs: z
    .record(idKey, z.strictObject({ part: z.string().min(1).max(80) }))
    .refine(...atMost(WIRING_LIMITS.packs, 'power packs')),
  feeders: z
    .record(
      idKey,
      z.strictObject({
        at: idKey,
        source: idKey,
        via: idKey.nullable(),
        flip: z.boolean(),
      }),
    )
    .refine(...atMost(WIRING_LIMITS.feeders, 'feeders')),
  blocks: z.record(
    idKey,
    z.strictObject({
      name: z.string().min(1).max(60),
      anchor: idKey,
      style: z.enum(['heavy', 'thin', 'dashed']),
    }),
  ),
  /**
   * Switches between a pack and its feeders. A block switch chooses which pack feeds the
   * track, or none; a reversing switch swaps the two wires.
   */
  switches: z
    .record(
      idKey,
      z.strictObject({ name: z.string().min(1).max(60), kind: z.enum(['block', 'reverse']) }),
    )
    .refine(...atMost(WIRING_LIMITS.switches, 'switches')),
})

/** The trains that run on the layout: a locomotive and a number of cars each. */
const rosterSchema = z
  .record(
    idKey,
    z.strictObject({
      loco: z.string().min(1).max(80),
      cars: z.number().int().min(0).max(40),
      /** DCC: the decoder's address, and how many seconds it takes to speed up and slow down. */
      address: z.number().int().min(1).max(9999).optional(),
      accel: z.number().min(0).max(30).optional(),
      decel: z.number().min(0).max(30).optional(),
    }),
  )
  .refine(...atMost(WIRING_LIMITS.trains, 'trains'))

/**
 * Terrain outlines are tested against every sample of track, so their size and number are
 * kept small: a generated outline has 40 points.
 */
const polygon = z
  .array(z.tuple([finite, finite]))
  .min(3)
  .max(SCENERY_LIMITS.outlinePoints)

const terrainSchema = z.strictObject({
  method: z.literal('foam'),
  sheet: z.number().min(5).max(200),
  base: z.number().min(0).max(500),
  hills: z
    .record(
      idKey,
      z.strictObject({
        // Every layer has the same number of points, so layers can be joined into a surface.
        layers: z
          .array(polygon)
          .min(1)
          .max(16)
          .refine((layers) => layers.every((l) => l.length === layers[0]!.length), {
            message: 'every layer of a hill must have the same number of points',
          }),
        made: z
          .strictObject({
            x: finite,
            y: finite,
            width: z.number().positive().max(MAX_LENGTH),
            depth: z.number().positive().max(MAX_LENGTH),
            rot: finite,
            layers: z.number().int().min(1).max(16),
            taper: z.number().min(0).max(1),
            seed: z.number().int().min(0).max(4294967295),
          })
          .optional(),
      }),
    )
    .refine((r) => Object.keys(r).length <= SCENERY_LIMITS.hills, { message: 'too many hills' }),
  water: z
    .record(idKey, z.strictObject({ outline: polygon }))
    .refine((r) => Object.keys(r).length <= SCENERY_LIMITS.lakes, { message: 'too many lakes' }),
})

const scenerySchema = z.strictObject({
  structures: z
    .record(
      idKey,
      z.strictObject({ part: z.string().min(1).max(80), x: finite, y: finite, rot: finite }),
    )
    .refine((r) => Object.keys(r).length <= SCENERY_LIMITS.structures, {
      message: 'too many structures',
    }),
  trees: z
    .record(idKey, z.strictObject({ x: finite, y: finite, size: z.number().min(0.2).max(4) }))
    .refine((r) => Object.keys(r).length <= SCENERY_LIMITS.trees, { message: 'too many trees' }),
  /** Roads: a line of points down the middle and a width. Optional, so older layouts open. */
  roads: z
    .record(
      idKey,
      z.strictObject({
        points: z
          .array(z.tuple([finite, finite]))
          .min(2)
          .max(SCENERY_LIMITS.roadPoints),
        width: z.number().min(5).max(500),
      }),
    )
    .refine((r) => Object.keys(r).length <= SCENERY_LIMITS.roads, { message: 'too many roads' })
    .optional(),
})

/**
 * Version 1 of the layout document. Every section is strict:
 * nothing is carried through unvalidated.
 */
export const layoutSchema = z.strictObject({
  version: z.literal(CURRENT_VERSION),
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  scale: z.literal('N'),
  /** Catalog id to the catalog version this layout was built against. */
  catalogs: z.record(z.string(), z.number().int().positive()),
  benchwork: benchworkSchema,
  track: trackSchema,
  /** Optional; a layout without it is checked against the defaults. */
  rules: rulesSchema.optional(),
  wiring: wiringSchema.optional(),
  terrain: terrainSchema.optional(),
  scenery: scenerySchema.optional(),
  roster: rosterSchema.optional(),
})

export type LayoutDocument = z.infer<typeof layoutSchema>
export type Track = LayoutDocument['track']

const IN = 25.4

/** A blank layout on the default 36 x 80 in table. */
export function newLayout(id: string, name: string): LayoutDocument {
  return {
    version: CURRENT_VERSION,
    id,
    name,
    scale: 'N',
    catalogs: {},
    benchwork: {
      type: 'open-grid',
      outline: [
        [0, 0],
        [80 * IN, 0],
        [80 * IN, 36 * IN],
        [0, 36 * IN],
      ],
      railHeight: 40 * IN,
      crossMemberSpacing: 16 * IN,
      lumber: '1x4',
      legs: '2x2',
    },
    track: { pieces: {}, flex: {}, gaps: {} },
    rules: { ...DEFAULT_RULES },
  }
}

/** The limits this layout is checked against, with defaults filled in. */
export const rulesOf = (doc: LayoutDocument): Rules => ({ ...DEFAULT_RULES, ...doc.rules })

/**
 * Whether a document is one this build would open again. The app checks every change against
 * this before it is kept, so nothing can be saved that could not be read back.
 */
export function validateLayout(doc: unknown): { ok: true } | { ok: false; message: string } {
  const parsed = layoutSchema.safeParse(doc)
  return parsed.success ? { ok: true } : { ok: false, message: z.prettifyError(parsed.error) }
}
