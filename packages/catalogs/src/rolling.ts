import type { LocoSpec, PackSpec } from '@railjoiner/engine'

/**
 * Generic power packs and locomotives. Measured figures for real models are scattered across
 * magazine reviews and hobbyist tests, so the app ships with plausible generic prototypes.
 * To add a measured model, add an entry in the same shape: every field is documented on
 * `LocoSpec` and `PackSpec` in the engine. None of these numbers is measured.
 */

export const PACKS: PackSpec[] = [
  { id: 'generic:dc-12v', name: '12 volt DC power pack', maxVolts: 12, breakerAmps: 1 },
]

/** What stands in for a DCC command station and booster: constant track voltage, more current. */
export const DCC_STATION: PackSpec = {
  id: 'generic:dcc-station',
  name: 'DCC command station',
  maxVolts: 14,
  breakerAmps: 3,
}

export const LOCOS: LocoSpec[] = [
  {
    id: 'generic:four-axle-diesel',
    name: 'four-axle diesel',
    length: 105,
    startVolts: 2.2,
    topSpeed: 95,
    idleAmps: 0.08,
    loadAmps: 0.22,
    gradeVolts: 0.55,
    carDrag: 0.12,
    response: 0.7,
    coast: 1.2,
  },
  {
    id: 'generic:six-axle-diesel',
    name: 'six-axle diesel',
    length: 125,
    startVolts: 2.4,
    topSpeed: 85,
    idleAmps: 0.1,
    loadAmps: 0.28,
    gradeVolts: 0.45,
    carDrag: 0.09,
    response: 0.9,
    coast: 1.6,
  },
  {
    id: 'generic:steam',
    name: 'steam locomotive with tender',
    length: 140,
    startVolts: 2.8,
    topSpeed: 70,
    idleAmps: 0.12,
    loadAmps: 0.3,
    gradeVolts: 0.7,
    carDrag: 0.14,
    response: 0.8,
    coast: 0.8,
  },
]

/** A 40 ft car, over couplers, in millimeters. */
export const CAR_LENGTH = 80

export const packSpec = (id: string): PackSpec => PACKS.find((p) => p.id === id) ?? PACKS[0]!
export const locoSpec = (id: string): LocoSpec => LOCOS.find((l) => l.id === id) ?? LOCOS[0]!
