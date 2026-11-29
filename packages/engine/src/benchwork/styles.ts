/**
 * Benchwork styles and their defaults. The numbers and the tips are taken from
 * docs/BENCHWORK.md, which is the source text. Lengths are millimeters.
 */

const IN = 25.4

export type Lumber = '1x2' | '1x3' | '1x4' | '2x2'

/** Actual, not nominal, sizes: a 1 x 4 is 3/4 by 3 1/2 in. */
export const LUMBER: Record<Lumber, { thickness: number; depth: number; name: string }> = {
  '1x2': { thickness: 0.75 * IN, depth: 1.5 * IN, name: '1 × 2' },
  '1x3': { thickness: 0.75 * IN, depth: 2.5 * IN, name: '1 × 3' },
  '1x4': { thickness: 0.75 * IN, depth: 3.5 * IN, name: '1 × 4' },
  '2x2': { thickness: 1.5 * IN, depth: 1.5 * IN, name: '2 × 2' },
}

/** Boards are bought in 8 ft lengths; plywood and foam in 4 x 8 ft sheets. */
export const STOCK_LENGTH = 96 * IN
export const SHEET = { width: 48 * IN, length: 96 * IN }

export type Support = 'legs' | 'casters' | 'folding-legs' | 'brackets' | 'none'

export const STYLE_IDS = [
  'slab',
  'door',
  'open-grid',
  'coffee-table',
  'shelf',
  'around-walls',
  'rolling',
] as const
export type StyleId = (typeof STYLE_IDS)[number]

export interface BenchworkStyle {
  id: StyleId
  name: string
  summary: string
  /** Whether the app draws a built frame for this style. A door or a bare slab has none. */
  frame: boolean
  lumber: Lumber
  crossMemberSpacing: number
  support: Support
  /** Height from the floor to the top of the rail. */
  railHeight: number
  /** Thickness of the plywood top, or 0 for none. */
  plywood: number
  /** Thickness of the foam on top. */
  foam: number
  /** The deepest the layout should be for this style, or null when depth is not the limit. */
  depthLimit: number | null
  tips: string[]
}

export const STYLES: Record<StyleId, BenchworkStyle> = {
  slab: {
    id: 'slab',
    name: 'plywood slab on the floor',
    summary: 'The simplest start, and the one most people begin with.',
    frame: true,
    lumber: '1x3',
    crossMemberSpacing: 16 * IN,
    support: 'none',
    railHeight: 4.5 * IN,
    plywood: 0.5 * IN,
    foam: 1 * IN,
    depthLimit: 30 * IN,
    tips: [
      'Use 1/2 in plywood. Thinner sheets warp.',
      'Glue and screw a 1 × 3 frame under the edges with a cross piece every 16 to 24 in. It also lifts the slab so wires can run underneath.',
      'Glue 1 in foam board on top to deaden noise and to let you add a hill later.',
      'Put felt pads or carpet sliders under the frame. Never run track directly on carpet: fibers get into locomotive gears.',
      'You operate kneeling, so keep the depth to 30 in or less.',
      'The same slab drops onto sawhorses or folding legs later without rebuilding.',
    ],
  },
  door: {
    id: 'door',
    name: 'hollow-core door',
    summary: 'A light, flat, cheap tabletop that is already the right shape.',
    frame: false,
    lumber: '1x4',
    crossMemberSpacing: 16 * IN,
    support: 'folding-legs',
    railHeight: 32 * IN,
    plywood: 0,
    foam: 2 * IN,
    depthLimit: 36 * IN,
    tips: [
      'Interior doors are 80 in long and 1 3/8 in thick, in widths of 28, 30, 32 and 36 in. A 36 × 80 in door is the classic N scale layout.',
      'Screw folding banquet-table legs into a 1 × 4 glued across the underside. The door skin alone will not hold screws. Two sawhorses also work.',
      'Glue 2 in foam board on top. Do not cut into the door skin.',
      'A 36 in door is reachable from both long sides. Against a wall, use 30 in or put it on casters.',
    ],
  },
  'open-grid': {
    id: 'open-grid',
    name: 'freestanding table, open grid',
    summary: 'The standard built frame.',
    frame: true,
    lumber: '1x4',
    crossMemberSpacing: 16 * IN,
    support: 'legs',
    railHeight: 40 * IN,
    plywood: 0,
    foam: 2 * IN,
    depthLimit: 48 * IN,
    tips: [
      '1 × 4 side rails and ends, 1 × 4 cross members every 16 in, glued and screwed.',
      '2 × 2 legs, one at each corner, each with a diagonal 1 × 2 brace. Add a middle pair when the table is longer than 6 ft.',
      '40 in to the rail suits standing operation with a good overall view. 48 to 52 in gives a closer, eye-level view. 30 in suits seated operation or children.',
      'Up to 30 in deep against a wall, up to 48 in if you can walk around it. Add an access hatch beyond that.',
      'Level it with a T-nut and bolt in the foot of each leg.',
    ],
  },
  'coffee-table': {
    id: 'coffee-table',
    name: 'coffee table',
    summary: 'A shadow-box table: a small layout in a case under a glass top.',
    frame: true,
    lumber: '1x4',
    crossMemberSpacing: 16 * IN,
    support: 'legs',
    // The layout sits low so that the glass, 6 in above it, is at 18 in.
    railHeight: 11.75 * IN,
    plywood: 0,
    foam: 2 * IN,
    depthLimit: null,
    tips: [
      '24 × 48 in is a typical top, and the baseline here. Check the minimum radius the footprint allows before choosing a size.',
      'It is a shadow box: the sides rise past the layout and the glass rests on a ledge inside them. Allow 5 to 8 in from the ground of the layout to the underside of the glass. 5 in clears N scale buildings and trees; a three-layer hill needs 6.',
      'Order tempered glass, 1/4 in thick, with polished edges, cut to the size in the list. It lifts out for access: never fix it down. Acrylic is lighter and scratches.',
      'Leave a slot for the power pack lead, and a gap or grille low in one side so heat and humidity do not build up.',
      'Put the top of the glass 16 to 18 in from the floor. This is a display table, not a puzzle table: nothing slides or folds.',
    ],
  },
  shelf: {
    id: 'shelf',
    name: 'wall shelf',
    summary: 'For switching layouts and for a layout that runs along a wall.',
    frame: true,
    lumber: '1x3',
    crossMemberSpacing: 16 * IN,
    support: 'brackets',
    railHeight: 50 * IN,
    plywood: 0,
    foam: 2 * IN,
    depthLimit: 24 * IN,
    tips: [
      '12 in deep suits a switching shelf. 18 in allows a turnback curve of about 8 in radius only, so a continuous loop needs 24 in at the ends.',
      'Screw heavy shelf brackets into wall studs, every 16 or 32 in. The spacing is about stiffness, not strength.',
      '48 to 54 in to the rail for standing. A shelf this high leaves room for a desk underneath.',
      'Keep it to 24 in deep. You can only reach from the front.',
      'Leave 1/8 in behind the shelf for a hardboard backdrop.',
    ],
  },
  'around-walls': {
    id: 'around-walls',
    name: 'around the walls',
    summary: 'A shelf that turns corners, with wider ends for loops.',
    frame: true,
    lumber: '1x4',
    crossMemberSpacing: 16 * IN,
    support: 'legs',
    railHeight: 48 * IN,
    plywood: 0,
    foam: 2 * IN,
    depthLimit: 24 * IN,
    tips: [
      'Make the sections along the walls 18 to 24 in deep.',
      'A loop of 11 in radius needs a turnback end about 26 in across; 15 in radius needs about 34 in.',
      'Leave a 30 in aisle between facing sections of a U.',
      'At a doorway, use a lift-out or swing gate section, or stop the layout short of the door.',
      'Build it as open grid sections bolted together, on brackets or on legs along the front edge.',
    ],
  },
  rolling: {
    id: 'rolling',
    name: 'rolling table',
    summary: 'For a room that has other jobs.',
    frame: true,
    lumber: '1x4',
    crossMemberSpacing: 16 * IN,
    support: 'casters',
    railHeight: 40 * IN,
    plywood: 0,
    foam: 2 * IN,
    depthLimit: 36 * IN,
    tips: [
      'Fit locking 2 or 3 in casters. They let a 36 in deep table sit against the wall and roll out for access.',
      'Lock the casters before running trains.',
      'Build the frame as for the freestanding open grid table.',
    ],
  },
}

/** Comfortable and maximum reach from an edge you can stand at. */
export const REACH = { comfortable: 24 * IN, maximum: 30 * IN }
/** A table longer than this gets a middle pair of legs. */
export const LEG_SPAN = 72 * IN
/** Shelf brackets go on every other stud. */
export const BRACKET_SPACING = 32 * IN
export const BRACE_LENGTH = 24 * IN
export const CASTER_HEIGHT = 3 * IN
