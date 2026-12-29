/**
 * Workspace state shared by the 3D view, the 2D artwork view and the panels: which view is shown,
 * the theme, panel sizes, and the artwork piece selection. View preferences are kept in this
 * browser; none of this is part of a project file. The selection lives here (not inside one
 * panel) so every view shows and edits the same pieces.
 */
import { create } from 'zustand';
import type { NodeId, Project, StampNode } from '@charm-studio/document';
import { workspaceDefaults } from '@charm-studio/defaults';
import type { SnapKinds } from './snapping';

export type WorkspaceView = '3d' | '2d' | 'split';
export type ThemeChoice = 'system' | 'light' | 'dark';
/** The unit of the sizes on screen; everything stored is in millimetres (state/units.ts). */
export type LengthUnit = 'mm' | 'in';
/** The corner of the 3D view that has the view cube. */
export const CUBE_CORNERS = ['top-right', 'top-left', 'bottom-right', 'bottom-left'] as const;
export type CubeCorner = (typeof CUBE_CORNERS)[number];

export interface WorkspacePrefs {
  view: WorkspaceView;
  theme: ThemeChoice;
  /** The parts list is pinned; else it waits behind a button at the right edge. */
  leftOpen: boolean;
  rightOpen: boolean;
  leftWidth: number;
  rightWidth: number;
  /** Height of the object list over the properties in the 3D Editor (px); 0: as high as its rows need. */
  listHeight: number;
  /** Share of the split view's width given to the 2D side (0..1). */
  split: number;
  /**
   * The cookie cutter steps under the top bar of the 3D Editor. Stored as `flowOpen` until 2026-12-24, when they were on for
   * everyone; that value is not read any more, so only someone who asks for the steps sees them there.
   */
  stepsOpen: boolean;
  /** The print strip over the viewport shown in full (W-14 S4); folded to one chip otherwise. */
  printOpen: boolean;
  /** What pieces snap to in the 2D view, and the margin kept inside the outline (mm). The grid is a project setting. */
  snap: SnapPrefs;
  units: LengthUnit;
  /** The 3D view without perspective: what is further away is drawn just as large. */
  flatView: boolean;
  cubeCorner: CubeCorner;
  /** The cookie shows beside the pointer, not on the plate. */
  cookieOnHover: boolean;
  /** Rulers along the edges of the 2D view. */
  rulers: boolean;
  /** Cookie cutters and 3D models in one tab, with one row of designs (W-82); off: the Cookie Cutter has a tab of its own. */
  joined: boolean;
  /** A short clip shows what a tool does (W-77). */
  clips: boolean;
}

export interface SnapPrefs extends SnapKinds {
  insetMm: number;
}

export interface WorkspaceState extends WorkspacePrefs {
  /** Selected artwork pieces of one stamp (design entity IDs). */
  pieceSel: { stampId: NodeId | null; ids: string[] };
  /** Cursor position in the 2D view, artwork millimetres; null outside it. */
  cursorMm: [number, number] | null;
  /** Where object-editing keys go: the artwork editor (last used) or the 3D objects. */
  keysTo: 'art' | 'app';
  /** Text or pictures being outlined for new artwork pieces (count). */
  artBusy: number;
  /** The Add panel beside the tools (W-14 S2), and whether it stays open after an add. */
  addOpen: boolean;
  addPinned: boolean;
  /** The row of the object list under the pointer: its part is outlined in the 3D view. */
  pointedRow: NodeId | null;
  /** Deleting part of a line (W-09), shared by the 2D view, the 3D view and the panel. */
  lineCut: import('./lineCut').LineCut | null;
  /** How things dropped on the 3D view attach, and their gap from the surface (W-07); per session. */
  placeMode: import('./placement').PlaceMode;
  placeOffsetMm: number;
}

export const WORKSPACE_STORAGE_KEY = 'charm-studio:workspace';

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));

/** Read stored preferences; anything missing or invalid falls back to the default. */
export function parsePrefs(raw: string | null | undefined): WorkspacePrefs {
  const d = workspaceDefaults;
  const base: WorkspacePrefs = { view: '3d', theme: 'system', leftOpen: true, rightOpen: true, leftWidth: d.leftWidthPx, rightWidth: d.rightWidthPx, listHeight: 0, split: d.split, stepsOpen: false, printOpen: false, snap: { ...d.snapKinds, insetMm: d.snapInsetMm }, units: 'mm', flatView: false, cubeCorner: 'top-right', cookieOnHover: false, rulers: true, joined: false, clips: true };
  if (!raw) return base;
  try {
    const p = JSON.parse(raw) as Partial<WorkspacePrefs>;
    const num = (v: unknown, range: readonly [number, number], fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, range) : fallback);
    const s: Partial<SnapPrefs> = p.snap && typeof p.snap === 'object' ? p.snap : {};
    const on = (k: keyof SnapKinds) => (typeof s[k] === 'boolean' ? s[k] : base.snap[k]);
    return {
      view: p.view === '2d' || p.view === 'split' ? p.view : '3d',
      theme: p.theme === 'light' || p.theme === 'dark' ? p.theme : 'system',
      leftOpen: p.leftOpen !== false,
      rightOpen: p.rightOpen !== false,
      leftWidth: num(p.leftWidth, d.panelWidthRangePx, base.leftWidth),
      rightWidth: num(p.rightWidth, d.panelWidthRangePx, base.rightWidth),
      listHeight: p.listHeight === 0 ? 0 : num(p.listHeight, d.listHeightRangePx, 0),
      split: num(p.split, d.splitRange, base.split),
      stepsOpen: p.stepsOpen === true,
      printOpen: p.printOpen === true,
      snap: { edges: on('edges'), points: on('points'), spacing: on('spacing'), inset: on('inset'), insetMm: num(s.insetMm, d.snapInsetRangeMm, base.snap.insetMm) },
      units: p.units === 'in' ? 'in' : 'mm',
      flatView: p.flatView === true,
      cubeCorner: CUBE_CORNERS.find((c) => c === p.cubeCorner) ?? 'top-right',
      cookieOnHover: p.cookieOnHover === true,
      rulers: p.rulers !== false,
      joined: p.joined === true,
      clips: p.clips !== false,
    };
  } catch {
    return base;
  }
}

function stored(): WorkspacePrefs {
  try {
    return parsePrefs(globalThis.localStorage?.getItem(WORKSPACE_STORAGE_KEY));
  } catch {
    return parsePrefs(null);
  }
}

export const useWorkspace = create<WorkspaceState>(() => ({ ...stored(), pieceSel: { stampId: null, ids: [] }, cursorMm: null, keysTo: 'app', artBusy: 0, addOpen: false, addPinned: false, pointedRow: null, lineCut: null, placeMode: 'auto', placeOffsetMm: 0 }));

/** Change view preferences and remember them. */
export function setPrefs(patch: Partial<WorkspacePrefs>): void {
  const d = workspaceDefaults;
  const next = { ...patch };
  if (next.leftWidth !== undefined) next.leftWidth = clamp(next.leftWidth, d.panelWidthRangePx);
  if (next.rightWidth !== undefined) next.rightWidth = clamp(next.rightWidth, d.panelWidthRangePx);
  if (next.listHeight) next.listHeight = clamp(next.listHeight, d.listHeightRangePx);
  if (next.split !== undefined) next.split = clamp(next.split, d.splitRange);
  if (next.snap) next.snap = { ...next.snap, insetMm: clamp(next.snap.insetMm, d.snapInsetRangeMm) };
  useWorkspace.setState(next);
  const { view, theme, leftOpen, rightOpen, leftWidth, rightWidth, listHeight, split, stepsOpen, printOpen, snap, units, flatView, cubeCorner, cookieOnHover, rulers, joined, clips } = useWorkspace.getState();
  try {
    globalThis.localStorage?.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({ view, theme, leftOpen, rightOpen, leftWidth, rightWidth, listHeight, split, stepsOpen, printOpen, snap, units, flatView, cubeCorner, cookieOnHover, rulers, joined, clips }));
  } catch {
    /* private mode: the layout just isn't remembered */
  }
}

/** The theme actually shown for a choice. */
export function resolveTheme(choice: ThemeChoice, systemDark: boolean): 'light' | 'dark' {
  return choice === 'system' ? (systemDark ? 'dark' : 'light') : choice;
}

/**
 * The stamp one object stands for, and nothing looser: the stamp itself, a cutter's stamp, or the
 * only stamp inside a group. Unlike `activeStamp` it never falls back to the project's only stamp,
 * so an action offered on an unrelated object cannot reach someone else's artwork.
 */
export function stampOf(project: Project, id: NodeId): StampNode | null {
  const n = project.nodes[id];
  if (!n) return null;
  if (n.kind === 'stamp') return n;
  if (n.kind === 'cutter') {
    const st = n.stampId ? project.nodes[n.stampId] : undefined;
    return st?.kind === 'stamp' ? st : null;
  }
  if (n.kind !== 'group') return null;
  const inside = Object.values(project.nodes).filter((x): x is StampNode => {
    if (x.kind !== 'stamp') return false;
    for (let p = x.parentId; p; p = project.nodes[p]?.parentId ?? null) if (p === id) return true;
    return false;
  });
  return inside.length === 1 ? inside[0]! : null;
}

/**
 * The stamp the 2D artwork view edits: the one selected stamp, else the one stamp the selected
 * cutters belong to, else the only stamp in the project. null when that is ambiguous (two stamps
 * selected, cutters of different stamps): the user then selects one, nothing is edited by guess.
 */
export function activeStamp(project: Project, selection: readonly NodeId[]): StampNode | null {
  const stampOf = (id: NodeId | null | undefined): StampNode | null => {
    const n = id ? project.nodes[id] : undefined;
    return n?.kind === 'stamp' ? n : null;
  };
  const one = (found: (StampNode | null)[]): StampNode | null | undefined => {
    const ids = [...new Set(found.filter((n): n is StampNode => !!n).map((n) => n.id))];
    return ids.length === 0 ? undefined : ids.length === 1 ? stampOf(ids[0]) : null;
  };
  const direct = one(selection.map((id) => stampOf(id)));
  if (direct !== undefined) return direct;
  const cutters = selection.map((id) => project.nodes[id]).filter((n) => n?.kind === 'cutter');
  const viaCutter = one(cutters.map((n) => stampOf(n.stampId)));
  if (viaCutter !== undefined) return viaCutter;
  // A selected cutter whose stamp is gone names no set; the only stamp left is not its stamp.
  if (cutters.length) return null;
  // A selected group stands for the one stamp inside it; with several inside, nothing is decided.
  const inGroups = selection.filter((id) => project.nodes[id]?.kind === 'group');
  if (inGroups.length) {
    const within = (n: { parentId: NodeId | null }): boolean => {
      for (let p = n.parentId; p; p = project.nodes[p]?.parentId ?? null) if (inGroups.includes(p)) return true;
      return false;
    };
    const inside = Object.values(project.nodes).filter((n): n is StampNode => n.kind === 'stamp' && within(n));
    if (inside.length) return inside.length === 1 ? inside[0]! : null;
  }
  const stamps = Object.values(project.nodes).filter((n): n is StampNode => n.kind === 'stamp');
  return stamps.length === 1 ? stamps[0]! : null;
}

/**
 * The user chose objects (tree, 3D view, select all): object keys act on them again and the
 * artwork piece selection is let go, so a key never acts on a piece nobody is looking at.
 */
export function objectsChosen(): void {
  const { keysTo, pieceSel } = useWorkspace.getState();
  if (keysTo !== 'app' || pieceSel.ids.length) useWorkspace.setState({ keysTo: 'app', pieceSel: { stampId: null, ids: [] } });
}

/** Selected piece IDs of `stamp` that still exist in its design. */
export function livePieces(stamp: StampNode | null, sel: WorkspaceState['pieceSel']): string[] {
  const d = stamp?.artwork.design;
  if (!d || sel.stampId !== stamp.id) return [];
  return sel.ids.filter((id) => d.entities.some((e) => e.id === id));
}

/**
 * Select pieces of a stamp. Pieces in one group select together. `add` toggles them in the current
 * selection (Shift or Ctrl click).
 */
export function selectPieces(stamp: StampNode, ids: readonly string[], add = false): void {
  const d = stamp.artwork.design;
  if (!d) return;
  const groups = new Set(d.entities.filter((e) => ids.includes(e.id) && e.groupId).map((e) => e.groupId));
  const full = d.entities.filter((e) => ids.includes(e.id) || (e.groupId && groups.has(e.groupId))).map((e) => e.id);
  const cur = livePieces(stamp, useWorkspace.getState().pieceSel);
  const next = !add ? full : full.every((id) => cur.includes(id)) ? cur.filter((id) => !full.includes(id)) : [...new Set([...cur, ...full])];
  useWorkspace.setState({ pieceSel: { stampId: stamp.id, ids: next } });
}

export function clearPieces(): void {
  if (useWorkspace.getState().pieceSel.ids.length) useWorkspace.setState({ pieceSel: { stampId: null, ids: [] } });
}
