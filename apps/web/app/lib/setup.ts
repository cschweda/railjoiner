import type { Setup } from './about'
import { session } from './session'

/** The setup of this page, read when it is asked for. Counts only: never names or contents. */
export function currentSetup(theme: string): Setup {
  const doc = session.doc.value
  const catalogs = Object.entries(doc.catalogs)
    .map(([id, version]) => `${id} v${version}`)
    .join(', ')
  const count = (group: Record<string, unknown> | undefined) => Object.keys(group ?? {}).length
  return {
    screen: `${window.innerWidth} × ${window.innerHeight}, pixel ratio ${window.devicePixelRatio}`,
    units: session.settings.units === 'in' ? 'inches' : 'millimeters',
    theme,
    layout:
      `${count(doc.track.pieces)} pieces, ${count(doc.track.flex)} flex runs, ` +
      `${count(doc.terrain?.hills)} hills, ${count(doc.roster)} trains` +
      (catalogs ? `; ${catalogs}` : ''),
    storage:
      session.persisted.value === null
        ? 'not asked yet'
        : session.persisted.value
          ? 'persistent'
          : 'may be cleared by the browser',
  }
}
