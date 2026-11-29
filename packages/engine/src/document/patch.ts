/**
 * A patch sets or removes one value at a path of keys. Collections in the document are maps
 * keyed by id, so a path names the thing it changes and never depends on order.
 */
export interface Patch {
  path: readonly string[]
  /** The new value. `undefined` removes the key. */
  value: unknown
}

type Dict = Record<string, unknown>

function setIn(node: unknown, path: readonly string[], value: unknown): unknown {
  if (path.length === 0) return value
  const [head, ...rest] = path as [string, ...string[]]
  const obj: Dict = node && typeof node === 'object' ? (node as Dict) : {}
  const copy: Dict = { ...obj }
  if (rest.length === 0 && value === undefined) delete copy[head]
  else copy[head] = setIn(obj[head], rest, value)
  return copy
}

function getIn(node: unknown, path: readonly string[]): unknown {
  let cur = node
  for (const key of path) {
    if (!cur || typeof cur !== 'object') return undefined
    cur = (cur as Dict)[key]
  }
  return cur
}

/**
 * Applies patches without mutating `doc`: untouched branches are shared with the result.
 * Returns the new document and the patches that undo the change.
 */
export function applyPatches<T>(doc: T, patches: readonly Patch[]): { doc: T; inverse: Patch[] } {
  let next: unknown = doc
  const inverse: Patch[] = []
  for (const patch of patches) {
    inverse.unshift({ path: patch.path, value: getIn(next, patch.path) })
    next = setIn(next, patch.path, patch.value)
  }
  return { doc: next as T, inverse }
}
