import { z } from 'zod'
import { DEFAULT_RULES, type Rules } from '../graph/checks'
import { STYLE_IDS } from '../benchwork/styles'
import { MAX_LENGTH, primitiveSchema } from '../pieces'

/** The layout document version this build reads and writes. */
export const CURRENT_VERSION = 1

/** Positions and heights are bounded for the same reason piece dimensions are. */
const finite = z.number().min(-MAX_LENGTH).max(MAX_LENGTH)
/** The most pieces, flex runs or segments a layout file may hold. */
const MAX_ITEMS = 5_000
const MAX_SEGMENTS = 16
const idKey = z.string().regex(/^[A-Za-z0-9_-]+$/)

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
  gaps: z.record(z.string().regex(/^[A-Za-z0-9_-]+\.\d+$/), gapSchema),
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
  space: z
    .strictObject({
      width: z.number().positive().max(MAX_LENGTH),
      depth: z.number().positive().max(MAX_LENGTH),
    })
    .optional(),
})

const wiringSchema = z.strictObject({
  packs: z.record(idKey, z.strictObject({ part: z.string().min(1).max(80) })),
  feeders: z.record(
    idKey,
    z.strictObject({
      at: idKey,
      source: idKey,
      via: idKey.nullable(),
      flip: z.boolean(),
    }),
  ),
  blocks: z.record(
    idKey,
    z.strictObject({
      name: z.string().min(1).max(60),
      anchor: idKey,
      style: z.enum(['heavy', 'thin', 'dashed']),
    }),
  ),
  switches: z.record(idKey, z.strictObject({ name: z.string().min(1).max(60) })),
})

/** The trains that run on the layout: a locomotive and a number of cars each. */
const rosterSchema = z.record(
  idKey,
  z.strictObject({ loco: z.string().min(1).max(80), cars: z.number().int().min(0).max(40) }),
)

/**
 * Version 1 of the layout document. `track`, `benchwork`, `rules`, `wiring`, `roster` and the
 * top-level fields are strict. `terrain` and `scenery` are provisional: carried through untouched
 * until the phase that implements them gives each a strict schema.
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
  terrain: z.unknown().optional(),
  scenery: z.unknown().optional(),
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
