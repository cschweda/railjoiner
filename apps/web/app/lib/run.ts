import { reactive, ref } from 'vue'
import {
  modelToMph,
  pathLength,
  stepTrain,
  trainPositions,
  type LocoSpec,
  type PackSpec,
  type Stop,
  type TrainState,
} from '@railjoiner/engine'
import { CAR_LENGTH } from '@railjoiner/catalogs'
import type { TrackPosition } from '@railjoiner/engine'
import { announce, session } from './session'

/**
 * Runs the train. The simulation steps at a fixed 120 times a second, independent of how
 * often the screen is drawn, and keeps its state outside Vue. The readouts are copied to
 * reactive values a few times a second.
 */

const STEP = 1 / 120
const MAX_STEPS_PER_FRAME = 24

export const controls = {
  /** Throttle knob, 0 to 100. */
  throttle: ref(0),
  direction: ref<'forward' | 'reverse'>('forward'),
  /** True once the pack's breaker has tripped; it stays tripped until reset. */
  tripped: ref(false),
  /** Why the train has stopped for good, until it is put back. */
  stopped: ref<Stop | null>(null),
  readout: reactive({ volts: 0, amps: 0, mph: 0 }),
}

const stopText: Record<Stop, string> = {
  'end-of-track': 'the train ran off the end of the track',
  bumper: 'the train reached the bumper',
  derailed: 'the train derailed at a turnout set against it',
}

/** Anything that can show the train: the 2D plan or the 3D scene. */
export interface TrainView {
  place(positions: readonly TrackPosition[], lengths: readonly number[]): void
}

export class Runner {
  private train: TrainState | null = null
  private frame = 0
  private last = 0
  private carry = 0
  private sinceReadout = 0
  private amps = 0

  constructor(
    private view: TrainView,
    private readonly loco: () => LocoSpec,
    private readonly cars: () => number,
    private readonly pack: () => PackSpec | null,
  ) {}

  /** Shows the train somewhere else: called when the view is switched. */
  setView(view: TrainView): void {
    this.view = view
    this.draw()
  }

  /** Where a train starts: the middle of the first fed piece, or of the first piece. */
  place(): boolean {
    const graph = session.graph.value
    const feeders = Object.values(session.doc.value.wiring?.feeders ?? {})
    const at = feeders.map((f) => f.at).find((id) => graph.items.get(id)?.def?.paths.length)
    const first = [...graph.items.values()].find((i) => i.def?.paths.length)
    const item = (at && graph.items.get(at)) || first
    controls.stopped.value = null
    controls.throttle.value = 0
    if (!item?.def) {
      this.train = null
      this.draw()
      return false
    }
    this.train = {
      head: { item: item.id, path: 0, s: pathLength(item.def, 0) / 2, dir: 1 },
      speed: 0,
      stopped: null,
    }
    this.draw()
    return true
  }

  hasTrain(): boolean {
    return this.train !== null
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
      const output = this.output()
      controls.readout.volts = Math.abs(output)
      controls.readout.amps = this.amps
      controls.readout.mph = this.train ? Math.abs(modelToMph(this.train.speed)) : 0
    }
    this.draw()
  }

  /** The pack's output in volts, signed by the direction switch. Zero when tripped. */
  private output(): number {
    const pack = this.pack()
    if (!pack || controls.tripped.value) return 0
    const volts = (controls.throttle.value / 100) * pack.maxVolts
    return controls.direction.value === 'forward' ? volts : -volts
  }

  private step(): void {
    const pack = this.pack()
    const circuit = session.circuit.value
    if (
      pack &&
      circuit.shorted.size > 0 &&
      controls.throttle.value > 0 &&
      !controls.tripped.value
    ) {
      controls.tripped.value = true
      announce('short circuit. the power pack has tripped. find the short, then reset it.')
    }
    if (!this.train) {
      this.amps = 0
      return
    }
    const output = this.output()
    const result = stepTrain(
      this.train,
      {
        graph: session.graph.value,
        turnouts: session.turnouts.value,
        // Forward on the pack drives a train from a path's start to its end where the
        // feeder is the usual way round.
        volts: (item, path) => {
          const supply = circuit.supply(item, path)
          return supply ? supply.sign * output : 0
        },
      },
      this.loco(),
      this.cars(),
      STEP,
    )
    this.train = result.train
    this.amps = result.amps
    if (pack && result.amps > pack.breakerAmps && !controls.tripped.value) {
      controls.tripped.value = true
      announce('the train drew too much current and the power pack has tripped.')
    }
    if (result.event) {
      controls.stopped.value = result.event
      announce(`${stopText[result.event]}. put the train back to run again.`)
    }
  }

  private draw(): void {
    if (!this.train) {
      this.view.place([], [])
      return
    }
    const lengths = [this.loco().length, ...Array.from({ length: this.cars() }, () => CAR_LENGTH)]
    this.view.place(
      trainPositions(session.graph.value, session.turnouts.value, this.train.head, lengths),
      lengths,
    )
  }

  /** Where the locomotive is, for tests and for the status line. */
  where(): { item: string; s: number; speed: number } | null {
    return this.train
      ? { item: this.train.head.item, s: this.train.head.s, speed: this.train.speed }
      : null
  }
}
