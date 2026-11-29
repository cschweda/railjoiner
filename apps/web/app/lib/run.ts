import { reactive } from 'vue'
import {
  EMPTY_WIRING,
  modelToMph,
  pathLength,
  stepTrain,
  trainPositions,
  trainsTouch,
  type LocoSpec,
  type PackSpec,
  type Stop,
  type TrackPosition,
  type TrainState,
} from '@railjoiner/engine'
import { CAR_LENGTH, DCC_STATION, LOCOS, locoSpec, packSpec } from '@railjoiner/catalogs'
import { announce, session } from './session'

/**
 * Runs the trains. The simulation steps at a fixed 120 times a second, independent of how
 * often the screen is drawn, and keeps its state outside Vue. The readouts are copied to
 * reactive values a few times a second.
 *
 * In DC each power pack has a throttle and a direction switch, and a train does whatever the
 * track under it says. In DCC the track is always live and each train has its own throttle.
 */

const STEP = 1 / 120
const MAX_STEPS_PER_FRAME = 24
/** The voltage a decoder's full throttle is worth to the motor. */
const DCC_MOTOR_VOLTS = 12

export interface PackControl {
  id: string
  name: string
  /** Throttle knob, 0 to 100. Not used in DCC. */
  throttle: number
  direction: 'forward' | 'reverse'
  /** True once the breaker has tripped; it stays tripped until reset. */
  tripped: boolean
  volts: number
  amps: number
}

export interface TrainControl {
  id: string
  name: string
  /** DCC only: this train's own throttle and direction. */
  throttle: number
  direction: 'forward' | 'reverse'
  /** Why the train has stopped for good, until it is put back. */
  stopped: Stop | null
  /** False when there was nowhere clear to stand it. */
  placed: boolean
  mph: number
}

export const controls = reactive({
  mode: 'dc' as 'dc' | 'dcc',
  packs: [] as PackControl[],
  trains: [] as TrainControl[],
  /** The train the cab view rides in. */
  cab: 0,
})

export const stopText: Record<Stop, string> = {
  'end-of-track': 'ran off the end of the track',
  bumper: 'reached the bumper',
  derailed: 'derailed at a turnout set against it',
  collision: 'ran into another train',
}

const packName = (id: string, n: number): string =>
  `pack ${id.startsWith('pack') && id.length === 5 ? id.slice(4) : String(n + 1)}`

/** Anything that can show the trains: the 2D plan or the 3D scene. */
export interface TrainView {
  /** Every vehicle of every train; `locos` marks the locomotives. The first is the cab's. */
  place(
    positions: readonly TrackPosition[],
    lengths: readonly number[],
    locos: readonly boolean[],
  ): void
}

interface TrainSpec {
  id: string
  loco: LocoSpec
  cars: number
  momentum: { accel: number; decel: number }
}

export class Runner {
  private states = new Map<string, TrainState>()
  private specs: TrainSpec[] = []
  private packs: { id: string; spec: PackSpec }[] = []
  private frame = 0
  private last = 0
  private carry = 0
  private sinceReadout = 0

  constructor(private view: TrainView) {
    this.sync()
  }

  /** Reads the packs and trains from the layout. Called whenever the layout changes. */
  sync(): void {
    const doc = session.doc.value
    const wiring = doc.wiring ?? EMPTY_WIRING
    controls.mode = wiring.mode ?? 'dc'
    // In DCC every pack is a booster for the one command station.
    this.packs = Object.entries(wiring.packs).map(([id, p]) => ({
      id,
      spec: controls.mode === 'dcc' ? DCC_STATION : packSpec(p.part),
    }))
    controls.packs = this.packs.map(({ id }, n) => {
      const old = controls.packs.find((c) => c.id === id)
      return (
        old ?? {
          id,
          name: packName(id, n),
          throttle: 0,
          direction: 'forward',
          tripped: false,
          volts: 0,
          amps: 0,
        }
      )
    })
    // With no pack yet there is still a throttle to show, switched off.
    if (controls.packs.length === 0) {
      controls.packs = [
        {
          id: 'none',
          name: 'pack A',
          throttle: 0,
          direction: 'forward',
          tripped: false,
          volts: 0,
          amps: 0,
        },
      ]
    }
    const roster = Object.entries(doc.roster ?? {})
    const entries = roster.length ? roster : [['r1', { loco: LOCOS[0]!.id, cars: 4 }] as const]
    this.specs = entries.map(([id, t]) => ({
      id,
      loco: locoSpec(t.loco),
      cars: t.cars,
      momentum: { accel: ('accel' in t && t.accel) || 0, decel: ('decel' in t && t.decel) || 0 },
    }))
    controls.trains = this.specs.map((spec, n) => {
      const old = controls.trains.find((c) => c.id === spec.id)
      const address = doc.roster?.[spec.id]?.address
      const name =
        controls.mode === 'dcc' ? `train ${n + 1}, address ${address ?? n + 3}` : `train ${n + 1}`
      return old
        ? { ...old, name }
        : {
            id: spec.id,
            name,
            throttle: 0,
            direction: 'forward',
            stopped: null,
            placed: false,
            mph: 0,
          }
    })
    for (const id of this.states.keys()) {
      if (!this.specs.some((s) => s.id === id)) this.states.delete(id)
    }
    if (controls.cab >= this.specs.length) controls.cab = 0
  }

  /** Shows the trains somewhere else: called when the view is switched. */
  setView(view: TrainView): void {
    this.view = view
    this.draw()
  }

  private lengthsOf(spec: TrainSpec): number[] {
    return [spec.loco.length, ...Array.from({ length: spec.cars }, () => CAR_LENGTH)]
  }

  private vehicles(spec: TrainSpec, state: TrainState) {
    const lengths = this.lengthsOf(spec)
    return {
      lengths,
      positions: trainPositions(session.graph.value, session.turnouts.value, state.head, lengths),
    }
  }

  /**
   * Puts the trains on the track, or one of them. Each stands at a feeder, in the order the
   * feeders were added; the first falls back to the first piece. A train with nowhere clear
   * to stand is left off.
   */
  place(only?: string): boolean {
    const graph = session.graph.value
    const usable = (id: string) => Boolean(graph.items.get(id)?.def?.paths.length)
    const spots: string[] = []
    for (const feeder of Object.values(session.doc.value.wiring?.feeders ?? {})) {
      if (usable(feeder.at) && !spots.includes(feeder.at)) spots.push(feeder.at)
    }
    const first = [...graph.items.values()].find((i) => i.def?.paths.length)
    if (spots.length === 0 && first) spots.push(first.id)
    for (const pack of controls.packs) if (!only) pack.throttle = 0
    this.specs.forEach((spec, n) => {
      const control = controls.trains[n]!
      if (only && spec.id !== only) return
      control.stopped = null
      control.throttle = 0
      this.states.delete(spec.id)
      control.placed = false
      const item = graph.items.get(spots[n] ?? '')
      if (!item?.def) return
      const state: TrainState = {
        head: { item: item.id, path: 0, s: pathLength(item.def, 0) / 2, dir: 1 },
        speed: 0,
        stopped: null,
      }
      const mine = this.vehicles(spec, state)
      const blocked = this.specs.some((other) => {
        const there = this.states.get(other.id)
        return (
          there && other.id !== spec.id && trainsTouch(graph, mine, this.vehicles(other, there))
        )
      })
      if (blocked) return
      this.states.set(spec.id, state)
      control.placed = true
    })
    this.draw()
    return this.states.size > 0
  }

  hasTrain(): boolean {
    return this.states.size > 0
  }

  start(): void {
    this.last = performance.now()
    const tick = (now: number) => {
      this.frame = requestAnimationFrame(tick)
      const elapsed = Math.min(0.25, (now - this.last) / 1000)
      this.last = now
      this.advance(elapsed)
    }
    this.frame = requestAnimationFrame(tick)
  }

  stop(): void {
    cancelAnimationFrame(this.frame)
  }

  /** Steps the simulation by a length of time. Exposed so tests can run it without a clock. */
  advance(seconds: number): void {
    this.carry += seconds
    let steps = 0
    while (this.carry >= STEP && steps < MAX_STEPS_PER_FRAME) {
      this.step()
      this.carry -= STEP
      steps++
    }
    if (steps === MAX_STEPS_PER_FRAME) this.carry = 0
    this.sinceReadout += seconds
    if (this.sinceReadout >= 0.1) {
      this.sinceReadout = 0
      controls.packs.forEach((pack, n) => {
        pack.volts = Math.abs(this.output(n))
        pack.amps = this.amps[n] ?? 0
      })
      this.specs.forEach((spec, n) => {
        const state = this.states.get(spec.id)
        controls.trains[n]!.mph = state ? Math.abs(modelToMph(state.speed)) : 0
      })
    }
    this.draw()
  }

  private amps: number[] = []

  /** A pack's output in volts: signed by its direction switch in DC, constant in DCC. */
  private output(n: number): number {
    const pack = this.packs[n]
    const control = controls.packs[n]
    if (!pack || !control || control.tripped) return 0
    if (controls.mode === 'dcc') return pack.spec.maxVolts
    const volts = (control.throttle / 100) * pack.spec.maxVolts
    return control.direction === 'forward' ? volts : -volts
  }

  private trip(n: number, why: string): void {
    const control = controls.packs[n]
    if (!control || control.tripped) return
    control.tripped = true
    announce(`${why} ${control.name} has tripped.`)
  }

  private step(): void {
    const circuit = session.circuit.value
    const graph = session.graph.value
    const dcc = controls.mode === 'dcc'
    this.packs.forEach((pack, n) => {
      if (circuit.shorted.has(pack.id) && (dcc || controls.packs[n]!.throttle > 0)) {
        this.trip(n, 'short circuit.')
      }
    })
    const packIndex = new Map(this.packs.map((p, n) => [p.id, n]))
    const outputs = this.packs.map((_, n) => this.output(n))
    const amps = this.packs.map(() => 0)

    this.specs.forEach((spec, n) => {
      const state = this.states.get(spec.id)
      const control = controls.trains[n]!
      if (!state) return
      const supplyOf = (item: string, path: number) => {
        const supply = circuit.supply(item, path)
        const index = supply ? packIndex.get(supply.pack) : undefined
        return supply && index !== undefined ? { sign: supply.sign, index } : null
      }
      const here = supplyOf(state.head.item, state.head.path)
      const command =
        ((control.direction === 'forward' ? 1 : -1) * control.throttle * DCC_MOTOR_VOLTS) / 100
      const result = stepTrain(
        state,
        {
          graph,
          turnouts: session.turnouts.value,
          volts: (item, path) => {
            const supply = supplyOf(item, path)
            if (!supply) return 0
            // DC: forward on the pack drives a train from a path's start to its end where
            // the feeder is the usual way round. DCC: the decoder drives the way the
            // locomotive faces, whichever way round the rails are.
            if (!dcc) return supply.sign * outputs[supply.index]!
            return outputs[supply.index] ? command * state.head.dir : 0
          },
        },
        spec.loco,
        spec.cars,
        STEP,
        dcc ? spec.momentum : undefined,
      )
      this.states.set(spec.id, result.train)
      if (here) amps[here.index]! += result.amps
      if (result.event) {
        control.stopped = result.event
        announce(`${control.name} ${stopText[result.event]}. put it back to run again.`)
      }
    })

    // Two trains in the same place have hit each other. Both stop.
    for (let i = 0; i < this.specs.length; i++) {
      for (let j = i + 1; j < this.specs.length; j++) {
        const a = this.states.get(this.specs[i]!.id)
        const b = this.states.get(this.specs[j]!.id)
        if (!a || !b || (a.stopped === 'collision' && b.stopped === 'collision')) continue
        if (a.speed === 0 && b.speed === 0) continue
        if (!trainsTouch(graph, this.vehicles(this.specs[i]!, a), this.vehicles(this.specs[j]!, b)))
          continue
        for (const [k, state] of [
          [i, a],
          [j, b],
        ] as const) {
          this.states.set(this.specs[k]!.id, { ...state, speed: 0, stopped: 'collision' })
          controls.trains[k]!.stopped = 'collision'
        }
        announce(
          `${controls.trains[i]!.name} and ${controls.trains[j]!.name} have collided. put them back to run again.`,
        )
      }
    }

    this.amps = amps
    this.packs.forEach((pack, n) => {
      if (amps[n]! > pack.spec.breakerAmps) this.trip(n, 'too much current was drawn and')
    })
  }

  private draw(): void {
    const positions: TrackPosition[] = []
    const lengths: number[] = []
    const locos: boolean[] = []
    // The cab's train goes first, so the views know which locomotive to ride in.
    const order = [...this.specs.keys()].sort(
      (a, b) => Number(b === controls.cab) - Number(a === controls.cab),
    )
    for (const n of order) {
      const spec = this.specs[n]!
      const state = this.states.get(spec.id)
      if (!state) continue
      const vehicles = this.vehicles(spec, state)
      vehicles.positions.forEach((p, i) => {
        positions.push(p)
        lengths.push(vehicles.lengths[i]!)
        locos.push(i === 0)
      })
    }
    this.view.place(positions, lengths, locos)
  }

  /** Where a locomotive is, for tests and for the status line. */
  where(n = 0): { item: string; s: number; speed: number } | null {
    const state = this.states.get(this.specs[n]?.id ?? '')
    return state ? { item: state.head.item, s: state.head.s, speed: state.speed } : null
  }
}
