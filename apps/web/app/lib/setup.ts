import type { Setup } from './about'
import { catalogChoices, session } from './session'

/** The setup of this page, read when it is asked for. Counts only: never names or contents. */
export function currentSetup(theme: string): Setup {
  const doc = session.doc.value
  // Only the catalogs that ship with the app are named. A layout file can carry any text as a
  // catalog id, and a report must not repeat text that came from a file.
  const entries = Object.entries(doc.catalogs)
  const known = entries.filter(([id]) => catalogChoices.some((c) => c.id === id))
  const others = entries.length - known.length
  const catalogs = [
    ...known.map(([id, version]) => `${id} v${Number(version) || 0}`),
    ...(others ? [`${others} other ${others === 1 ? 'catalog' : 'catalogs'}`] : []),
  ].join(', ')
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
