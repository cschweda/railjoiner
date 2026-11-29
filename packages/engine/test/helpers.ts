import { PartIndex, type Catalog } from '../src'

const part = (
  num: string,
  name: string,
  geometry: Catalog['parts'][number]['geometry'],
  packOf = 6,
) => ({
  id: `test:${num}`,
  maker: 'Test & Co',
  line: 'Code 80',
  partNumber: num,
  name,
  nominal: name,
  kind: 'track' as const,
  geometry,
  soldAs: { packOf },
  upc: null,
  verified: true,
})

export const testCatalog: Catalog = {
  id: 'test',
  name: 'Test track',
  maker: 'Test & Co',
  line: 'Code 80',
  catalogVersion: 3,
  joiner: { part: 'test:J', perJoint: 2 },
  parts: [
    part('S', '5 in straight', { type: 'straight', length: 127 }),
    part('C', '11 in radius curve', { type: 'curve', radius: 279.4, angle: 30 }),
    part(
      'TR',
      'turnout, right',
      { type: 'turnout', hand: 'right', length: 127, divergeRadius: 482.6, divergeAngle: 15 },
      1,
    ),
    {
      ...part('F', 'fitter', { type: 'straight', length: 31.75 }),
      soldAs: { assortment: 'test:A', perPack: 4 },
    },
    { ...part('FX', 'flex track', { type: 'flex', length: 762 }, 1), kind: 'flex' as const },
    { ...part('A', 'assortment', undefined, 1), kind: 'assortment' as const, geometry: undefined },
    {
      ...part('J', 'rail joiners', undefined, 48),
      kind: 'accessory' as const,
      geometry: undefined,
    },
  ],
}

export const testIndex = new PartIndex([testCatalog])
