import type { Footprint } from '@railjoiner/engine'

/**
 * Generic structures: plain shapes with a footprint and a height, in millimeters at N scale.
 * They stand in until real models are added. No maker's kit is copied.
 */
export interface StructureSpec extends Footprint {
  id: string
  name: string
  roof: 'gable' | 'flat'
  /** Wall and roof colors, as 0xRRGGBB. */
  walls: number
  top: number
}

export const STRUCTURES: StructureSpec[] = [
  {
    id: 'generic:depot',
    name: 'depot',
    width: 90,
    depth: 26,
    height: 20,
    roof: 'gable',
    walls: 0xd8c7a3,
    top: 0xb5533c,
  },
  {
    id: 'generic:freight-house',
    name: 'freight house',
    width: 70,
    depth: 30,
    height: 22,
    roof: 'gable',
    walls: 0x8c6a4a,
    top: 0x5b4a3a,
  },
  {
    id: 'generic:house',
    name: 'house',
    width: 30,
    depth: 24,
    height: 18,
    roof: 'gable',
    walls: 0xe4dfd2,
    top: 0x6b6f76,
  },
  {
    id: 'generic:store',
    name: 'store',
    width: 36,
    depth: 28,
    height: 26,
    roof: 'flat',
    walls: 0x9fa9b5,
    top: 0x4e4840,
  },
  {
    id: 'generic:shed',
    name: 'shed',
    width: 20,
    depth: 14,
    height: 12,
    roof: 'gable',
    walls: 0xd9c9a8,
    top: 0x7a4a33,
  },
  {
    id: 'generic:water-tower',
    name: 'water tower',
    width: 18,
    depth: 18,
    height: 44,
    roof: 'flat',
    walls: 0x6b6f76,
    top: 0x4e4840,
  },
]

export const structureSpec = (id: string): StructureSpec | undefined =>
  STRUCTURES.find((s) => s.id === id)
