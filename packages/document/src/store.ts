import { applyPatches, enablePatches, produceWithPatches, setAutoFreeze, type Draft, type Patch } from 'immer';
import { modelingDefaults } from '@charm-studio/defaults';
import type { Project } from './types';

enablePatches();
// Frozen state guards against accidental mutation outside transactions.
setAutoFreeze(true);

export interface HistoryEntry {
  label: string;
  patches: Patch[];
  inverse: Patch[];
  /** Consecutive transactions with the same coalesce key merge into one undo step. */
  coalesceKey?: string;
  time: number;
}

/** A change that cannot be made at this moment; whoever refused it has said so already. */
export class NotNow extends Error {}

export type ChangeKind = 'edit' | 'undo' | 'redo' | 'load';
export type Listener = (project: Project, kind: ChangeKind) => void;

export interface TransactOptions {
  coalesceKey?: string;
  /** Skip recording to history (for view-only settings). */
  untracked?: boolean;
  /**
   * Fold this change into the latest undo step (its label is kept), for follow-up changes the
   * app makes on its own as a consequence of that step, such as moving a neighbour out of the way
   * of a part that grew. Recorded as a new step when the history is empty.
   */
  amendLast?: boolean;
}

export interface ParkedDocument {
  readonly project: Project;
  readonly undo: readonly HistoryEntry[];
  readonly redo: readonly HistoryEntry[];
}

/**
 * The document store owns the project state. Every change goes through `transact`,
 * which records Immer patches for exact undo/redo.
 */
export class DocumentStore {
  private state: Project;
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private listeners = new Set<Listener>();
  private readonly maxDepth: number;
  private coalesceOpen: string | undefined;
  /** Set while `oneStep` runs. */
  private joining: string | undefined;
  private rev = 0;
  private epoch = 0;
  /** Looks at each change before it is made, and throws `NotNow` when work that is still on its way would be lost by it. */
  guard: ((before: Project, after: Project) => void) | null = null;
  /** Changes on every edit, undo, redo and load; used to tell whether a save is still current. */
  get revision(): number {
    return this.rev;
  }
  /**
   * Changes only when the whole document is replaced (new, open, recover). Anything bound to "the
   * open document", such as a file handle, is bound to this value, never to the project id: two
   * files can be copies with the same project id.
   */
  get loadEpoch(): number {
    return this.epoch;
  }

  constructor(initial: Project, maxDepth: number = modelingDefaults.historyDepth) {
    this.state = initial;
    this.maxDepth = maxDepth;
  }

  get project(): Project {
    return this.state;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(kind: ChangeKind): void {
    this.rev++;
    for (const l of this.listeners) l(this.state, kind);
  }

  /**
   * Run a mutation. Returns false if the recipe made no change.
   * Throws (and leaves state untouched) if the recipe throws.
   */
  transact(label: string, recipe: (draft: Draft<Project>) => void, opts: TransactOptions = {}): boolean {
    const coalesceKey = this.joining ?? opts.coalesceKey;
    const [next, patches, inverse] = produceWithPatches(this.state, (d) => {
      recipe(d);
    });
    if (patches.length === 0) return false;
    this.guard?.(this.state, next);
    const stamped = produceWithPatches(next, (d) => {
      d.modifiedAt = new Date().toISOString();
    });
    this.state = stamped[0];
    if (!opts.untracked) {
      const allPatches = [...patches, ...stamped[1]];
      const allInverse = [...stamped[2], ...inverse];
      const top = this.undoStack[this.undoStack.length - 1];
      if (opts.amendLast && top) {
        top.patches.push(...allPatches);
        top.inverse.unshift(...allInverse);
      } else if (coalesceKey && top && top.coalesceKey === coalesceKey && this.coalesceOpen === coalesceKey) {
        top.patches.push(...allPatches);
        top.inverse.unshift(...allInverse);
        top.time = Date.now();
      } else {
        const entry: HistoryEntry = { label, patches: allPatches, inverse: allInverse, time: Date.now() };
        if (coalesceKey) entry.coalesceKey = coalesceKey;
        this.undoStack.push(entry);
        if (this.undoStack.length > this.maxDepth) this.undoStack.shift();
      }
      if (!opts.amendLast) this.coalesceOpen = coalesceKey;
      this.redoStack = [];
    }
    this.emit('edit');
    return true;
  }

  /** All that `work` changes is one undo step: for one choice of the user that takes several commands. */
  oneStep<T>(work: () => T): T {
    if (this.joining) return work();
    this.joining = `one step ${this.rev}`;
    try {
      return work();
    } finally {
      this.joining = this.coalesceOpen = undefined;
    }
  }

  /** Opaque marker of the latest undo step (undefined while the history is empty). */
  historyMark(): object | undefined {
    return this.undoStack[this.undoStack.length - 1];
  }

  /** Undo steps recorded after `mark` (from historyMark); -1 if that step is no longer in the history. */
  stepsSince(mark: object | undefined): number {
    if (!mark) return this.undoStack.length;
    const i = this.undoStack.indexOf(mark as HistoryEntry);
    return i < 0 ? -1 : this.undoStack.length - 1 - i;
  }

  /** End any open coalescing run (e.g. on pointer-up after a drag). */
  endCoalesce(): void {
    this.coalesceOpen = undefined;
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }
  canRedo(): boolean {
    return this.redoStack.length > 0;
  }
  undoLabel(): string | undefined {
    return this.undoStack[this.undoStack.length - 1]?.label;
  }
  redoLabel(): string | undefined {
    return this.redoStack[this.redoStack.length - 1]?.label;
  }

  undo(): boolean {
    const e = this.undoStack.pop();
    if (!e) return false;
    this.state = applyPatches(this.state, e.inverse);
    this.redoStack.push(e);
    this.coalesceOpen = undefined;
    this.emit('undo');
    return true;
  }

  redo(): boolean {
    const e = this.redoStack.pop();
    if (!e) return false;
    this.state = applyPatches(this.state, e.patches);
    this.undoStack.push(e);
    this.coalesceOpen = undefined;
    this.emit('redo');
    return true;
  }

  /** The steps that Undo and Redo have, the next one last, to tell them apart and in which order they were made. */
  steps(): Pick<ParkedDocument, 'undo' | 'redo'> {
    return { undo: this.undoStack, redo: this.redoStack };
  }

  /** The same document as it was when it was parked, with its steps of then: for a redo of something outside of it. */
  restore(p: ParkedDocument): void {
    this.state = p.project;
    this.undoStack = [...p.undo];
    this.redoStack = [...p.redo];
    this.coalesceOpen = undefined;
    this.emit('redo');
  }

  /** The open document with its undo steps, to set aside while another one is open. Give it to `resume` to go on with it. */
  park(): ParkedDocument {
    return { project: this.state, undo: [...this.undoStack], redo: [...this.redoStack] };
  }

  /** Go on with a document that was set aside, with its undo steps. Listeners hear a load, because the whole document changed. */
  resume(p: ParkedDocument): void {
    this.replace(p.project, [...p.undo], [...p.redo]);
  }

  /** Replace the whole project (open / new / recover). Clears history. */
  load(project: Project): void {
    this.replace(project, [], []);
  }

  private replace(project: Project, undo: HistoryEntry[], redo: HistoryEntry[]): void {
    this.state = project;
    this.undoStack = undo;
    this.redoStack = redo;
    this.coalesceOpen = undefined;
    this.epoch++;
    this.emit('load');
  }
}
