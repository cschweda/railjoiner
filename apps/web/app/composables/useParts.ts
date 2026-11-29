import { partsList } from '@railjoiner/engine'
import { buyTemplate, session } from '~/lib/session'

/** The shopping list for the open layout, recomputed when the plan or inventory changes. */
export function useParts() {
  return computed(() =>
    partsList(
      session.doc.value,
      session.graph.value,
      session.index.value,
      session.inventory.value,
      buyTemplate(),
    ),
  )
}
