import { connectionOf, endpointId, itemIdOf, pathLength, type TrackGraph } from '../graph'
import { routeOf, type TurnoutStates } from './electrical'

/** What a locomotive does with the voltage it is given. Figures are for the model, not the prototype. */
export interface LocoSpec {
  id: string
  name: string
  /** Length over couplers, in millimeters. */
  length: number
  /** The voltage at which it starts to move. */
  startVolts: number
  /** Speed at 12 V on level track with no train, in scale miles per hour. */
  topSpeed: number
  /** Current with the motor turning and no load, and the extra at full load, in amps. */
  idleAmps: number
  loadAmps: number
  /** Volts lost per percent of grade, for the locomotive alone. */
  gradeVolts: number
  /** How much each car adds to that, as a fraction. */
  carDrag: number
  /** Seconds to settle to a new speed under power, and to coast down on dead track. */
  response: number
  coast: number
}

export interface PackSpec {
  id: string
  name: string
  maxVolts: number
  /** The breaker trips above this current, in amps. */
  breakerAmps: number
}

/** N scale. */
export const SCALE = 160
const MM_PER_S_PER_MPH = 447.04

/** Model speed in millimeters per second for a scale speed in miles per hour. */
export const mphToModel = (mph: number): number => (mph * MM_PER_S_PER_MPH) / SCALE
export const modelToMph = (mmPerSecond: number): number => (mmPerSecond * SCALE) / MM_PER_S_PER_MPH

/** A place on the track: a path of a piece, a distance along it, and a direction of travel. */
export interface TrackPosition {
  item: string
  path: number
  /** Distance from the path's start. */
  s: number
  /** +1 travelling from the path's start to its end, -1 the other way. */
  dir: 1 | -1
}

export type Stop = 'end-of-track' | 'bumper' | 'derailed'

/**
 * Moves a position along the track by a distance, through joints and turnouts. Stops at an
 * open end, at a bumper, and at a turnout set against it (a derailment).
 */
export function advance(
  graph: TrackGraph,
  turnouts: TurnoutStates,
  from: TrackPosition,
  distance: number,
  options: { strict?: boolean } = {},
): { position: TrackPosition; stop: Stop | null; moved: number } {
  const strict = options.strict ?? true
  let pos = { ...from }
  let left = Math.max(0, distance)
  // A plan has a few hundred pieces; this bound only guards against a loop of zero length.
  for (let guard = 0; guard < 100_000; guard++) {
    const item = graph.items.get(pos.item)
    const def = item?.def
    const path = def?.paths[pos.path]
    if (!item || !def || !path) return { position: pos, stop: 'derailed', moved: distance - left }
    const length = pathLength(def, pos.path)
    const room = pos.dir > 0 ? length - pos.s : pos.s
    if (left <= room) {
      pos.s += pos.dir * left
      return { position: pos, stop: null, moved: distance }
    }
    left -= room
    pos.s = pos.dir > 0 ? length : 0
    const exit = endpointId(pos.item, pos.dir > 0 ? path.to : path.from)
    const partner = graph.partner.get(exit)
    if (!partner) return { position: pos, stop: 'end-of-track', moved: distance - left }
    const next = graph.items.get(itemIdOf(partner))
    const nextDef = next?.def
    const entered = connectionOf(partner)
    if (!next || !nextDef) return { position: pos, stop: 'end-of-track', moved: distance - left }
    const candidates = nextDef.paths
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => p.from === entered || p.to === entered)
    if (candidates.length === 0) return { position: pos, stop: 'bumper', moved: distance - left }
    const route = routeOf(next, turnouts)
    const selected = new Set(route ? nextDef.routes?.[route] : [])
    let chosen = candidates[0]!
    if (candidates.length > 1) {
      // Entering by the points: take the route the turnout is set to.
      chosen = candidates.find(({ i }) => selected.has(i)) ?? chosen
    } else if (strict && nextDef.routes && !selected.has(chosen.i)) {
      // Entering by a leg the turnout is not set for.
      return { position: pos, stop: 'derailed', moved: distance - left }
    }
    const dir: 1 | -1 = chosen.p.from === entered ? 1 : -1
    pos = {
      item: next.id,
      path: chosen.i,
      s: dir > 0 ? 0 : pathLength(nextDef, chosen.i),
      dir,
    }
  }
  return { position: pos, stop: 'derailed', moved: distance - left }
}

/** The same place, facing the other way. */
export const reversed = (p: TrackPosition): TrackPosition => ({ ...p, dir: p.dir > 0 ? -1 : 1 })

export interface TrainState {
  /** The front of the locomotive, facing the way the locomotive faces. */
  head: TrackPosition
  /** Speed along the way the locomotive faces, in millimeters per second. Negative is backing up. */
  speed: number
  /** Null while running; otherwise why it has stopped for good until it is put back. */
  stopped: Stop | null
}

export interface TrainEnvironment {
  graph: TrackGraph
  turnouts: TurnoutStates
  /**
   * The voltage across the rails of a path, rail `b` minus rail `a`: positive drives a train
   * from the path's start toward its end. Zero on dead track.
   */
  volts(item: string, path: number): number
}

export interface TrainStep {
  train: TrainState
  /** Current drawn, in amps. */
  amps: number
  /** The voltage the locomotive sees, signed along the way it faces. */
  volts: number
  /** Set on the tick the train stops for good. */
  event: Stop | null
}

/**
 * One fixed step of the train. Speed follows the voltage at the wheels, less the load from
 * the grade and the cars; it changes with the motor's response, and coasts on dead track.
 */
export function stepTrain(
  train: TrainState,
  env: TrainEnvironment,
  loco: LocoSpec,
  cars: number,
  dt: number,
): TrainStep {
  if (train.stopped) return { train, amps: 0, volts: 0, event: null }
  const { head } = train
  const item = env.graph.items.get(head.item)
  const path = item?.def?.paths[head.path]
  if (!item?.def || !path) {
    return {
      train: { ...train, speed: 0, stopped: 'derailed' },
      amps: 0,
      volts: 0,
      event: 'derailed',
    }
  }
  // Along the way the locomotive faces: positive volts drive it forward.
  const volts = env.volts(head.item, head.path) * head.dir

  // The grade, positive when the way the locomotive faces is uphill.
  const length = pathLength(item.def, head.path)
  const rise = (item.placement.z[path.to] ?? 0) - (item.placement.z[path.from] ?? 0)
  const grade = length > 0 ? (rise / length) * 100 * head.dir : 0
  const load = loco.gradeVolts * (1 + cars * loco.carDrag)
  const direction = Math.sign(volts)
  // Climbing costs volts; rolling downhill gives a little back.
  const climbing = grade * direction
  const effective = Math.abs(volts) - (climbing > 0 ? climbing * load : climbing * load * 0.4)
  const top = mphToModel(loco.topSpeed)
  const target =
    effective > loco.startVolts
      ? direction * top * Math.min(1, (effective - loco.startVolts) / (12 - loco.startVolts))
      : 0

  const powered = volts !== 0
  const tau = powered ? loco.response : loco.coast
  let speed = train.speed + (target - train.speed) * (1 - Math.exp(-dt / tau))
  if (target === 0 && Math.abs(speed) < 0.5) speed = 0

  const amps = powered
    ? loco.idleAmps +
      loco.loadAmps *
        Math.min(1, (Math.abs(volts) / 12) * (1 + Math.max(0, climbing) * 0.15 + cars * 0.03))
    : 0

  if (speed === 0) return { train: { ...train, speed }, amps, volts, event: null }
  const forward = speed > 0
  const moved = advance(
    env.graph,
    env.turnouts,
    forward ? head : reversed(head),
    Math.abs(speed) * dt,
  )
  const next = forward ? moved.position : reversed(moved.position)
  if (moved.stop) {
    return { train: { head: next, speed: 0, stopped: moved.stop }, amps, volts, event: moved.stop }
  }
  return { train: { ...train, head: next, speed }, amps, volts, event: null }
}

/**
 * Where the middle of each vehicle is, given the front of the locomotive: found by walking
 * back along the track. Vehicles past the end of the track are left out.
 */
export function trainPositions(
  graph: TrackGraph,
  turnouts: TurnoutStates,
  head: TrackPosition,
  lengths: readonly number[],
  gap = 4,
): TrackPosition[] {
  const out: TrackPosition[] = []
  let back = reversed(head)
  let offset = 0
  for (const length of lengths) {
    const step = advance(graph, turnouts, back, offset + length / 2, { strict: false })
    if (step.stop) break
    out.push(reversed(step.position))
    back = step.position
    offset = length / 2 + gap
  }
  return out
}
