/**
 * Drawings that are not finished yet (W-63, slice 4). Each belongs to the tab of its design, so it is
 * there again after another tab, another workspace or Back, and never in another design. They are not
 * part of the design and not in its file: the browser keeps them beside it (localStorage), which
 * `tabs.ts` points to from the row of tabs, so a reload brings them back without their undo steps.
 */
import { create } from 'zustand';
import { featureDefaults } from '@charm-studio/defaults';
import { validateSketchData, validateSketchOperation, workplaneTransform, type NodeId, type SketchOperation, type StampNode, type Transform } from '@charm-studio/document';
import { dropUnused, emptySketch, type SketchData } from '@charm-studio/sketch';
import { canUndo, leavePending, record, redo, sameData, startHistory, undo, type DrawingHistory } from '../sketch/drawingHistory';
import { checkTrace, keepPicture, pictureOf, type Trace } from '../sketch/trace';
import { docStore, toast, useApp, type SketchDialogState } from './app';
import { useUiMode, workspaceOf, type WorkspaceId } from './uiMode';

/** What is drawn and what is made of it, and the picture under it: one undo for all. */
export interface DrawWork { sketch: SketchData; op: SketchOperation; trace?: Trace | undefined }
export interface Drawing {
  /** As it was when it was opened: empty, or the drawing of a part. */
  base: DrawWork;
  history: DrawingHistory<DrawWork>;
  /** Where the new part goes: the surface it was begun on. */
  transform: Transform;
}
/** Which drawing: `cookie`, `drawn:` with the id of the stamp or `part:` with that of the part that is changed, or `new:` with the surface it is on. */
type Slot = string;
const DRAWN = 'drawn:';
export const drawnSlot = (stampId: NodeId): Slot => DRAWN + stampId;
/** The stamp whose drawing is changed there, when it is still in the design and has one. */
export function drawnStamp(slot: Slot): StampNode | null {
  const n = slot.startsWith(DRAWN) ? docStore.project.nodes[slot.slice(DRAWN.length)] : undefined;
  return n?.kind === 'stamp' && n.artwork.drawing ? n : null;
}
/** The drawing on screen, or the one that comes back with its tab; `space` is the workspace it was opened in. */
interface Opened { slot: Slot; space: WorkspaceId }

interface State {
  /** The tab on screen (told by `tabs.ts`). */
  tab: number;
  of: Record<number, Record<Slot, Drawing>>;
  open: Record<number, Opened | null>;
  /** A drag is still being worked out: no undo now. */
  busy: boolean;
  /** Tabs whose picture to trace found no room in the browser: it would be gone after a reload. */
  noRoom: Record<number, boolean>;
}
export const useDrawings = create<State>(() => ({ tab: 1, of: {}, open: {}, busy: false, noRoom: {} }));
const get = useDrawings.getState;
const here = () => workspaceOf(useUiMode.getState().tab);

/** Something would be lost without it: a line or a picture to trace at least, and not what was there when it was opened. */
export const isUnfinished = (slot: Slot, d: Drawing): boolean => {
  const now = d.history.now.data;
  return (slot.startsWith('part:') || slot.startsWith(DRAWN) || now.sketch.entities.length > 0 || !!now.trace) && !sameData(now, d.base);
};
const unfinished = (tab: number): [Slot, Drawing][] => Object.entries(get().of[tab] ?? {}).filter(([slot, d]) => isUnfinished(slot, d));
export const hasDrawing = (tab: number): boolean => unfinished(tab).length > 0;
/** For the buttons that go on with it: a drawing for a cookie, or one for a new part. */
export const isWaiting = (kind: 'cookie' | 'new', s: State = get()): boolean => Object.entries(s.of[s.tab] ?? {}).some(([slot, d]) => slot.startsWith(kind) && isUnfinished(slot, d));
export const useWaiting = (kind: 'cookie' | 'new'): boolean => useDrawings((s) => isWaiting(kind, s));
export const GO_ON = 'Go on drawing';

const put = (tab: number, slot: Slot, d: Drawing | null) => useDrawings.setState((s) => {
  const { [slot]: _, ...rest } = s.of[tab] ?? {};
  return { of: { ...s.of, [tab]: d ? { ...rest, [slot]: d } : rest } };
});

// ---------------------------------------------------------------- opening and putting away

const newSlot = () => `new:${JSON.stringify(workplaneTransform(docStore.project.settings.workplane))}`;
/** `onSide`: on the surface chosen just now; else a new part goes on with the drawing that is waiting. */
export function slotFor({ id, cookie }: Pick<SketchDialogState, 'id' | 'cookie'>, onSide = false): Slot {
  if (id) return `part:${id}`;
  if (cookie) return 'cookie';
  const own = newSlot(), waiting = unfinished(get().tab).map(([slot]) => slot).filter((slot) => slot.startsWith('new:'));
  return onSide || !waiting.length || waiting.includes(own) ? own : waiting.at(-1)!;
}

function asInDesign(slot: Slot): { work: DrawWork; transform: Transform } | null {
  if (slot.startsWith('part:')) {
    const n = docStore.project.nodes[slot.slice(5)];
    return n?.kind === 'sketch' ? { work: { sketch: n.sketch, op: n.operation }, transform: n.transform } : null;
  }
  const op: SketchOperation = { kind: 'extrude', depthMm: featureDefaults.extrudeDepthMm, draftDeg: 0, symmetric: false };
  if (slot.startsWith(DRAWN)) {
    const n = drawnStamp(slot);
    return n && { work: { sketch: n.artwork.drawing!.sketch, op }, transform: n.transform };
  }
  return { work: { sketch: emptySketch(), op }, transform: workplaneTransform(docStore.project.settings.workplane) };
}

/** Have the drawing ready to show: the one that is kept, or a new one. False when its part is gone. */
export function beginDrawing(slot: Slot): boolean {
  const { tab, of } = get(), from = asInDesign(slot);
  if (!from) return false;
  let d = of[tab]?.[slot];
  if (d && isUnfinished(slot, d)) {
    if (!sameData(d.base, from.work)) {
      // The part was changed elsewhere since: that counts, except where the drawing has a change of its own.
      const now = d.history.now.data;
      const mine: DrawWork = { sketch: sameData(now.sketch, d.base.sketch) ? from.work.sketch : now.sketch, op: sameData(now.op, d.base.op) ? from.work.op : now.op, ...(now.trace && { trace: now.trace }) };
      d = { ...d, base: from.work, history: record(startHistory(from.work), mine, d.history.now.pending) };
    }
  } else d = { base: from.work, history: startHistory(from.work), transform: from.transform };
  put(tab, slot, d);
  useDrawings.setState((s) => ({ busy: false, open: { ...s.open, [tab]: { slot, space: here() } } }));
  return true;
}

export function changeDrawing(slot: Slot, change: (h: DrawingHistory<DrawWork>) => DrawingHistory<DrawWork>): void {
  const { tab, of } = get(), d = of[tab]?.[slot];
  if (d) put(tab, slot, { ...d, history: change(d.history) });
}

/** Without the middle of a circle, or the first corner of a line, that was begun and not drawn. */
const cleaned = (w: DrawWork, at: readonly string[]): DrawWork => {
  const sketch = dropUnused(w.sketch, at);
  return sketch === w.sketch ? w : { ...w, sketch };
};
export const finished = ({ history: { now } }: Drawing): DrawWork => cleaned(now.data, now.pending.at);
/** What is being drawn is left as it is. */
export const letGoOfLine = (slot: Slot): void => changeDrawing(slot, (h) => leavePending(h, cleaned));

/** The page is closed; the drawing stays with its tab. It comes back by itself with the tab, unless `for good`. */
function putAway(forGood: boolean): void {
  if (useApp.getState().sketchDialog?.kind !== 'sketch') return;
  const { tab, open, of } = get(), o = open[tab], d = o && of[tab]?.[o.slot];
  if (o && d && !isUnfinished(o.slot, d)) put(tab, o.slot, null);
  if (forGood) useDrawings.setState({ open: { ...open, [tab]: null } });
  useApp.setState({ sketchDialog: null });
}
/** For a moment: another tab or workspace is shown. */
export const setAsideDrawing = (): void => putAway(false);
/** The person went back or opened something else. */
export const leaveDrawing = (): void => putAway(true);

/** It became a part or a cookie, or it was thrown away. */
export function dropDrawing(slot: Slot, tab = get().tab): void {
  put(tab, slot, null);
  useDrawings.setState((s) => ({ open: { ...s.open, [tab]: s.open[tab]?.slot === slot ? null : s.open[tab] ?? null } }));
}

/** A tab is shown again: with the drawing that was on it. */
export function bringDrawingBack(): void {
  const { tab, open, of } = get(), o = open[tab], d = o && of[tab]?.[o.slot];
  if (!o || !d || o.space !== here() || !isUnfinished(o.slot, d) || !asInDesign(o.slot)) return;
  useApp.setState({ sketchDialog: { kind: 'sketch', id: o.slot.startsWith('part:') ? o.slot.slice(5) : null, cookie: o.slot === 'cookie', slot: o.slot } });
}

export function forgetDrawings(tab: number): void {
  const uid = uids.get(tab);
  uids.delete(tab);
  useDrawings.setState((s) => {
    const { [tab]: _, ...of } = s.of, { [tab]: __, ...open } = s.open;
    return { of, open };
  });
  if (uid) store((l) => l.removeItem(KEY + uid));
}

// ---------------------------------------------------------------- undo in the top bar

const onScreen = (s: State): { slot: Slot; d: Drawing } | null => {
  const o = s.open[s.tab], d = o && s.of[s.tab]?.[o.slot];
  return o && d ? { slot: o.slot, d } : null;
};
/** Can the drawing on screen go a step back, or forth? */
export const useDrawingSteps = () => {
  const back = useDrawings((s) => !s.busy && !!onScreen(s) && canUndo(onScreen(s)!.d.history));
  const forth = useDrawings((s) => !s.busy && !!onScreen(s)?.d.history.future.length);
  return { back, forth };
};
const step = (go: typeof undo) => {
  const now = onScreen(get());
  if (now && !get().busy) changeDrawing(now.slot, (h) => go(h).history);
};
export const undoDrawing = (): void => step(undo);
export const redoDrawing = (): void => step(redo);

// ---------------------------------------------------------------- over a reload

const KEY = 'charm-studio:drawing:';
/** One that no tab came back for is thrown away after this time. */
const KEEP_MS = 60 * 24 * 3600_000;
/** The name under which the drawings of a tab are stored. */
const uids = new Map<number, string>();
interface Stored { at: number; open: Opened | null; slots: Record<Slot, { base: DrawWork; now: DrawWork; transform: Transform }>; /** The pictures to trace, by name. */ pictures?: Record<string, string> }

function store<T>(work: (l: Storage) => T): T | null {
  try {
    return globalThis.localStorage ? work(globalThis.localStorage) : null;
  } catch {
    return null;
  }
}

/** The name of what is stored for a tab, for the row of tabs. */
export const storedAs = (tab: number): string | null => uids.get(tab) ?? null;

let told = false;
useDrawings.subscribe((s, before) => {
  if (s.of === before.of && s.open === before.open) return;
  for (const tab of Object.keys(s.of).map(Number)) {
    if (s.of[tab] === before.of[tab] && s.open[tab] === before.open[tab]) continue;
    const kept = unfinished(tab), uid = uids.get(tab);
    if (!kept.length) {
      uids.delete(tab);
      if (uid) store((l) => l.removeItem(KEY + uid));
      continue;
    }
    const name = uid ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
    uids.set(tab, name);
    const data: Stored = { at: Date.now(), open: s.open[tab] ?? null, slots: Object.fromEntries(kept.map(([slot, d]) => [slot, { base: d.base, now: finished(d), transform: d.transform }])) };
    const pictures = Object.fromEntries(kept.flatMap(([, d]) => { const pic = d.history.now.data.trace?.pic, src = pic && pictureOf(pic); return src ? [[pic, src]] : []; }));
    const write = (what: Stored) => store((l) => { l.setItem(KEY + name, JSON.stringify(what)); return true; });
    // The lines count more than the picture under them, when there is no room for both.
    const all = write({ ...data, pictures }), done = all ?? write(data), noRoom = !all && Object.keys(pictures).length > 0;
    if (noRoom !== !!s.noRoom[tab]) useDrawings.setState((now) => ({ noRoom: { ...now.noRoom, [tab]: noRoom } }));
    if (!done && !told) {
      told = true;
      toast('This browser has no room to keep your drawing over a reload. Finish it before you close the page.', 'warning', 8000);
    }
  }
});

const isVec = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(x));
const isWork = (w: DrawWork | undefined): w is DrawWork => !!w && !validateSketchData(w.sketch) && !validateSketchOperation(w.op);

/** Give a tab the drawings that were stored under a name. A row of another window gets a copy. */
export function readDrawings(tab: number, name: string, own: boolean): void {
  const raw = store((l) => l.getItem(KEY + name));
  if (!raw) return;
  try {
    const { open, slots, pictures = {} } = JSON.parse(raw) as Stored;
    const kept = Object.entries(slots).filter(([, d]) => isWork(d?.base) && isWork(d.now) && isVec(d.transform?.position) && isVec(d.transform.rotation) && Array.isArray(d.transform.mirror));
    if (!kept.length) return;
    if (own) uids.set(tab, name);
    for (const [, d] of kept) {
      const src = pictures[(d.now.trace as Trace | undefined)?.pic ?? ''], trace = src ? checkTrace(d.now.trace, src) : null;
      if (trace) keepPicture(src!, trace.pic);
      d.now = { sketch: d.now.sketch, op: d.now.op, ...(trace && { trace }) };
    }
    useDrawings.setState((s) => ({
      of: { ...s.of, [tab]: Object.fromEntries(kept.map(([slot, d]) => [slot, { base: d.base, transform: d.transform, history: record(startHistory(d.base), d.now, { tool: '', at: [] }) }])) },
      open: { ...s.open, [tab]: open && typeof open.slot === 'string' ? { slot: open.slot, space: open.space } : null },
    }));
  } catch {
    /* unreadable: as if there were none */
  }
}

/** Whether something is still stored under a name. */
export const isStored = (name: string): boolean => !!store((l) => l.getItem(KEY + name));

export function clearOldDrawings(): void {
  const mine = new Set(uids.values());
  store((l) => {
    for (const k of Object.keys(l)) {
      if (!k.startsWith(KEY) || mine.has(k.slice(KEY.length))) continue;
      let at = 0;
      try { at = Number((JSON.parse(l.getItem(k)!) as Stored).at); } catch { /* unreadable */ }
      if (!(Date.now() - at < KEEP_MS)) l.removeItem(k);
    }
  });
}
