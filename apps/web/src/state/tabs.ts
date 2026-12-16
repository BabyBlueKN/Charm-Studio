/**
 * Open designs, as tabs under the workspaces (owner, 2026-12-16; W-61). One design is on screen; the
 * others are set aside with their undo steps, selection, file and view, so going back to one goes on
 * where it was. Every design that is set aside is also kept in My designs, which is where the tabs
 * come back from after a reload.
 *
 * A tab belongs to one or more workspaces: "Show all tools" shows the same design in the 3D Editor too.
 */
import { create } from 'zustand';
import { createProject, type NodeId, type ParkedDocument, type Project } from '@charm-studio/document';
import type { CameraView } from '@charm-studio/render';
import { fitWhenReady } from './actions';
import { docStore, markSaved, storage, toast, useApp, viewportRef } from './app';
import { cancelCarry } from './carry';
import { designName, designs, keepBeforeLeaving, keepState, keptState, openDesignId, openedDesign, resumeKept, type KeptState } from './designs';
import { setAppTab, useUiMode, workspaceOf, type WorkspaceId } from './uiMode';
import { withDetails } from './wording';
import { useWorkspace } from './workspace';

export interface DocTab { key: number; name: string; empty: boolean; spaces: WorkspaceId[] }
/** A tab that is set aside: in memory, or (after a reload) only as its entry in My designs. */
interface Parked {
  doc: ParkedDocument;
  kept: KeptState;
  selection: NodeId[];
  side: ReturnType<typeof useApp.getState>['side'];
  fileName: string | null;
  file: FileSystemFileHandleLike | null;
  dirty: boolean;
  camera: CameraView | null;
}
const parked = new Map<number, Parked | { designId: string }>();

let lastKey = 1;
/** `last`: the tab each workspace showed last. */
export const useTabs = create<{ tabs: DocTab[]; active: number; last: Partial<Record<WorkspaceId, number>> }>(() => ({
  tabs: [{ key: 1, name: designName(docStore.project), empty: true, spaces: [here()] }], active: 1, last: { [here()]: 1 },
}));
function here(): WorkspaceId { return workspaceOf(useUiMode.getState().tab); }
const activeTab = () => useTabs.getState().tabs.find((t) => t.key === useTabs.getState().active)!;
export const tabsIn = (tabs: readonly DocTab[], space: WorkspaceId) => tabs.filter((t) => t.spaces.includes(space));

docStore.subscribe((p) => {
  const { tabs, active } = useTabs.getState(), name = designName(p), empty = p.rootIds.length === 0;
  if (tabs.some((t) => t.key === active && (t.name !== name || t.empty !== empty))) useTabs.setState({ tabs: tabs.map((t) => (t.key === active ? { ...t, name, empty } : t)) });
});
useTabs.subscribe(() => saveTabs());

// ---------------------------------------------------------------- the file a design was saved to

/**
 * Bound to the document's load epoch (not its project id, which copies of a file share): replacing the
 * document invalidates it, so Save can never write one design over another one's file.
 */
let file: { handle: FileSystemFileHandleLike; epoch: number } | null = null;
export const linkedFile = (): FileSystemFileHandleLike | null => (file?.epoch === docStore.loadEpoch ? file.handle : null);
export const linkFile = (handle: FileSystemFileHandleLike | null): void => { file = handle && { handle, epoch: docStore.loadEpoch }; };

// ---------------------------------------------------------------- setting aside and going back

/** Nothing half done goes along to another design. */
function letGo(): void {
  cancelCarry();
  useWorkspace.setState({ lineCut: null, pieceSel: { stampId: null, ids: [] } });
  useApp.setState({ tool: 'select', hoverId: null, measure: { a: null, b: null }, sketchDialog: null });
}

function park(): void {
  const { active } = useTabs.getState(), { selection, side, fileName, dirty } = useApp.getState();
  letGo();
  const doc = docStore.park(), kept = keptState();
  if (doc.project.rootIds.length) {
    // A design that came from a file is not in My designs yet, and a reload brings tabs back from there.
    if (!kept.link) kept.safe = null;
    void keepState(kept, doc.project).then(saveTabs);
  }
  parked.set(active, { doc, kept, selection, side, fileName, file: linkedFile(), dirty, camera: viewportRef.current?.cameraView() ?? null });
}

const show = (key: number) => useTabs.setState((s) => ({ active: key, last: { ...s.last, [here()]: key } }));

/**
 * A place for a design that is about to be opened: the tab on screen when it is empty, else a new one
 * beside it. Load the design right after, in the same step.
 */
export function roomForDesign(): void {
  letGo();
  linkFile(null);
  const { tabs, active } = useTabs.getState();
  if (docStore.project.rootIds.length === 0) return;
  park();
  const key = ++lastKey, at = tabs.findIndex((t) => t.key === active) + 1;
  useTabs.setState({ tabs: [...tabs.slice(0, at), { key, name: '', empty: true, spaces: [here()] }, ...tabs.slice(at)] });
  show(key);
}

let opening = 0;
/** Show a tab. One that is only in My designs is read first; it goes away when it is not there any more. */
export async function showTab(key: number): Promise<void> {
  const mine = ++opening;
  if (key === useTabs.getState().active) return;
  const p = parked.get(key);
  if (!p) return;
  if (!('designId' in p)) return resume(key, p);
  try {
    const d = await designs.open(p.designId);
    if (mine !== opening || parked.get(key) !== p) return;
    if (!d) {
      drop(key);
      return void toast('This design was deleted from My designs.', 'info');
    }
    park();
    parked.delete(key);
    show(key);
    docStore.load(d.project);
    openedDesign(d.link, true);
    useApp.setState({ selection: [], fileName: null });
    await fitWhenReady();
  } catch (e) {
    toast(withDetails('This design did not open.', e), 'error', 8000);
  }
}

function resume(key: number, p: Parked): void {
  park();
  parked.delete(key);
  show(key);
  docStore.resume(p.doc);
  resumeKept(p.kept);
  linkFile(p.file);
  if (p.dirty) markSaved(-1);
  // What was on screen is this tab's design now: a reload must not bring the other one back here.
  if (p.doc.project.rootIds.length === 0) void storage.clearAutosave();
  useApp.setState({ side: p.side, selection: p.selection, fileName: p.fileName });
  if (p.camera) viewportRef.current?.setCameraView(p.camera);
}

/** Take a tab that is set aside out of the list. */
function drop(key: number): void {
  parked.delete(key);
  useTabs.setState((s) => ({ tabs: s.tabs.filter((t) => t.key !== key) }));
}

/**
 * Close a tab. Its design stays in My designs; only when it could not be kept there is the user asked.
 * A design that is open in another workspace as well only leaves this one.
 */
export async function closeTab(key: number): Promise<void> {
  const space = here(), tab = useTabs.getState().tabs.find((t) => t.key === key);
  if (!tab) return;
  const stays = tab.spaces.length > 1;
  if (!stays) {
    const p = parked.get(key);
    const safe = key === useTabs.getState().active ? await keepBeforeLeaving() : !p || 'designId' in p || (await keepState(p.kept, p.doc.project));
    if (!safe && !confirm(`Close “${tab.name}”? It could not be kept in My designs, so it will be lost. Save it as a file first to keep it.`)) return;
  }
  const now = useTabs.getState();
  if (!now.tabs.some((t) => t.key === key)) return;
  if (key === now.active) {
    const row = tabsIn(now.tabs, space), at = row.findIndex((t) => t.key === key), next = row[at + 1] ?? row[at - 1];
    if (next) await showTab(next.key);
    else if (stays) {
      park();
      const fresh = ++lastKey;
      useTabs.setState((s) => ({ tabs: [...s.tabs, { key: fresh, name: '', empty: true, spaces: [space] }] }));
      show(fresh);
      loadEmpty();
    } else {
      letGo();
      linkFile(null);
      loadEmpty();
      return;
    }
    // The next one could not be shown.
    if (useTabs.getState().active === key) return;
  }
  if (stays) useTabs.setState((s) => ({ tabs: s.tabs.map((t) => (t.key === key ? { ...t, spaces: t.spaces.filter((x) => x !== space) } : t)) }));
  else drop(key);
}

/** An empty design in the tab on screen. */
export function loadEmpty(project: Project = createProject()): void {
  docStore.load(project);
  void storage.clearAutosave();
  useApp.setState({ selection: [], fileName: null });
}

/** The open tab that has this design of My designs. */
export function tabOfDesign(id: string): number | null {
  if (openDesignId() === id) return useTabs.getState().active;
  for (const [key, p] of parked) if (('designId' in p ? p.designId : p.kept.link?.id) === id) return key;
  return null;
}

/** Show the open tab of a design of My designs, in this workspace. False when no tab has it. */
export async function showDesign(id: string): Promise<boolean> {
  const key = tabOfDesign(id);
  if (key === null) return false;
  await showTab(key);
  addSpace(key, here());
  return true;
}

const addSpace = (key: number, space: WorkspaceId) => useTabs.setState((s) => ({
  tabs: s.tabs.map((t) => (t.key === key && !t.spaces.includes(space) ? { ...t, spaces: [...t.spaces, space] } : t)), last: { ...s.last, [space]: key },
}));

// ---------------------------------------------------------------- workspaces

/**
 * Go to another workspace: the tab it showed last is back. When it has none with a design in it, the
 * design on screen comes along, so nothing looks lost the first time.
 */
export function enterWorkspace(space: WorkspaceId): void {
  const { tabs, last } = useTabs.getState(), now = activeTab();
  const row = tabsIn(tabs, space);
  const target = row.find((t) => t.key === last[space]) ?? row.at(-1);
  if (target && (!target.empty || now.empty)) return void showTab(target.key).then(() => { if (useTabs.getState().active === target.key) addSpace(target.key, space); });
  if (target && target.key !== now.key) drop(target.key);
  // An empty tab moves: it holds nothing that two workspaces could share.
  if (now.empty) useTabs.setState((s) => ({ tabs: s.tabs.map((t) => (t.key === now.key ? { ...t, spaces: [space] } : t)), last: { ...s.last, [space]: now.key } }));
  else addSpace(now.key, space);
}

/** Show the design on screen in another workspace as well. An open page stays, with that workspace's choices. */
export function openIn(space: WorkspaceId): void {
  addSpace(useTabs.getState().active, space);
  setAppTab(space);
}
export const showAllTools = (): void => openIn('editor');

// ---------------------------------------------------------------- after a reload

const KEY = 'charm-studio:tabs';
interface Saved { session: string; active: number; tabs: { id: string | null; name: string; spaces: WorkspaceId[] }[]; last: Partial<Record<WorkspaceId, number>> }

function saveTabs(): void {
  if (!restored) return;
  const { tabs, active, last } = useTabs.getState();
  const entry = (t: DocTab) => { const p = parked.get(t.key); return t.key === active ? openDesignId() : p ? ('designId' in p ? p.designId : p.kept.link?.id ?? null) : null; };
  const row = tabs.map((t) => ({ t, id: entry(t) })).filter(({ t, id }) => id || t.key === active);
  const at = (key: number | undefined) => row.findIndex(({ t }) => t.key === key);
  const text = JSON.stringify({
    session: storage.sessionId, active: at(active), tabs: row.map(({ t, id }) => ({ id, name: t.name, spaces: t.spaces })),
    last: Object.fromEntries(Object.entries(last).flatMap(([s, key]) => (at(key) < 0 ? [] : [[s, at(key)]]))),
  } satisfies Saved);
  try {
    globalThis.sessionStorage?.setItem(KEY, text);
    globalThis.localStorage?.setItem(KEY, text);
  } catch {
    /* private mode: the other tabs are in My designs, not in the row */
  }
}
/** The window is closing or reloading. */
export const leaveTabs = saveTabs;

/** False until the row from before a reload has been read, so it is not written over. */
let restored = false;

/** The row of an earlier window or of this one before its reload; read it before any tab changes. */
export function savedTabs(session: string): Saved | null {
  const spaces = (x: unknown): WorkspaceId[] => (Array.isArray(x) ? (['cookie', 'editor', 'splitter'] as const).filter((s) => x.includes(s)) : []);
  for (const where of ['sessionStorage', 'localStorage'] as const) {
    try {
      const s = JSON.parse(globalThis[where]?.getItem(KEY) ?? 'null') as Saved | null;
      if (s?.session !== session || !Array.isArray(s.tabs)) continue;
      const tabs = s.tabs.map((t) => ({ id: typeof t?.id === 'string' ? t.id : null, name: String(t?.name ?? '').slice(0, 200), spaces: spaces(t?.spaces) }));
      return { session, active: Number(s.active), tabs, last: s.last && typeof s.last === 'object' ? s.last : {} };
    } catch {
      /* unreadable: as if there were none */
    }
  }
  return null;
}

/**
 * Bring the other tabs of a saved row back, each read from My designs when it is shown. The design
 * that was on screen is the one that is open now.
 */
export async function restoreTabs(saved: Saved | null): Promise<void> {
  try {
    await bringBack(saved);
  } finally {
    restored = true;
    saveTabs();
  }
}

async function bringBack(saved: Saved | null): Promise<void> {
  if (!saved || saved.tabs.length < 1) return;
  let cards: Map<string, string>;
  try {
    cards = new Map((await designs.list()).map((c) => [c.id, c.name]));
  } catch {
    return; // My designs cannot be read; it says so itself where it is used
  }
  const { tabs, active } = useTabs.getState(), now = activeTab();
  if (tabs.length > 1) return;
  const keys: (number | null)[] = [];
  const row = saved.tabs.flatMap((t, i): DocTab[] => {
    if (i === saved.active) {
      keys.push(active);
      return [{ ...now, spaces: [...new Set([...t.spaces, here()])] }];
    }
    if (!t.id || !cards.has(t.id) || !t.spaces.length || tabOfDesign(t.id) !== null) return keys.push(null), [];
    const key = ++lastKey;
    parked.set(key, { designId: t.id });
    keys.push(key);
    return [{ key, name: cards.get(t.id)!, empty: false, spaces: t.spaces }];
  });
  if (!row.some((t) => t.key === active)) row.push(now);
  const last = Object.fromEntries(Object.entries(saved.last).flatMap(([s, i]) => (typeof i === 'number' && keys[i] ? [[s, keys[i]]] : [])));
  useTabs.setState({ tabs: row, last: { ...last, [here()]: active } });
}

