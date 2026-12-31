import { create } from 'zustand';
import { DocumentStore, sideOf, type NodeId, type PrintSide, type Project } from '@charm-studio/document';
import { KernelClient, type KernelSnapshot, type KernelStatus, type MeshData, type NodeResult } from '@charm-studio/kernel/browser';
import { changed, ProjectStorage, setStep, stepOf, type RecoveryInfo } from '@charm-studio/persistence';
import { parseDetail, type DetailFlags, type GizmoMode, type RenderMode, type Viewport } from '@charm-studio/render';
import { modelingDefaults } from '@charm-studio/defaults';
import { keepDesign } from './designs';
import { writeBeside } from './longTexts';
import { splitResults } from '../split/splitResults';
import { emptyDesign } from './lastPrinter';

/** What `openImport` hands the picture page. */
export interface ImportPreset {
  file: File;
  /** Longest side in mm, measured as `basis` says; proportions are kept. */
  longestMm?: number;
  /** 'stamp': the stamp's footprint; 'bore': the cutter's inside (default 'stamp'). */
  basis?: 'stamp' | 'bore';
  /** Name of the new set (default: the file name). */
  name?: string;
  /** Add the set as soon as the preview is ready and valid, without a click. */
  autoAdd?: boolean;
}

export type Tool = 'select' | 'workplane' | 'placeOnFace' | 'measure';

/** Which advanced object the sketch dialog creates or edits (null id = a new one). */
export type SketchDialogState = { kind: 'sketch' | 'loft' | 'sweep'; id: NodeId | null; /** Drawing the edge of a cookie (W-63): it goes on to the page of the ready shapes. */ cookie?: boolean; /** Which unfinished drawing of this tab (`drawings.ts`); worked out from the rest when it is not given. */ slot?: string };

/** Exact face-to-face measurement (Measure tool): picks so far and the result. */
export interface MeasureState {
  a: { point: [number, number, number]; normal: [number, number, number] } | null;
  b: { point: [number, number, number]; normal: [number, number, number] } | null;
}

export interface Toast {
  id: number;
  kind: 'info' | 'success' | 'warning' | 'error';
  text: string;
  /** A button in the message. */
  action?: { label: string; run: () => void };
}

export interface AppState {
  project: Project;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | undefined;
  redoLabel: string | undefined;
  selection: NodeId[];
  tool: Tool;
  gizmoMode: GizmoMode;
  renderMode: RenderMode;
  /** Show a display-only cookie: next to each cutter, or at the pointer (`cookieOnHover`). Never exported. */
  cookiePreview: boolean;
  /** With stamps and cutters on plates of their own: which of them are shown. */
  side: PrintSide;
  kernelStatus: KernelStatus;
  kernelError: string | null;
  results: Map<NodeId, NodeResult>;
  /** The document state `results` were computed from. */
  resultsProject: Project | null;
  meshes: Map<string, MeshData>;
  lastEvalMs: number | null;
  autosavedAt: string | null;
  /** Unsaved changes since the last explicit file save. */
  dirty: boolean;
  fileName: string | null;
  toasts: Toast[];
  helpOpen: boolean;
  /** Cookie Cutter Studio dialog open. */
  studioOpen: boolean;
  importOpen: boolean;
  /** The stamp whose artwork the picture page replaces; null adds a new set. */
  importTarget: NodeId | null;
  /** A file handed to the picture page by code (the assistant): loaded as if the user had picked it. */
  importPreset: ImportPreset | null;
  /** Text editor: adding (id null) or editing a text object / text stamp. */
  textEditor: { id: NodeId | null } | null;
  /** The stamp whose cookie is being made in other sizes, while that page is open. */
  sizesOf: NodeId | null;
  /** The "My designs" page. */
  designsOpen: boolean;
  /** "Make a 3D model from pictures" (W-74). */
  generateOpen: boolean;
  recovery: RecoveryInfo | null;
  hoverId: NodeId | null;
  sketchDialog: SketchDialogState | null;
  measure: MeasureState;
  /** Photorealistic render progress (samples so far of the total). */
  photoreal: { samples: number; total: number; /** A picture is on screen, or being made. */ on: boolean };
  /** Detail level: which view overlays are drawn (a view preference, kept in this browser). */
  detail: DetailFlags;
  detailOpen: boolean;
  /** V held down: show every overlay for a moment. */
  detailPeek: boolean;
}

/** Browser storage key of the detail level (a view preference, not part of any project). */
export const DETAIL_STORAGE_KEY = 'charm-studio:detail-level';

function storedDetail(): DetailFlags {
  try {
    return parseDetail(globalThis.localStorage?.getItem(DETAIL_STORAGE_KEY));
  } catch {
    return parseDetail(null);
  }
}

/** Tessellation the kernel uses for a render mode (photorealistic uses the fine one). */
export const tessellationFor = (mode: RenderMode): 'performance' | 'quality' => (mode === 'performance' ? 'performance' : 'quality');

/** Singletons that live outside React. */
export const docStore = new DocumentStore(emptyDesign());
/** Revision of the empty document this page starts with; startup loads never replace later edits. */
export const initialRevision = docStore.revision;
export const kernel = new KernelClient();
writeBeside();
export const storage = new ProjectStorage({ results: splitResults });
export const viewportRef: { current: Viewport | null } = { current: null };

export const useApp = create<AppState>(() => ({
  project: docStore.project,
  canUndo: false,
  canRedo: false,
  undoLabel: undefined,
  redoLabel: undefined,
  selection: [],
  tool: 'select',
  gizmoMode: 'translate',
  renderMode: 'quality',
  cookiePreview: true,
  side: 'stamps',
  kernelStatus: kernel.status,
  kernelError: null,
  results: new Map(),
  resultsProject: null,
  meshes: new Map(),
  lastEvalMs: null,
  autosavedAt: null,
  dirty: false,
  fileName: null,
  toasts: [],
  helpOpen: false,
  studioOpen: false,
  importOpen: false,
  importTarget: null,
  importPreset: null,
  textEditor: null,
  sizesOf: null,
  designsOpen: false,
  generateOpen: false,
  recovery: null,
  hoverId: null,
  sketchDialog: null,
  measure: { a: null, b: null },
  photoreal: { samples: 0, total: 0, on: false },
  detail: storedDetail(),
  detailOpen: false,
  detailPeek: false,
}));

let toastSeq = 0;
/**
 * For work that takes a moment: ask at the start, and ask the answer again before changing anything. It
 * is false, with a message, when another design is on screen by then: the work was not meant for that one.
 */
export function staysHere(label: string): () => boolean {
  const epoch = docStore.loadEpoch;
  return () => {
    if (docStore.loadEpoch === epoch) return true;
    toast(`${label}: another design was opened before this was ready, so nothing was changed.`, 'info', 7000);
    return false;
  };
}

export function toast(text: string, kind: Toast['kind'] = 'info', ms = 4000, action?: Toast['action']): void {
  const id = ++toastSeq;
  useApp.setState((s) => ({ toasts: [...s.toasts, { id, kind, text, ...(action ? { action } : {}) }] }));
  setTimeout(() => useApp.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), ms);
}

/** Another step was chosen: what was said about the one before goes. An error or a warning stays, as it may not have been read yet, and what still has a button. */
export const passedToasts = (): void => useApp.setState((s) => ({ toasts: s.toasts.filter((t) => t.kind === 'error' || t.kind === 'warning' || !!t.action) }));

const UNSAVED = -1;
/** Says that the last changes are stored nowhere, until they are. Closed by the person, it is back when that happens with a later change. */
export function tellUnsaved(on: boolean): void {
  const { toasts } = useApp.getState(), there = toasts.some((t) => t.id === UNSAVED);
  // A file would be refused as well.
  if (on && !there && storage.tooLarge) return useApp.setState({ toasts: [...toasts, { id: UNSAVED, kind: 'error', text: storage.tooLarge }] });
  if (on && !there) useApp.setState({ toasts: [...toasts, { id: UNSAVED, kind: 'error', text: storage.full ? `This ${globalThis.matchMedia?.('(pointer: coarse)').matches ? 'phone' : 'computer'}’s storage for the app is full. Your last changes are not saved. Save a file now.` : 'This browser could not store your last changes. They are not saved. Save a file now.', action: { label: 'Save a file', run: () => void import('./actions').then((a) => a.saveProject()).catch(() => undefined).then(() => tellUnsaved(storage.unsaved && useApp.getState().dirty)) } }] });
  if (!on && there) useApp.setState({ toasts: toasts.filter((t) => t.id !== UNSAVED) });
}

let shownWorkplane: Project['settings']['workplane'] = docStore.project.settings.workplane;

/** Document revision last written to a project file (dirty = current revision differs). */
let savedRevision = docStore.revision;
let fileSaveGeneration = 0;
export function markSaved(revision: number): void {
  savedRevision = revision;
  const dirty = docStore.revision !== savedRevision;
  if (!dirty) { fileSaveGeneration++; tellUnsaved(false); }
  useApp.setState(dirty ? { dirty } : { dirty, autosavedAt: null });
}

// ---- Wire document → React state, kernel and autosave.
docStore.subscribe((project, kind) => {
  // One that comes back from its tab is at the step it was; after Undo an earlier state is a later step.
  if (kind === 'load') setStep(project, stepOf(project)); else changed(project);
  if (kind === 'load') savedRevision = docStore.revision;
  const epoch = docStore.loadEpoch;
  const saveGeneration = fileSaveGeneration;
  const sel = useApp.getState().selection.filter((id) => project.nodes[id]);
  useApp.setState({
    project,
    ...(kind === 'load' ? { autosavedAt: null } : {}),
    selection: sel,
    canUndo: docStore.canUndo(),
    canRedo: docStore.canRedo(),
    undoLabel: docStore.undoLabel(),
    redoLabel: docStore.redoLabel(),
    dirty: docStore.revision !== savedRevision,
  });
  // The workplane is document state (undoable), so the viewport follows the store.
  if (project.settings.workplane !== shownWorkplane) {
    shownWorkplane = project.settings.workplane;
    viewportRef.current?.setWorkplane(shownWorkplane);
  }
  kernel.update(project, tessellationFor(useApp.getState().renderMode));
  // A load replaces the document: an autosave still scheduled for the previous one must not run
  // (review 2026-12-11: New Project could otherwise save the old design after the switch).
  if (kind === 'load') {
    storage.cancelAutosave();
    // Nor may the next one be written over the entry of the one before. Whoever opens an entry says so right after.
    void storage.setKept(null);
  }
  if (kind !== 'load' || project.rootIds.length > 0) {
    storage.scheduleAutosave(project, modelingDefaults.autosaveDebounceMs, (at) => {
      tellUnsaved(false);
      if (docStore.loadEpoch === epoch) void keepDesign();
      // A file save can supersede the status of a pending browser snapshot.
      if (docStore.loadEpoch === epoch && fileSaveGeneration === saveGeneration) {
        useApp.setState({ autosavedAt: at });
      }
    }, () => {
      // The snapshot was not stored. My designs is another store, so it is still tried.
      void (docStore.loadEpoch === epoch ? keepDesign(true) : Promise.resolve(false)).then((kept) => tellUnsaved(!kept));
    });
  }
});

kernel.onCrash = () => toast('The app had to restart the part that builds your shapes. Your design has not changed.', 'warning', 7000);
kernel.onStatus = (s) => useApp.setState({ kernelStatus: s, kernelError: kernel.lastError });
kernel.onResult = (snap: KernelSnapshot) => {
  useApp.setState({ results: snap.results, resultsProject: snap.project, meshes: new Map(snap.meshes), lastEvalMs: snap.timings.totalMs });
};
kernel.update(docStore.project, 'quality');

/** True when the published kernel results describe the current document state. */
export function resultsAreCurrent(): boolean {
  return useApp.getState().resultsProject === docStore.project;
}

/** False for a part on the side that is not shown now (stamps and cutters apart). */
export const onShownSide = (id: NodeId): boolean => !docStore.project.printing.apart || sideOf(docStore.project, id) === useApp.getState().side;

/** Exact world bounds from the latest kernel results. */
export function boundsOf(id: NodeId) {
  return useApp.getState().results.get(id)?.bounds ?? undefined;
}

/** Exact bounds of a node's shape in its own frame. */
export function localBoundsOf(id: NodeId) {
  return useApp.getState().results.get(id)?.localBounds ?? undefined;
}
