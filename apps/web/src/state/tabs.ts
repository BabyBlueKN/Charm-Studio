/**
 * Open designs, as tabs under the workspaces (owner, 2026-12-16; W-61). One design is on screen; the
 * others are set aside with their undo steps, selection, file and view, so going back to one goes on
 * where it was. Every design that is set aside is also kept in My designs, which is where the tabs
 * come back from after a reload.
 *
 * A tab belongs to one or more workspaces: "Show all tools" shows the same design in the 3D Editor too.
 */
import { create } from 'zustand';
import { newId } from '@charm-studio/core';
import { commands, DocumentStore, type NodeId, type ParkedDocument, type Project } from '@charm-studio/document';
import { after, tick, type DesignCard, type KeptLink, type RecoveryInfo } from '@charm-studio/persistence';
import type { CameraView } from '@charm-studio/render';
import { goOnPlacing, placingNow } from '../printing/printing';
import { fitWhenReady, renameProject, setRenderMode } from './actions';
import { textOf } from './longTexts';
import { docStore, markSaved, storage, toast, useApp, viewportRef } from './app';
import { cancelCarry } from './carry';
import { allKept, designName, designs, inTurn, keepBeforeLeaving, keepDesign, keepState, keptState, openDesignId, openedDesign, outside, readDesign, resumeKept, tellOlder, type KeptState } from './designs';
import { bringDrawingBack, clearOldDrawings, forgetDrawings, hasDrawing, isStored, readDrawings, storedAs, useDrawings } from './drawings';
import { emptyDesign } from './lastPrinter';
import { closePages } from './pages';
import { isJoined, modeOf, sameTab, setAppTab, useUiMode, workspaceOf, type AppTab, type WorkspaceId } from './uiMode';
import { withDetails } from './wording';
import { setPrefs, useWorkspace } from './workspace';

export interface DocTab { key: number; name: string; empty: boolean; spaces: WorkspaceId[] }
/** A tab that is set aside: in memory, or (after a reload) only as its entry in My designs, or with nothing but a drawing. */
interface Parked {
  doc: ParkedDocument;
  kept: KeptState;
  selection: NodeId[];
  side: ReturnType<typeof useApp.getState>['side'];
  fileName: string | null;
  file: FileSystemFileHandleLike | null;
  dirty: boolean;
  camera: CameraView | null;
  /** Parts that were just added and have no place yet get one when this is shown again. */
  placing: ReturnType<typeof placingNow>;
}
const parked = new Map<number, Parked | { designId: string | null }>();

let lastKey = 1;
/** `last`: the tab each workspace showed last. */
export const useTabs = create<{ tabs: DocTab[]; active: number; last: Partial<Record<WorkspaceId, number>> }>(() => ({
  tabs: [{ key: 1, name: designName(docStore.project), empty: true, spaces: [here()] }], active: 1, last: { [here()]: 1 },
}));
function here(): WorkspaceId { return workspaceOf(useUiMode.getState().tab); }
const activeTab = () => useTabs.getState().tabs.find((t) => t.key === useTabs.getState().active)!;
export const tabsIn = (tabs: readonly DocTab[], space: WorkspaceId) => tabs.filter((t) => t.spaces.includes(space));
/** What the person sees as one row: the 3D Editor has one for all its tiles, and with one tab for everything (`joined.ts`) there is only one. */
const sameRow = (a: WorkspaceId, b: WorkspaceId): boolean => isJoined() || sameTab(a, b);
export const rowOfTabs = (tabs: readonly DocTab[], space: WorkspaceId) => tabs.filter((t) => t.spaces.some((s) => sameRow(s, space)));

docStore.subscribe((p) => {
  const { tabs, active } = useTabs.getState(), name = designName(p), empty = p.rootIds.length === 0;
  if (tabs.some((t) => t.key === active && (t.name !== name || t.empty !== empty))) useTabs.setState({ tabs: tabs.map((t) => (t.key === active ? { ...t, name, empty } : t)) });
});
useTabs.subscribe(({ active }) => {
  if (useDrawings.getState().tab !== active) useDrawings.setState({ tab: active });
  saveTabs();
});
// The row of tabs names what is stored of their drawings.
useDrawings.subscribe((s, before) => { if (s.of !== before.of) saveTabs(); });
/** Nothing in it: no design, and no drawing that was begun. */
const vacant = (t: DocTab) => t.empty && !hasDrawing(t.key);

// ---------------------------------------------------------------- the file a design was saved to

/**
 * Bound to the document's load epoch (not its project id, which copies of a file share): replacing the
 * document invalidates it, so Save can never write one design over another one's file.
 */
let file: { handle: FileSystemFileHandleLike; epoch: number } | null = null;
export const linkedFile = (): FileSystemFileHandleLike | null => (file?.epoch === docStore.loadEpoch ? file.handle : null);
export const linkFile = (handle: FileSystemFileHandleLike | null): void => { file = handle && { handle, epoch: docStore.loadEpoch }; };

/** The file of the design in a tab, while that design is still in it. */
export function fileOfTab(key: number, projectId: string): FileSystemFileHandleLike | null {
  if (key === useTabs.getState().active) return docStore.project.id === projectId ? linkedFile() : null;
  const p = parked.get(key);
  return p && !('designId' in p) && p.doc.project.id === projectId ? p.file : null;
}

export const sameFile = async (a: FileSystemFileHandleLike, b: FileSystemFileHandleLike): Promise<boolean> => a === b || !!(await a.isSameEntry?.(b).catch(() => false));
/** Another open design and its file. `letGo`: it has none any more. `putBack`: writes it into its file again; false when that fails, and then it has none any more either. */
interface TheirFile { name: string; letGo: () => void; putBack: () => Promise<boolean> }
/** The other open design whose file this is, if any (never the one of tab `key`). */
export async function whoseFile(handle: FileSystemFileHandleLike, key: number): Promise<TheirFile | null> {
  const { tabs, active } = useTabs.getState(), its = file, same = (other: FileSystemFileHandleLike): Promise<boolean> => sameFile(handle, other);
  const found = (theirs: FileSystemFileHandleLike, p: Project): TheirFile => ({ name: designName(p), letGo: () => noFile(theirs), putBack: () => putBack(theirs, handle, p) });
  if (key !== active && its?.epoch === docStore.loadEpoch && await same(its.handle)) return found(its.handle, docStore.project);
  for (const t of tabs) {
    const p = t.key === key ? undefined : parked.get(t.key);
    if (p && !('designId' in p) && p.file) { const { file: theirs, doc } = p; if (await same(theirs)) return found(theirs, doc.project); }
  }
  return null;
}
/** Chrome empties a file as soon as it is chosen in the Save window. The design it belongs to is written into it again, as it is now, also when its tab was closed meanwhile (`last`). */
async function putBack(theirs: FileSystemFileHandleLike, chosen: FileSystemFileHandleLike, last: Project): Promise<boolean> {
  const key = file?.handle === theirs && linkedFile() ? useTabs.getState().active : [...parked].find(([, p]) => !('designId' in p) && p.file === theirs)?.[0], p = key === undefined ? undefined : parked.get(key);
  const now = key === undefined ? last : p && !('designId' in p) ? p.doc.project : docStore.project;
  // The one that was just chosen may be written for sure; the other may have to be asked for.
  for (const handle of [chosen, theirs]) {
    try {
      const text = await textOf(now), w = await handle.createWritable();
      await w.write(new Blob([text], { type: 'application/json' }));
      await w.close();
      if (key !== undefined) savedInTab(key, now, null, theirs.name);
      return true;
    } catch { /* the other one, or it is told */ }
  }
  noFile(theirs);
  return false;
}
/** Its own file was chosen again and is empty: the design is not saved any more, and keeps the file. */
export function notSavedInTab(key: number, project: Project): void {
  const p = parked.get(key);
  if (key === useTabs.getState().active) { if (docStore.project.id === project.id) markSaved(-1); } else if (p && !('designId' in p) && p.doc.project.id === project.id) p.dirty = true;
}
/** Another design is in this file now: whichever tab had it has no file any more, wherever that tab is by now. */
function noFile(handle: FileSystemFileHandleLike): void {
  if (file?.handle === handle) {
    const shown = linkedFile() === handle;
    linkFile(null);
    if (shown) { markSaved(-1); useApp.setState({ fileName: null }); }
  }
  for (const p of parked.values()) if (!('designId' in p) && p.file === handle) { p.file = null; p.fileName = null; p.dirty = true; }
}

/** A design was written to a file after its tab was left (and perhaps shown again). */
export function savedInTab(key: number, project: Project, handle: FileSystemFileHandleLike | null, fileName: string): void {
  if (key === useTabs.getState().active) {
    if (docStore.project.id !== project.id) return;
    if (handle) linkFile(handle);
    useApp.setState({ fileName });
    if (docStore.project === project) markSaved(docStore.revision);
    return;
  }
  const p = parked.get(key);
  if (!p || 'designId' in p || p.doc.project.id !== project.id) return;
  if (handle) p.file = handle;
  p.fileName = fileName;
  if (p.doc.project === project) p.dirty = false;
}

// ---------------------------------------------------------------- setting aside and going back

/** Counts every wish to see another design, so one that took long to read is not shown over a later one. */
let opening = 0;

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
    // Nor is a copied browser tab.
    const copied = !!kept.link?.copy && kept.safe === doc.project;
    if (!kept.link || kept.link.copy) kept.safe = null;
    void keepState(kept, doc.project, copied && 'aside').then(saveTabs);
  }
  parked.set(active, { doc, kept, selection, side, fileName, file: linkedFile(), dirty, camera: viewportRef.current?.cameraView() ?? null, placing: placingNow() });
}

const show = (key: number) => useTabs.setState((s) => ({ active: key, last: { ...s.last, [here()]: key } }));

/**
 * A place for a design that is about to be opened: the tab on screen when it is empty, else a new one
 * beside it. Load the design right after, in the same step.
 */
export function roomForDesign(): void {
  opening++;
  letGo();
  const { tabs, active } = useTabs.getState();
  if (docStore.project.rootIds.length === 0 && !hasDrawing(active)) return linkFile(null);
  // Set aside with its file: going back to it and saving writes the same one again.
  park();
  linkFile(null);
  const key = ++lastKey, at = tabs.findIndex((t) => t.key === active) + 1;
  useTabs.setState({ tabs: [...tabs.slice(0, at), { key, name: '', empty: true, spaces: [here()] }, ...tabs.slice(at)] });
  show(key);
}

/** Show a tab. One that is only in My designs is read first; it goes away when it is not there any more. */
export async function showTab(key: number, { beforeShow, restoreView = () => true }: { beforeShow?: (() => void) | undefined; restoreView?: () => boolean } = {}): Promise<void> {
  const mine = ++opening;
  if (key === useTabs.getState().active) return beforeShow?.();
  const p = parked.get(key);
  if (!p) return;
  if (!('designId' in p) || !p.designId) beforeShow?.();
  if (!('designId' in p)) return resume(key, p, restoreView);
  if (!p.designId) {
    park();
    parked.delete(key);
    show(key);
    linkFile(null);
    loadEmpty();
    return bringDrawingBack();
  }
  try {
    const d = await readDesign(p.designId);
    if (mine !== opening || parked.get(key) !== p) return;
    if (!d) {
      drop(key);
      return void toast('This design was deleted from My designs.', 'info');
    }
    beforeShow?.();
    park();
    parked.delete(key);
    show(key);
    docStore.load(withOwnId(d.project));
    openedDesign(d.link, true);
    if (d.older) tellOlder(p.designId, d.older);
    saveTabs();
    useApp.setState({ selection: [], fileName: null });
    bringDrawingBack();
    await fitWhenReady(restoreView);
  } catch (e) {
    toast(withDetails('This design did not open.', e), 'error', 8000);
  }
}

function resume(key: number, p: Parked, restoreView: () => boolean): void {
  park();
  parked.delete(key);
  show(key);
  docStore.resume(p.doc);
  goOnPlacing(p.placing);
  resumeKept(p.kept);
  // Written when the tab changed too, but then this design was not there yet.
  saveTabs();
  linkFile(p.file);
  if (p.dirty) markSaved(-1);
  // What was on screen is this tab's design now: a reload must not bring the other one back here.
  if (p.doc.project.rootIds.length === 0) clearWhenKept();
  const { rightOpen } = useWorkspace.getState();
  useApp.setState({ side: p.side, selection: p.selection, fileName: p.fileName });
  // Choosing a part opens its properties; coming back to a chosen one does not.
  if (!rightOpen) setPrefs({ rightOpen });
  if (p.camera && restoreView()) viewportRef.current?.setCameraView(p.camera);
  bringDrawingBack();
}

/** Take a tab that is set aside out of the list. */
function drop(key: number): void {
  parked.delete(key);
  forgetDrawings(key);
  useTabs.setState((s) => ({ tabs: s.tabs.filter((t) => t.key !== key) }));
}

/**
 * Close a tab. Its design stays in My designs; only when it could not be kept there is the user asked.
 * A design that is open in another workspace as well only leaves this one.
 */
export async function closeTab(key: number): Promise<void> {
  if (closing.has(key)) return;
  closing.add(key);
  try {
    await close(key);
  } finally {
    closing.delete(key);
  }
}
/** The tabs being closed: keeping a design can take a moment, and a second press then must not ask a second time. */
const closing = new Set<number>();

async function close(key: number): Promise<void> {
  const space = here(), tab = useTabs.getState().tabs.find((t) => t.key === key);
  if (!tab) return;
  const stays = tab.spaces.some((s) => !sameRow(s, space));
  if (!stays) {
    if (hasDrawing(key) && !confirm(`Close “${tab.empty ? 'New design' : tab.name}”? A drawing in it is not finished, and it will be lost.`)) return;
    const p = parked.get(key);
    const safe = key === useTabs.getState().active ? await keepBeforeLeaving() : !p || 'designId' in p || (await keepState(p.kept, p.doc.project, true));
    if (!safe && !confirm(`Close “${tab.name}”? It could not be kept in My designs, so it will be lost. Save it as a file first to keep it.`)) return;
  }
  const now = useTabs.getState();
  if (!now.tabs.some((t) => t.key === key)) return;
  if (key === now.active) {
    // An open page is about this design.
    closePages();
    const row = rowOfTabs(now.tabs, space), at = row.findIndex((t) => t.key === key), next = row[at + 1] ?? row[at - 1];
    if (next) await showTab(next.key);
    else if (stays) {
      park();
      const fresh = ++lastKey;
      useTabs.setState((s) => ({ tabs: [...s.tabs, { key: fresh, name: '', empty: true, spaces: [space] }] }));
      show(fresh);
      loadEmpty();
    } else {
      letGo();
      forgetDrawings(key);
      linkFile(null);
      loadEmpty();
      return;
    }
    // The next one could not be shown.
    if (useTabs.getState().active === key) return;
  }
  if (stays) useTabs.setState((s) => ({ tabs: s.tabs.map((t) => (t.key === key ? { ...t, spaces: t.spaces.filter((x) => !sameTab(x, space)) } : t)) }));
  else drop(key);
}

/** Nothing is on screen: the snapshot goes, once the design that was there is in My designs. */
export function clearWhenKept(): void {
  const epoch = docStore.loadEpoch;
  void allKept().then(() => { if (docStore.loadEpoch === epoch && docStore.project.rootIds.length === 0) return storage.clearAutosave(true); }).catch(() => undefined);
}

/** An empty design in the tab on screen. */
export function loadEmpty(project: Project = emptyDesign()): void {
  docStore.load(project);
  clearWhenKept();
  useApp.setState({ selection: [], fileName: null });
}

/** Designs of tabs that are set aside whose last state is not in My designs (yet). */
export const unkept = (): { project: Project; link: KeptLink | null }[] => [...parked.values()].flatMap((p) => ('designId' in p || !p.doc.project.rootIds.length || p.kept.safe === p.doc.project ? [] : [{ project: p.doc.project, link: p.kept.link }]));

/** The steps for Undo and Redo of a tab, also while it is set aside. */
export const stepsOfTab = (key: number): Pick<ParkedDocument, 'undo' | 'redo'> | null => { const p = parked.get(key); return key === useTabs.getState().active ? docStore.steps() : p && !('designId' in p) ? p.doc : null; };
/** The design of a tab with its steps, as it can be put back. */
export const docOfTab = (key: number): ParkedDocument | null => { const p = parked.get(key); return key === useTabs.getState().active ? docStore.park() : p && !('designId' in p) ? p.doc : null; };
/** The designs of all tabs that are in memory. */
export const openProjects = (): Project[] => [docStore.project, ...[...parked.values()].flatMap((p) => ('designId' in p ? [] : [p.doc.project]))];

/**
 * Another state of the same design is open here, or waits to be brought back: this one gets an id of its own. What there is no room for in the
 * database is stored by window and project, so under one id the later written of the two would take the place of the other.
 */
export const withOwnId = (p: Project): Project => ([...openProjects(), useApp.getState().recovery?.project].some((o) => o?.id === p.id && o.rootIds.length) || storage.hasLeft(p.id) ? { ...p, id: newId() } : p);

/** The open tab that has this design of My designs. */
export function tabOfDesign(id: string): number | null {
  if (openDesignId() === id) return useTabs.getState().active;
  for (const [key, p] of parked) if (('designId' in p ? p.designId : p.kept.link?.id) === id) return key;
  return null;
}

/** The open tab that has this project. After a reload the others are only names of My designs: those called `name` are looked into. */
export async function tabOfProject(id: string, name: string): Promise<number | null> {
  if (docStore.project.id === id) return useTabs.getState().active;
  for (const [key, p] of parked) if (!('designId' in p) && p.doc.project.id === id) return key;
  for (const [key, p] of [...parked]) if ('designId' in p && p.designId && useTabs.getState().tabs.some((t) => t.key === key && t.name === name)) {
    if ((await readDesign(p.designId).catch(() => null))?.project.id === id) return key;
  }
  return null;
}

/** The entry of an open design became another one, with another name (`sharedDesigns.ts`): its tab goes on with that. */
export function movedApart(was: KeptLink, moved: KeptLink, name: string): void {
  const same = (l: KeptLink | null | undefined) => l?.id === was.id && l.version === was.version;
  if (openDesignId() === was.id && same(keptState().link)) {
    const link = (keptState().link = { ...moved, step: keptState().link?.step });
    // Not a step of the person's own, so not one to undo.
    docStore.transact('Rename project', (d) => { d.name = name; }, { untracked: true });
    void storage.setKept(link, docStore.project.id);
  }
  for (const [key, p] of parked) {
    if ('designId' in p) {
      if (p.designId === was.id) parked.set(key, { designId: moved.id });
    } else if (same(p.kept.link)) {
      const safe = p.kept.safe === p.doc.project;
      p.doc = { ...p.doc, project: { ...p.doc.project, name } };
      p.kept.link = { ...moved, step: p.kept.link?.step };
      if (safe) p.kept.safe = p.doc.project;
    } else continue;
    useTabs.setState((s) => ({ tabs: s.tabs.map((t) => (t.key === key ? { ...t, name } : t)) }));
  }
  saveTabs();
}

/** Another name for a design of My designs, also while it is open: then it is a step of that design, which its own Undo takes back. False when it was not done; that is told here. */
export async function renameDesign(c: Pick<DesignCard, 'id' | 'about' | 'picture'>, to: string): Promise<boolean> {
  const name = to.trim().slice(0, 120);
  if (!name) return false;
  const before = tabOfDesign(c.id), entry = before === null ? undefined : parked.get(before);
  const d = before === null || (entry && 'designId' in entry) ? await readDesign(c.id) : null;
  // The tab may have opened or moved to the background while the design was read.
  const key = tabOfDesign(c.id), p = key === null ? undefined : parked.get(key);
  if (key !== null && key === useTabs.getState().active) { renameProject(name); return keepDesign(); }
  const shown = () => useTabs.setState((s) => ({ tabs: s.tabs.map((t) => (t.key === key ? { ...t, name } : t)) }));
  if (p && !('designId' in p)) {
    const aside = new DocumentStore(p.doc.project);
    aside.resume(p.doc);
    commands.setProjectName(aside, name);
    p.doc = aside.park();
    p.dirty = true;
    shown();
    return keepState(p.kept, p.doc.project);
  }
  if (!d) return false;
  // Not on top of a newer one that cannot be read now.
  if (d.older) { tellOlder(c.id, d.older); return false; }
  await inTurn(() => designs.keep({ ...d.project, name }, { name, about: c.about, picture: c.picture }, d.link));
  outside.kept();
  if (key !== null) shown();
  return true;
}

/** Show the open tab of a design of My designs, in this workspace. False when no tab has it. */
export async function showDesign(id: string, beforeShow: () => void): Promise<boolean> {
  const key = tabOfDesign(id);
  if (key === null) return false;
  await showTab(key, { beforeShow });
  if (useTabs.getState().active === key) addSpace(key, here());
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
  if (target?.key === now.key) {
    opening++;
    addSpace(now.key, space);
    return bringDrawingBack();
  }
  // A drawing without a design stays where it was begun.
  if (now.empty && !vacant(now) && !target) {
    opening++;
    park();
    const key = ++lastKey;
    useTabs.setState((s) => ({ tabs: [...s.tabs, { key, name: '', empty: true, spaces: [space] }] }));
    show(key);
    linkFile(null);
    return loadEmpty();
  }
  if (target && (!vacant(target) || now.empty)) {
    const mine = opening + 1;
    // One that cannot be read any more is gone from the row: the design on screen takes its place.
    return void showTab(target.key).then(() => { if (opening === mine) addSpace(useTabs.getState().active, space); });
  }
  opening++;
  if (target && target.key !== now.key) {
    const p = parked.get(target.key);
    if (target.spaces.length > 1) useTabs.setState((s) => ({ tabs: s.tabs.map((t) => (t.key === target.key ? { ...t, spaces: t.spaces.filter((x) => x !== space) } : t)) }));
    // What was in an emptied one can still come back with Undo or Redo, so that one stays.
    else if (!p || 'designId' in p || !(p.doc.undo.length || p.doc.redo.length)) drop(target.key);
  }
  // An empty tab moves: it holds nothing that two workspaces could share.
  if (now.empty) useTabs.setState((s) => ({ tabs: s.tabs.map((t) => (t.key === now.key ? { ...t, spaces: [space] } : t)), last: { ...s.last, [space]: now.key } }));
  else addSpace(now.key, space);
}

/** Go to a workspace that shares nothing with the one before, except a design that was opened in both. */
export const ownWorkspace = (space: WorkspaceId): void => (activeTab().spaces.includes(space) ? enterWorkspace(space) : ownTab(space));

/** The design on screen belongs to this workspace alone: a 3D model has a tab of its own in the other one. */
export const onlyIn = (space: WorkspaceId): void => useTabs.setState((s) => ({ tabs: s.tabs.map((t) => (t.key === s.active ? { ...t, spaces: [space] } : t)), last: { ...s.last, [space]: s.active } }));
/** Under a 3D model that is shown in this workspace: a design of its own, an empty one when it has none. The one on screen is set aside with its steps. */
export function ownTab(space: WorkspaceId): void {
  const { tabs, last } = useTabs.getState(), row = tabsIn(tabs, space);
  if (row.some((t) => t.key === useTabs.getState().active)) return;
  const target = row.find((t) => t.key === last[space]) ?? row.at(-1);
  if (target) return void showTab(target.key);
  opening++;
  park();
  const key = ++lastKey;
  useTabs.setState((s) => ({ tabs: [...s.tabs, { key, name: '', empty: true, spaces: [space] }] }));
  show(key);
  linkFile(null);
  loadEmpty();
}

/** Show the design on screen in another workspace as well. An open page stays, with that workspace's choices. */
export function openIn(space: WorkspaceId): void {
  addSpace(useTabs.getState().active, space);
  goToPlace(space);
}

/** Show a place of the app, and end what it has no controls to end. */
export function goToPlace(tab: AppTab): void {
  if (modeOf(tab) === 'simple') {
    useApp.setState({ tool: 'select', detailOpen: false });
    if (useApp.getState().renderMode === 'photoreal') setRenderMode('quality');
  }
  // The Add panel lies over the view; only the 3D Editor can keep it open, pinned.
  if (!useWorkspace.getState().addPinned) useWorkspace.setState({ addOpen: false });
  setAppTab(tab);
}
export const showAllTools = (): void => openIn('editor');

// ---------------------------------------------------------------- after a reload

const KEY = 'charm-studio:tabs';
export interface Saved { session: string; /** When it was written: time, and in the row of this window's steps. */ at?: string; tick?: number; active: number; tabs: { id: string | null; name: string; spaces: WorkspaceId[]; /** Nothing was in it, whatever My designs has from before. */ empty?: boolean; /** Under this name its drawings are stored (`drawings.ts`). */ draw?: string }[]; last: Partial<Record<WorkspaceId, number>>; /** There was no room for the row itself. */ noRoom?: boolean }

export function saveTabs(): void {
  if (!restored) return;
  const { tabs, active, last } = useTabs.getState();
  const entry = (t: DocTab) => { const p = parked.get(t.key); return t.key === active ? openDesignId() : p ? ('designId' in p ? p.designId : p.kept.link?.id ?? null) : null; };
  const row = tabs.map((t) => ({ t, id: entry(t), draw: storedAs(t.key) })).filter(({ t, id, draw }) => id || draw || t.key === active);
  const at = (key: number | undefined) => row.findIndex(({ t }) => t.key === key);
  const text = JSON.stringify({
    session: storage.sessionId, at: new Date().toISOString(), tick: tick(), active: at(active), tabs: row.map(({ t, id, draw }) => ({ id, name: t.name, spaces: t.spaces, ...(t.empty ? { empty: true } : {}), ...(draw ? { draw } : {}) })),
    last: Object.fromEntries(Object.entries(last).flatMap(([s, key]) => (at(key) < 0 ? [] : [[s, at(key)]]))),
  } satisfies Saved);
  try {
    globalThis.sessionStorage?.setItem(KEY, text);
    globalThis.localStorage?.setItem(KEY, text);
  } catch {
    // Private mode, or no room: the other tabs are in My designs, not in the row. An old row would open something else, so this says there is none.
    try {
      if (globalThis.sessionStorage?.getItem(KEY) === text) return;
      globalThis.sessionStorage?.removeItem(KEY);
      globalThis.sessionStorage?.setItem(KEY, JSON.stringify({ session: storage.sessionId, active: -1, tabs: [], last: {}, noRoom: !tabs.find((t) => t.key === active)?.empty } satisfies Saved));
    } catch { /* not even that */ }
  }
}
/** Something was open in the window of this row, and there was no room to note what. */
export const notNoted = (row: Saved | null): boolean => { const t = row?.tabs[row.active]; return !!row?.noRoom || (!!t && !t.id && !t.empty && !t.draw); };
/** The window is closing or reloading. */
export const leaveTabs = saveTabs;

/** False until the row from before a reload has been read, so it is not written over. */
let restored = false;

/** Rows that were read at the start, before this window writes its own over them: for a design that is brought back later. */
const rows = new Map<string, Saved | null>();
/** The row of a window that was closed with nothing but a drawing in it: no design brings that one back. */
export async function rowWithDrawing(): Promise<Saved | null> {
  let session: unknown;
  try {
    session = (JSON.parse(globalThis.localStorage?.getItem(KEY) ?? 'null') as Saved | null)?.session;
  } catch {
    return null;
  }
  if (typeof session !== 'string' || session === storage.sessionId || !(await storage.isClosed(session))) return null;
  const row = savedTabs(session);
  return row?.tabs.some((t) => t.draw) ? row : null;
}
export const rowOf = (session: string): Saved | null => rows.get(session) ?? null;

/** The row of an earlier window or of this one before its reload; read it before any tab changes. */
export function savedTabs(session: string): Saved | null {
  const row = readRow(session);
  // The steps of this window go on from there.
  after(row?.tick);
  rows.set(session, row);
  return row;
}

function readRow(session: string): Saved | null {
  const spaces = (x: unknown): WorkspaceId[] => (Array.isArray(x) ? (['cookie', 'editor', 'splitter'] as const).filter((s) => x.includes(s)) : []);
  for (const where of ['sessionStorage', 'localStorage'] as const) {
    try {
      const s = JSON.parse(globalThis[where]?.getItem(KEY) ?? 'null') as Saved | null;
      if (s?.session !== session || !Array.isArray(s.tabs)) continue;
      const tabs = s.tabs.map((t) => ({ id: typeof t?.id === 'string' ? t.id : null, name: String(t?.name ?? '').slice(0, 200), spaces: spaces(t?.spaces), ...(t?.empty === true ? { empty: true } : {}), ...(typeof t?.draw === 'string' && isStored(t.draw) ? { draw: t.draw } : {}) }));
      return { session, ...(typeof s.at === 'string' ? { at: s.at } : {}), ...(typeof s.tick === 'number' ? { tick: s.tick } : {}), active: Number(s.active), tabs, last: s.last && typeof s.last === 'object' ? s.last : {}, ...(s.noRoom === true ? { noRoom: true } : {}) };
    } catch {
      /* unreadable: as if there were none */
    }
  }
  return null;
}

/** The tabs were written after this snapshot, and with another design on screen than it has, or none. */
export function turnedSince(row: Saved | null, own: RecoveryInfo): boolean {
  const t = row?.tabs[row.active];
  if (!row || !t || (t.id !== null && !t.empty && t.id === own.kept?.id)) return false;
  // One that is not in My designs yet has no id: then it is the one of the snapshot.
  if (!t.id && !t.empty) return false;
  return row.tick !== undefined && own.tick !== undefined ? row.tick > own.tick : (row.at ?? '') > own.savedAt;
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
    clearOldDrawings();
    bringDrawingBack();
  }
}

async function bringBack(saved: Saved | null): Promise<void> {
  if (!saved || saved.tabs.length < 1) return;
  if (useTabs.getState().tabs.length > 1) return;
  // Before My designs is read: a drawing does not depend on it.
  const own = saved.session === storage.sessionId, shown = saved.tabs[saved.active]?.draw;
  if (shown) readDrawings(useTabs.getState().active, shown, own);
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
    const design = t.id && cards.has(t.id) && tabOfDesign(t.id) === null ? t.id : null;
    if (!(design || (!t.id && t.draw)) || !t.spaces.length) return keys.push(null), [];
    const key = ++lastKey;
    parked.set(key, { designId: design });
    keys.push(key);
    if (t.draw) readDrawings(key, t.draw, own);
    return [{ key, name: design ? cards.get(design)! : '', empty: !design, spaces: t.spaces }];
  });
  if (!row.some((t) => t.key === active)) row.push(now);
  const last = Object.fromEntries(Object.entries(saved.last).flatMap(([s, i]) => (typeof i === 'number' && keys[i] ? [[s, keys[i]]] : [])));
  useTabs.setState({ tabs: row, last: { ...last, [here()]: active } });
}

