import { applyPatches, type Patch } from './patch'
import type { LayoutDocument } from './schema'

interface Step {
  label: string
  redo: Patch[]
  undo: Patch[]
}

export interface Change {
  doc: LayoutDocument
  /** What happened, in words fit for a status line: "added 2520", "undo: moved piece". */
  label: string
  kind: 'commit' | 'undo' | 'redo' | 'replace'
}

/** How many undo steps are kept. Undo lives in memory for the session only. */
export const UNDO_LIMIT = 300

/**
 * Owns the layout document. Views read `doc` and subscribe to committed changes; nothing
 * else may change the document. Per-drag and per-frame state never comes through here.
 */
export class LayoutStore {
  private current: LayoutDocument
  private undoStack: Step[] = []
  private redoStack: Step[] = []
  private listeners = new Set<(change: Change) => void>()

  constructor(doc: LayoutDocument) {
    this.current = doc
  }

  get doc(): LayoutDocument {
    return this.current
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0
  }

  subscribe(listener: (change: Change) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Applies patches as one undoable step. An empty list does nothing. */
  commit(label: string, patches: readonly Patch[]): void {
    if (patches.length === 0) return
    const { doc, inverse } = applyPatches(this.current, patches)
    this.current = doc
    this.undoStack.push({ label, redo: [...patches], undo: inverse })
    if (this.undoStack.length > UNDO_LIMIT) this.undoStack.shift()
    this.redoStack = []
    this.emit({ doc, label, kind: 'commit' })
  }

  undo(): boolean {
    const step = this.undoStack.pop()
    if (!step) return false
    this.current = applyPatches(this.current, step.undo).doc
    this.redoStack.push(step)
    this.emit({ doc: this.current, label: `undo: ${step.label}`, kind: 'undo' })
    return true
  }

  redo(): boolean {
    const step = this.redoStack.pop()
    if (!step) return false
    this.current = applyPatches(this.current, step.redo).doc
    this.undoStack.push(step)
    this.emit({ doc: this.current, label: `redo: ${step.label}`, kind: 'redo' })
    return true
  }

  /** Swaps in a different document (open, import, restore) and clears undo history. */
  replace(doc: LayoutDocument, label = 'opened layout'): void {
    this.current = doc
    this.undoStack = []
    this.redoStack = []
    this.emit({ doc, label, kind: 'replace' })
  }

  private emit(change: Change): void {
    for (const listener of this.listeners) listener(change)
  }
}
