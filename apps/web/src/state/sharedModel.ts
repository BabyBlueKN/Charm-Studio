/**
 * One 3D model in two tabs: the 3D Splitter keeps its file and its steps, the 3D Editor shows its parts as a design of the same name.
 * Nothing is copied while one works; what changed goes along when one goes to the other tab (docs/design/SHARED_3D_SPACE.md).
 */
import * as Comlink from 'comlink';
import { create } from 'zustand';
import { printingDefaults } from '@charm-studio/defaults';
import type { Mat4, Vec3 } from '@charm-studio/core';
import { knownSize, solidZones, transformToMatrix, triangles, type FilamentSlot, type MeshNode, type Project, type SceneNode, type Skin } from '@charm-studio/document';
import type { CameraView } from '@charm-studio/render';
import { useOwned } from '../printing/ownedFilaments';
import { LinkLibrary } from '@charm-studio/persistence';
import { beforeGoing, calledAs, closeModel, deleteParts, pauseCorrecting, bodiesNow, cuttingPlan, keptId, lookAgain, openAsRead, openChanged, openingNow, openKeptModel, openSteps, openWith, readKeptModel, nameFromCut, reshape, shapeAsBefore, showModel, sourceNow, stepOver, stepsNow, useModel, withSizes, type Sized } from '../split/model';
import { useSide } from '../split/side';
import { filamentsNow, paintFile } from '../split/inkChoice';
import { readPaint, type Paint } from '../split/handPaint';
import { isPose } from '../split/pose';
import { deletedOf, readRecipe, stampOf, type Recipe } from '../split/recipe';
import { fitWhenReady } from './actions';
import { docStore, kernel, toast, useApp, viewportRef } from './app';
import { openedDesign } from './designs';
import { handPlaced } from './placement';
import { changeOf, colourOf, isExact, knownMark, paintedColours, placesOf, rememberOriginals, sentOf, short, untouched, type Change, type Sent } from './sameShape';
import type { Given, SharedApi } from './shared.worker';
import { takeOver, takesOf, type Takes } from './ownSettings';
import { backTo, sizesNow, stepsAhead, stepTime, type Line } from './stepsAhead';
import { closeTab, docOfTab, onlyIn, openProjects, ownTab, ownWorkspace, roomForDesign, showTab, stepsOfTab, tabOfProject, useTabs } from './tabs';
import { placeNow, useUiMode } from './uiMode';
import { withDetails } from './wording';

/** What is shared, said while it takes a moment; and the question when a split would be lost. `cut`: the model has steps; else only its size was changed. */
/** `links`: counts what is new about which design shows which model. */
export const useShared = create<{ links: number; busy: string | null; ask: { name: string; parts: number; cut: boolean; /** Hidden parts that come along. */ hidden: number; answer: (use: boolean) => void } | null }>(() => ({ links: 0, busy: null, ask: null }));

/** What both sides had when one went from one to the other: a few letters and numbers, no triangles and no pictures. */
interface Both {
  /** Which file its model was made from, and its place in Your 3D models: steps are only ever made again on that file. */
  source: string; model: string | null;
  /** The steps of the 3D Splitter (`stampOf`). */
  stamp: string;
  /** The same for its size alone, without any cut. */
  size: string;
  sent: Sent[];
  /** The parts of a split. */
  parts: boolean;
  /** Which filaments it was painted with, in a few letters (`paintMark`). Missing for one written down before there were any. */
  paint?: string;
  /** The steps themselves, until the page closes: for when Undo in the 3D Editor brings the parts of then back. */
  steps?: Recipe;
  /** The sizes it had before its first cut, for Undo; as long as the steps. */
  sizes?: Sized[];
  /** With the steps that were taken back when its model made way for an earlier one: Redo brings them back too. */
  later?: Line;
  /** When both had this first, counted in steps (`stepTime`): its steps are not newer than that, also when they are opened again. */
  made?: number;
}
const sizeOf = ({ paint: _, ...steps }: Recipe): string => stampOf({ ...steps, cuts: [] });
const paintMark = ({ paint }: Pick<Recipe, 'paint'>): string => short(JSON.stringify(readPaint(paint)));
interface Link extends Both {
  /** Loose pegs made for the model, absent from the design file. */
  loose?: boolean;
  /** Filaments that hand-overs brought into the design, by their ids, each as it was then (`slotMark`): they go again once nothing uses them. */
  brought?: Record<string, string>;
  /** The design in the 3D Editor. */
  project: string; tab: number | null;
  /** Which opening of the model in the 3D Splitter. */
  opening: number | null;
  /** What both had before that, the last first. */
  earlier: Both[];
  /** The design as it was when the split was kept as it is: not asked again for that one. */
  left?: WeakRef<Project>;
  /** The design that the model came from when it got this one of its own beside it, such as after a cut of a model with a shape on it; and the last step of that one then. Undo goes on there. */
  from?: { project: string; step: WeakRef<object> | null };
}
const MOST = 20, EARLIER = 20;
/** Those of this window. */
let links: Link[] = [];
/** Written down for after a reload, and for the other windows. */
const library = new LinkLibrary(undefined, MOST);
/** Which `rev` of each this window has read or written last: with another one than is there nothing is written. */
const revs = new Map<string, string>();
type Stored = Pick<Link, 'project' | 'source' | 'model' | 'stamp' | 'size' | 'sent' | 'parts' | 'paint' | 'brought' | 'loose'>;
const isStored = (l: Stored | null): l is Stored => !!l && typeof l === 'object' && [l.project, l.source, l.model, l.stamp, l.size].every((v) => typeof v === 'string') && Array.isArray(l.sent) && l.sent.length > 0 && l.sent.every((x) => typeof x?.id === 'string' && Array.isArray(x.turn) && Array.isArray(x.at) && Array.isArray(x.size) && typeof x.own === 'string');
let writing: Promise<unknown> = Promise.resolve();
/** Those of this window and those written down. What another window wrote since counts, unless this window has that model open: then its own is what is on screen. */
async function known(): Promise<Link[]> {
  await writing;
  const all = await library.all().catch(() => []), out = [...links];
  for (const { project, rev, link } of all) {
    const l = link as Stored | null, mine = links.find((x) => x.project === project);
    if (!isStored(l) || (mine && (revs.get(project) === rev || (mine.opening === openingNow() && useModel.getState().phase !== 'none')))) continue;
    if (mine) { links = links.filter((x) => x !== mine); out.splice(out.indexOf(mine), 1); }
    revs.set(project, rev);
    out.push({ ...l, tab: null, opening: null, earlier: [] });
  }
  return out;
}
/** The tab with the design of the model that is open: to the person the two are one object. */
export const tabOfModel = (): number | null => (useModel.getState().phase === 'none' ? null : links.find((l) => l.opening === openingNow() && l.tab !== null)?.tab ?? null);
/** Closes a design, and the model that belongs to it: to the person they are one. The last tab of a row stays, empty. */
export async function closeWithModel(key: number): Promise<void> {
  const pair = tabOfModel();
  await closeTab(key);
  const { tabs, active } = useTabs.getState();
  if (key === pair && (!tabs.some((t) => t.key === key) || (active === key && !docStore.project.rootIds.length))) await closeModel();
}
/** Closes all entries of the row but this one, each the way it goes alone, so that no model stays behind. `row`: the other designs in it. */
export async function closeOthers(key: number, row: readonly number[]): Promise<void> {
  if (useTabs.getState().active !== key) await showTab(key);
  if (useTabs.getState().active !== key) return;
  const pair = tabOfModel(), open = useModel.getState().phase !== 'none' && pair !== key;
  // An entry of its own, or one with its design: that goes with it.
  for (const o of new Set([...row, ...(open && pair !== null ? [pair] : [])])) await closeWithModel(o);
  if (open && useModel.getState().phase !== 'none') closeModel();
}
/** The parts of the model that is open and of a design, each with its name on both sides. Null when they do not belong together. */
export const partsOnBoth = (project: string): readonly { key: string; id: string }[] | null => links.find((l) => l.parts && l.opening === openingNow() && l.project === project)?.sent ?? null;
/** Whether what is in sight in the design is the parts of one split model and nothing else, also after a reload or an Undo. */
export async function onlySplitParts(p: Project): Promise<boolean> {
  const link = (await known()).find((l) => l.project === p.id), seen = p.rootIds.filter((id) => p.nodes[id]!.visible);
  return !!link && [link, ...link.earlier].some((b) => b.parts && seen.every((id) => b.sent.some((x) => x.id === id)));
}
export async function savedLoosePegs(project: string): Promise<boolean> {
  await writing;
  const link = (await library.all().catch(() => [])).find((row) => row.project === project)?.link as Stored | null;
  return isStored(link) && link.loose === true;
}
function writeDown(link: Link): void {
  const { project, source, model, stamp, size, sent, parts, paint, brought } = link;
  if (!model) return;
  const put: Stored = structuredClone({ project, source, model, stamp, size, sent, parts, ...(link.loose && { loose: true }), ...(paint !== undefined && { paint }), ...(brought && { brought }) });
  // Without room, or in private mode, the two go together until the page closes.
  writing = writing.then(() => library.put(project, put, revs.get(project) ?? null)).then((rev) => { if (rev !== null) revs.set(project, rev); }, () => undefined);
}
function remember(link: Link): void {
  if (link.opening === openingNow()) link.loose = !!useModel.getState().joined?.pegs.length;
  links = [link, ...links.filter((l) => l !== link && l.project !== link.project)].slice(0, MOST);
  useShared.setState((s) => ({ links: s.links + 1 }));
  writeDown(link);
}
/** Steps of a design that a hand-over made, and not the person: Undo goes over them (`oneUndo.ts`). */
export const broughtSteps = new WeakSet<object>();
/** Those among them that are the step of the person all the same, since the model has none for it, such as another size before it is cut (`oneUndo.ts`). */
export const personsSteps = new WeakSet<object>();
/** What of the model such a step took out of the design and what it brought there. */
const shows = new WeakMap<object, { before: string | null; after: string }>();
const stateMark = (b: Pick<Both, 'source' | 'stamp'>): string => `${b.source} ${b.stamp}`;
/** How many steps back or on the design shows the model as `state`, with nothing between but what hand-overs did. 0: nowhere. */
function stepsTo(way: 'undo' | 'redo', state: string): number {
  const all = docStore.steps()[way];
  for (let n = 1; n <= all.length; n++) {
    const step = all[all.length - n]!, x = shows.get(step);
    if (!x || personsSteps.has(step)) return 0;
    if ((way === 'undo' ? x.before : x.after) === state) return n;
  }
  return 0;
}
/** True while a hand-over changes the design. */
export const handingOver = { now: false };
/** Whether what was taken back in the model can still be done again: not after a newer step on either side (`oneUndo.ts`). */
export const redoCounts = { now: (): boolean => false };
const bringing = (label: string, change: Parameters<typeof docStore.transact>[1]): void => {
  handingOver.now = true;
  try { if (docStore.transact(label, change)) broughtSteps.add(docStore.historyMark()!); } finally { handingOver.now = false; }
};
export { stepTime };
/** Which design shows the model that is open, in this window. */
export const designOfModel = (): { project: string; tab: number | null } | null => (useModel.getState().phase === 'none' ? null : links.find((l) => l.opening === openingNow()) ?? null);
const lastStep = (l: Link): object | undefined => (l.tab === null ? undefined : stepsOfTab(l.tab)?.undo.at(-1));
/** Still as it was when the other one was made from it. */
const asLeft = (l: Link, from: NonNullable<Link['from']>): boolean => l.project === from.project && l.tab !== null && !!stepsOfTab(l.tab) && lastStep(l) === from.step?.deref();
/** The designs with steps of the same work as the one of the model: for Undo those it came from, for Redo those that came from it. */
export function designsBeside(way: 'undo' | 'redo'): { project: string; tab: number }[] {
  const out: Link[] = [];
  for (let l = links.find((x) => x.opening === openingNow()); l && !out.includes(l); ) {
    out.push(l);
    const { from, project } = l, here = l;
    l = way === 'undo' ? from && links.find((x) => asLeft(x, from)) : links.find((x) => x.from?.project === project && x.tab !== null && asLeft(here, x.from));
  }
  return out.slice(1).map((l) => ({ project: l.project, tab: l.tab! }));
}
/** This design is the one of the model that is open from here on. */
export function pairWith(project: string): void {
  const l = links.find((x) => x.project === project);
  if (!l) return;
  if (l.source === sourceNow()) l.opening = openingNow();
  remember(l);
}
/** What both had, to put back with the design as it was then. */
export function linkedNow(project: string): (() => void) | null {
  const l = links.find((x) => x.project === project);
  return l ? () => remember(l) : null;
}
/** The split was kept beside a design that was changed since: each has steps of its own until one of them is chosen. */
export function keptApart(): boolean {
  const left = links.find((l) => l.opening === openingNow())?.left?.deref();
  return !!left && useModel.getState().phase !== 'none' && openProjects().includes(left);
}
/** A new step on either side ends what could be done again there, also what waits with a state of before. What belongs to other designs stays. */
export function nothingAhead(project: string): void { for (const l of links) if (l.project === project) for (const b of [l, ...l.earlier]) delete b.later; }
/** The design is as it was when its model had other steps, which are not made again in the tile Edit: for Undo and Redo they come back in the others. */
export function cutsWait(way: 'undo' | 'redo'): boolean {
  const p = docStore.project, link = links.find((l) => l.project === p.id);
  if (!link || link.opening !== openingNow()) return false;
  const { base, change } = atThatTime(link, p);
  return base !== link && change === 'none' && (way === 'redo' ? !!base.later : !!base.steps?.cuts.length || !!base.sizes?.length);
}
/** Both are the same from here on. What they had before stays known, for Undo. */
function same(at: Omit<Link, 'earlier' | 'left'>, was: Link | null): void {
  // Going back and on over the same states does not fill the list with them.
  const mark = (b: Both): string => `${stateMark(b)} ${b.paint} ${JSON.stringify(b.sent)}`, me = mark(at), again = was && [was, ...was.earlier].find((b) => b.later && mark(b) === me);
  if (again && !at.later) at = { ...at, later: again.later };
  at = { ...at, made: at.made ?? stepTime.now() };
  remember({ ...at, brought: at.brought ?? was?.brought, from: at.from ?? was?.from, earlier: was ? [{ paint: was.paint, source: was.source, model: was.model, stamp: was.stamp, size: was.size, sent: was.sent, parts: was.parts, steps: was.steps, sizes: was.sizes, later: was.later, made: was.made }, ...was.earlier].filter((b) => mark(b) !== me).slice(0, EARLIER) : [] });
}
// Its place in the list is known once its file is written there, and is another one when another window changed the one it was.
useModel.subscribe((s, was) => {
  if (s.id === was.id || !s.id) return;
  for (const l of links.filter((x) => x.opening === openingNow() && x.model !== s.id)) {
    for (const e of l.earlier) if (e.source === l.source && e.model === l.model) e.model = s.id;
    l.model = s.id;
    writeDown(l);
  }
});
/** What both had when the design looked as it does now: at the last time, or, after Undo, at one before. Else the last time, with what changed since. */
function atThatTime(link: Link, p: Project): { base: Both; change: Change } {
  const all = [link, ...link.earlier];
  let best: { base: Both; change: Change } = { base: link, change: 'other' };
  for (const base of all) {
    const change = changeOf(p, base.sent, base.parts);
    if (change === 'none') {
      // The same state can appear twice. Both share the steps waiting for Redo.
      base.later ??= all.find((b) => b.later && b.stamp === base.stamp && b.source === base.source)?.later;
      return { base, change };
    }
    if (best.change === 'other' && change !== 'other') best = { base, change };
  }
  return best;
}

/** A file opened in the 3D Editor: the 3D Splitter gets the file itself, with its picture and all its colours. */
interface Source { file: File; unit: number; sent: Sent[] }
const files = new Map<string, Source>();
/** `unit`: how many mm one of its numbers is. Only for a file whose triangles are in the design as they are in it. */
export function openedFrom(p: Project, file: File, unit: number): void {
  if (!/\.(glb|obj|stl)$/i.test(file.name)) return;
  files.set(p.id, { file, unit, sent: p.rootIds.map((id) => sentOf(id, p.nodes[id]!, p)) });
  if (files.size > 4) files.delete(files.keys().next().value!);
}

/** A later wish to go ended this one. */
const OVERTAKEN = new Error('Another tab was chosen meanwhile.');
let endWork: (() => void) | null = null;
async function inWorker<T>(job: (api: Comlink.Remote<SharedApi>) => Promise<T>): Promise<T> {
  const worker = new Worker(new URL('./shared.worker.ts', import.meta.url), { type: 'module' });
  try {
    return await Promise.race([job(Comlink.wrap<SharedApi>(worker)), new Promise<never>((_, no) => {
      worker.onerror = () => no(new Error('The browser stopped this, perhaps for lack of memory.'));
      endWork = () => no(OVERTAKEN);
    })]);
  } finally {
    endWork = null;
    worker.terminate();
  }
}
const inTab = (tab: 'editor' | 'splitter'): boolean => placeNow() === tab;
const notBusy = (tab: 'editor' | 'splitter'): Promise<boolean> => new Promise((done) => {
  const look = (): boolean => {
    const s = useModel.getState(), gone = s.phase === 'none' || !inTab(tab);
    if (!gone && (s.phase !== 'open' || s.busy)) return false;
    stops.forEach((f) => f());
    done(!gone);
    return true;
  };
  const stops: (() => void)[] = [];
  if (!look()) stops.push(useModel.subscribe(look), useUiMode.subscribe(look));
});
/** Until the model is not being worked on; a plan that is being cut is one piece of work, also between two of its cuts. False when it was closed, or the person went elsewhere. */
async function modelRests(tab: 'editor' | 'splitter'): Promise<boolean> {
  while (await notBusy(tab)) {
    if (!cuttingPlan()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}
/** Counts each wish to go: only the last one is carried out, after the one before has ended, so that two never work on the same model. */
/** How many hand-overs have not ended. */
let under = 0;
export const onTheWay = (): boolean => under > 0;
let going = 0, last: Promise<void> = Promise.resolve();
/** Done when no model is on its way. */
export const arrived = async (): Promise<void> => { await last; await writing; };
function go(tab: 'editor' | 'splitter', name: string, failed: string, job: (mine: () => boolean) => Promise<void>): Promise<void> {
  const me = ++going, before = last, mine = (): boolean => me === going && inTab(tab);
  endWork?.();
  useShared.getState().ask?.answer(false);
  const wait = setTimeout(() => { if (mine()) useShared.setState({ busy: `Bringing “${name}” here…` }); }, 150);
  under++;
  return (last = (async () => {
    await before;
    try {
      if (mine()) await job(mine);
    } catch (e) {
      if (e === OVERTAKEN) return;
      if (mine()) { if (tab === 'editor') ownWorkspace('editor'); else showModel(); }
      toast(withDetails(failed, e), 'error', 8000);
    } finally {
      under--;
      clearTimeout(wait);
      if (me === going) useShared.setState({ busy: null });
    }
  })());
}

/** Where the camera stands, moved along with the parts. */
const beside = (v: CameraView | null | undefined, sent: Sent | undefined, p: Project, back = false): CameraView | null => {
  const node = p.nodes[sent?.id ?? ''];
  if (!v || !sent || !node) return v ?? null;
  const by = node.transform.position.map((x, k) => (x - sent.at[k]!) * (back ? -1 : 1));
  return { ...v, target: v.target.map((t, k) => t + by[k]!) as unknown as CameraView['target'] };
};
/** A name no open tab has. */
function ownName(name: string): string {
  const taken = new Set(useTabs.getState().tabs.map((t) => t.name)), plain = name.replace(/ \(\d+\)$/, '') || name;
  for (let i = 2; ; i++) if (!taken.has(`${plain} (${i})`)) return `${plain} (${i})`;
}

/** Everything that says what is on both sides now. */
const bothNow = (): readonly unknown[] => {
  const { steps } = stepsNow(), { now, names, name } = useModel.getState();
  return [docStore.project, docStore.project.id, docStore.loadEpoch, useTabs.getState().active, openingNow(), sourceNow(), stampOf(steps), now, names, name];
};
/** What a hand-over may take out of the design: the parts it brought there itself, with how far each was moved since. */
interface Place { base: Both; by: Vec3[]; takes: Takes[] }
/**
 * Null when the design has to stay as it is: something was changed there too, or what went to the 3D Splitter was not only a model but also a
 * shape, a text or a group. 'own' when only what a part has of its own, such as print settings, cannot go over to the new ones.
 */
function placeIn(p: Project, link: Link, keys: readonly string[]): Place | 'own' | null {
  const { base } = atThatTime(link, p), roots = base.sent.map((x) => p.nodes[x.id]);
  if (base.source !== sourceNow() || roots.some((n) => n?.kind !== 'mesh' || !p.rootIds.includes(n.id))) return null;
  const by = untouched(p, base.sent, base.parts) ? placesOf(p, base.sent, keys) : null;
  const { paint } = useModel.getState(), takes = by && takesOf(p, base.sent, keys, !!paint.on);
  // Painted anew since: what was chosen there counts, also where a filament of the same colour was before.
  if (takes && paint.on && base.paint !== paintMark({ paint })) for (const t of takes) t.filaments.clear();
  return by && (takes ? { base, by, takes } : 'own');
}
/** Whether the open model as it is now would come into this design, and not beside it in one of its own. */
export function comesInto(p: Project): boolean {
  const link = links.find((l) => l.opening === openingNow() && l.project === p.id), { steps, waiting } = stepsNow();
  if (!link) return false;
  if (link.stamp === stampOf(steps) && link.source === sourceNow()) return true;
  const place = waiting ? null : placeIn(p, link, useModel.getState().now.parts.map((x) => x.key));
  return place !== null && place !== 'own';
}
const slotMark = (f: FilamentSlot): string => short(JSON.stringify([f.vendor, f.name, f.type, f.productId, f.colourName, f.colourCode, f.hex, f.custom, f.extruder]));
/** Every id and word in it, but the triangles. */
function wordsIn(v: unknown, out = new Set<string>()): Set<string> {
  if (typeof v === 'string') out.add(v);
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (k !== 'positions' && k !== 'indices') { out.add(k); wordsIn(x, out); }
  return out;
}
/** The filaments the design needs with these parts in it. Out go only those that hand-overs brought, that are still as they were, and that nothing in the design names any more. */
function slotsFor(p: Project, nodes: Project['nodes'], list: readonly FilamentSlot[], brought: Readonly<Record<string, string>>): FilamentSlot[] {
  const { filaments: _, ...print } = p.printing, used = wordsIn([nodes, print]), had = new Set(p.printing.filaments.map((f) => f.id));
  // What has no filament of its own prints with the first one.
  const first = Object.values(nodes).some((n) => !n.filamentId || (n.kind === 'mesh' && n.paint?.colours.some((c) => !c.filamentId)));
  return list.filter((f, i) => used.has(f.id) || (first && i === 0) || (had.has(f.id) && brought[f.id] !== slotMark(f)));
}
/** So many of them are remembered, the newest: Undo can bring an old one back. */
const BROUGHT = 400;

/**
 * The one place where parts from the 3D Splitter come into a design. `then`: what was on both sides when their making began. Only when
 * that is all still so do they replace the ones before (`place`); else they get a design of their own, and the one there stays. `brought`: the
 * filaments that hand-overs have brought there by now. `full`: there was no room for more filaments.
 */
function bringIn(made: { project: Project; ids: string[] }, then: readonly unknown[], place: Place | null, brought: Readonly<Record<string, string>> = {}): { into: boolean; full: boolean; brought: Record<string, string> } {
  const { project, ids } = made, now = bothNow(), into = then.every((v, i) => v === now[i]) ? place : null, p = docStore.project;
  const beside = (full: boolean): ReturnType<typeof bringIn> => {
    // Only what its own parts have.
    const own = wordsIn(ids.map((x) => project.nodes[x]));
    project.printing.filaments = project.printing.filaments.filter((f) => own.has(f.id));
    roomForDesign();
    docStore.load(project);
    openedDesign(null, false);
    useApp.setState({ selection: [], fileName: null });
    return { into: false, full, brought: Object.fromEntries(project.printing.filaments.map((f) => [f.id, slotMark(f)])) };
  };
  if (!into) return beside(false);
  const gone = new Set(into.base.sent.map((x) => x.id));
  ids.forEach((x, i) => {
    const n = project.nodes[x] as MeshNode;
    n.transform.position = n.transform.position.map((v, k) => v + into.by[i]![k]!) as typeof n.transform.position;
    takeOver(n, into.takes[i]!);
    handPlaced.add(x); // the parts of a split touch each other: not laid apart as parts just added are
  });
  const nodes = { ...Object.fromEntries(Object.entries(p.nodes).filter(([x]) => !gone.has(x))), ...Object.fromEntries(ids.map((x) => [x, project.nodes[x]!])) }, filaments = slotsFor(p, nodes, project.printing.filaments, brought);
  if (filaments.length > printingDefaults.maxFilaments) return beside(true);
  bringing('Show the model as it is in the other tiles', (d) => {
    for (const x of gone) delete d.nodes[x];
    d.rootIds = [...d.rootIds.filter((x) => !gone.has(x)), ...ids];
    for (const x of ids) d.nodes[x] = project.nodes[x] as (typeof d.nodes)[string];
    d.printing.filaments = filaments;
  });
  useApp.setState({ selection: [] });
  const added = filaments.filter((f) => !p.printing.filaments.some((g) => g.id === f.id));
  return { into: true, full: false, brought: Object.fromEntries([...Object.entries(brought), ...added.map((f) => [f.id, slotMark(f)] as const)].slice(-BROUGHT)) };
}

/** Take the starting view before even waiting for a previous transfer. */
const cameraNow = () => JSON.stringify(viewportRef.current?.cameraView());
export const toEditor = (seen: CameraView | null): Promise<void> => bringToEditor(seen, cameraNow());
const bringToEditor = (seen: CameraView | null, start: string | undefined): Promise<void> => go('editor', useModel.getState().name, 'The model could not be shown in Edit. It is still in the other tiles.', async (mine) => {
  const unchanged = () => mine() && cameraNow() === start;
  const instead = (): void => { if (mine()) ownWorkspace('editor'); };
  if (!(await modelRests('editor')) || !mine()) return instead();
  // Brush strokes are kept as a step first, and a rebuilt place without an answer goes.
  for (const end of beforeGoing) if (!(await end())) {
    toast('The last brush strokes could not be kept yet, so the model did not come along. They wait in Prepare.', 'warning', 8000);
    return instead();
  }
  if (!(await modelRests('editor')) || !mine()) return instead();
  // Never the uncut model of a plan that is being gone over: the parts are what belongs here.
  pauseCorrecting();
  const s = useModel.getState(), { now } = s, opening = openingNow(), source = sourceNow(), model = await keptId();
  // What is shown goes along, not what waits because it could not be made again.
  const { steps, waiting } = stepsNow(), stamp = stampOf(steps), still = (): boolean => mine() && openingNow() === opening && useModel.getState().now === now;
  if (!still()) return instead();
  let link: Link | null = null;
  const before = links.find((l) => l.opening === opening), left = before?.left?.deref();
  // Not when the two were kept apart: then its steps are not those of this model.
  const cameFrom = (project: string): Pick<Link, 'from'> => (before && before.project !== project && !(left && openProjects().includes(left)) ? { from: { project: before.project, step: lastStep(before) ? new WeakRef(lastStep(before)!) : null } } : {});
  // A design that shows it as it is comes first, then one that can: the others have shapes of their own.
  const rank = (l: Link): number => (l.stamp === stamp && l.source === source ? 0 : l.sent.some(isExact) ? 2 : 1);
  for (const l of (await known()).filter((x) => x.opening === opening || (model !== null && x.model === model)).sort((a, b) => rank(a) - rank(b))) {
    if (!still()) return instead();
    const tab = await tabOfProject(l.project, s.name);
    if (!still()) return instead();
    if (tab === null) continue;
    await showTab(tab, { restoreView: () => !seen && unchanged() });
    if (!still()) return instead();
    if (docStore.project.id !== l.project) continue;
    rememberOriginals(docStore.project, l.sent);
    link = { ...l, tab, opening, model: model ?? l.model };
    break;
  }
  if (!still()) return instead();
  const hasParts = now.parts.length > 1 || deletedOf(now.cuts).length > 0;
  const named = now.parts.map((q) => ({ key: q.key, name: calledAs(s, q) })), keys = named.map((n) => n.key);
  if (link && link.stamp === stamp && link.source === source) {
    // Nothing new here but perhaps names. What was done in the 3D Editor since is there as it was left.
    onlyIn('editor');
    // It can stand as before after another height and back: those are steps too.
    if (link.opening === before?.opening) link.sizes = sizesNow();
    if (hasParts && named.length === 1 && link.sent[0]?.key === named[0]!.key) link.parts = true;
    const p = docStore.project, others = link.parts ? link.sent.flatMap((x) => { const to = named.find((n) => n.key === x.key)?.name; return to && to !== x.name && p.nodes[x.id] ? [{ x, to }] : []; }) : [];
    if (others.length) bringing('Names of the parts', (d) => { for (const { x, to } of others) d.nodes[x.id]!.name = to.slice(0, 200); });
    link.sent = link.sent.map((x) => { const to = others.find((o) => o.x === x)?.to; return to ? { ...x, name: to } : x; });
    remember(Object.assign(link, before?.from?.project === link.project ? {} : cameFrom(link.project)));
    const view = beside(seen, link.sent[0], docStore.project);
    if (view && unchanged()) viewportRef.current?.setCameraView(view);
    return;
  }
  // The design may have shown it so before: then it goes there by its own steps. A new one would end what Redo has there.
  if (link && !waiting) {
    const want = stateMark({ source, stamp }), back = stepsTo('undo', want), way = back ? 'undo' : 'redo', many = back || stepsTo('redo', want);
    if (many) {
      handingOver.now = true;
      try { for (let i = 0; i < many; i++) docStore[way](); } finally { handingOver.now = false; }
      const { base, change } = atThatTime(link, docStore.project);
      if (change === 'none' && base.stamp === stamp && base.source === source) {
        onlyIn('editor');
        useApp.setState({ selection: [] });
        same({ project: link.project, tab: link.tab, source, model: useModel.getState().id ?? model, opening, stamp, size: sizeOf(steps), steps, sizes: sizesNow(), sent: base.sent, parts: base.parts, paint: paintMark(steps) }, link);
        const view = beside(seen, base.sent[0], docStore.project);
        if (view && unchanged()) viewportRef.current?.setCameraView(view);
        return;
      }
    }
  }
  const then = bothNow(), had = docStore.project, may = link && !waiting ? placeIn(had, link, keys) : null, place = may === 'own' ? null : may;
  const chosen = await filamentsNow(), bodies = await bodiesNow(chosen?.print);
  if (!bodies || !still()) return instead();
  // A name given in the 3D Editor stays, unless the part has another one here since.
  const names = named.map(({ key, name }) => {
    const x = place?.base.sent.find((q) => q.key === key), there = x && had.nodes[x.id]?.name;
    return x && there && there !== x.name && (x.name === name || named.length === 1) ? there : name;
  });
  const buffers = bodies.flatMap((b) => [b.positions, b.indices, ...(b.rgb ? [b.rgb] : []), ...(b.of ? [b.of] : [])].map((a) => a.buffer as ArrayBuffer));
  const made = await inWorker((a) => a.nodes(Comlink.transfer(bodies, buffers), names, s.name, place ? had.printing.filaments : [], useOwned.getState().list, chosen && { hexes: chosen.print.hexes, slots: chosen.slots }));
  if (!mine()) return;
  const { project, ids, read } = made;
  ids.forEach((x, i) => { const n = project.nodes[x] as MeshNode; knownSize(n, read[i]!.size); knownMark(n, read[i]!.mark); });
  const came = named.map(({ key }, i) => sentOf(key, project.nodes[ids[i]!]!, project)), shapes = !!link?.sent.some(isExact), alone = shapes || may === 'own';
  if (link) project.name = ownName(s.name);
  const asBefore = place && atThatTime(link!, had), { into, full, brought } = bringIn(made, then, place, link?.brought);
  if (into) shows.set(docStore.historyMark()!, { before: asBefore?.change === 'none' ? stateMark(asBefore.base) : null, after: stateMark({ source, stamp }) });
  if (!into && link) toast(`${full ? `“${s.name}” has no room for more filaments in Edit, so it stays as it is` : alone ? `“${s.name}” has ${shapes ? 'shapes' : 'settings'} of its own in Edit, so it stays as it is` : `“${s.name}” was changed in Edit and in another tile`}. What the other tiles have is here as “${project.name}”. ${full || alone ? 'The other one is' : 'Your changes are'} in the tab beside it.`, 'info', 10_000);
  // Where they stood when they came, and all else as it is now, with what they took over.
  const sent = came.map((x) => ({ ...sentOf(x.key, docStore.project.nodes[x.id]!, docStore.project), at: x.at }));
  onlyIn('editor');
  // Another model was opened meanwhile: what came is what was shown when one left, and belongs to no model that is open.
  if (openingNow() === opening) {
    same({ project: docStore.project.id, tab: useTabs.getState().active, source, model: useModel.getState().id ?? model, opening, stamp, size: sizeOf(steps), steps, sizes: sizesNow(), sent, parts: hasParts, paint: paintMark(steps), brought, ...(into ? {} : cameFrom(docStore.project.id)) }, into ? link : null);
    if (into && hasParts) named.forEach(({ key, name }, i) => { if (names[i] !== name) nameFromCut(key, names[i]!); });
  }
  const view = into ? beside(seen, sent[0], docStore.project) : seen;
  if (!view) void fitWhenReady(unchanged);
  else if (unchanged()) viewportRef.current?.setCameraView(view);
});

/** Whether the design on screen is a 3D model that the 3D Splitter can take: opened triangles, perhaps with exact shapes on them. */
export const isModel = (p: Project = docStore.project): boolean => p.rootIds.some((id) => p.nodes[id]!.kind === 'mesh' && p.nodes[id]!.visible);

/** Every part that was in the model on both sides, also in the states Undo leads back to. */
const partsOf = (link: Link | null): ReadonlySet<string> => new Set(link ? [link, ...link.earlier].flatMap((b) => b.sent.map((x) => x.id)) : []);
/** What goes along: what one sees of the design, and the parts of the model that are only hidden, which would be missing from it. Holes, and hidden shapes that were never in it, stay where they are. */
const shownIn = (p: Project, own: ReadonlySet<string>) => p.rootIds.map((id) => p.nodes[id]!).filter((n) => (n.visible || own.has(n.id)) && n.role !== 'hole');
/** The parts of the design with their colours, as they stand. Exact shapes are worked out for it, as finely as for a file: what is on screen may be from before the last change. */
/** A part as it is sent, for what has to be found on it. */
const skinOf = (g: Given): Skin => ({ ...('node' in g ? triangles(g.node) : { positions: g.positions, indices: g.indices }), stands: g.matrix as unknown as Mat4 });
async function given(p: Project, own: ReadonlySet<string>): Promise<Given[]> {
  const shown = shownIn(p, own), exact = shown.filter((n) => n.kind !== 'mesh'), inkOf = (n: SceneNode): string | null => n.filamentId ?? null;
  // The kernel makes nothing that is hidden.
  const seen: Project = { ...p, nodes: { ...p.nodes, ...Object.fromEntries(exact.map((n) => [n.id, { ...n, visible: true }])) } };
  const made = exact.length ? await kernel.exportMeshes(seen, exact.map((n) => n.id)) : [], none = exact.find((n) => !made.some((m) => m.id === n.id));
  if (none) throw new Error(`“${none.name}” could not be made.`);
  return shown.flatMap((n): Given[] => (n.kind === 'mesh' ? [{ matrix: [...transformToMatrix(n.transform)], colour: colourOf(n, p), filamentId: inkOf(n), node: n.paint ? { ...n, paint: { ...n.paint, colours: paintedColours(n, p) } } : n }]
    : made.filter((m) => m.id === n.id).map((m) => ({ matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], colour: colourOf(n, p), filamentId: inkOf(n), positions: m.positions, indices: m.indices }))));
}

/** Whether the next Redo of the model is a size that Edit gave it, and the one these steps have. */
function bringsBack({ tallMm, turns, pose }: Recipe): boolean {
  const { sized: to } = useModel.getState().future.at(-1) ?? {};
  return !!to?.brought && to.turns === turns && Math.abs(to.tallMm - tallMm) < 1e-6 && JSON.stringify(to.pose ?? null) === JSON.stringify(pose ?? null);
}
/** The model with the steps of then, on the file of then, whichever file is open now. Null when that file is gone. */
async function asThen(base: Both): Promise<number | null> {
  stepTime.of = base.made ?? null;
  // Another model starts at Prepare; going a step back or forward stays in the tile that is open.
  const { wish, step } = useSide.getState();
  if (!wish) useSide.setState({ wish: step });
  try { return await openedAsThen(base); } finally { stepTime.of = null; if (!wish) useSide.setState((x) => (x.wish === step ? { wish: null } : x)); }
}
async function openedAsThen(base: Both): Promise<number | null> {
  const opened = await openedLine(base);
  // Its sizes from before the first cut are steps again too.
  if (opened !== null && !base.later) withSizes(base.sizes ?? []);
  return opened;
}
async function openedLine({ source, model, steps, stamp, later, sizes }: Both): Promise<number | null> {
  if (!steps) return null;
  if (later) {
    const kept = model !== null ? await readKeptModel(model) : null, recipe = kept?.source === source && readRecipe(kept.recipe);
    if (kept && recipe && stampOf(recipe) === stamp) await openAsRead(model!, { ...kept, recipe: later.steps });
    else if (source === sourceNow()) await openSteps(later.steps);
    else if (kept?.source === source) await openWith(kept.fileName, kept.card.name, kept.data, () => later.steps, source);
    else return null;
    if (useModel.getState().phase !== 'open' || sourceNow() !== source) return null;
    withSizes(later.sizes);
    await backTo((s) => stampOf(s) === stamp, steps.cuts.length, sizes?.length ?? 0);
    return openingNow();
  }
  if (source === sourceNow()) return openSteps(steps);
  // Read once: what is looked at is what is opened, whatever another window keeps meanwhile.
  const kept = model !== null ? await readKeptModel(model) : null, recipe = kept && readRecipe(kept.recipe);
  if (!kept || kept.source !== source) return null;
  // It is in the list just so: no second one is made of it.
  if (!recipe || stampOf(recipe) !== stamp) return openWith(kept.fileName, kept.card.name, kept.data, () => steps, source);
  await openAsRead(model!, kept);
  const s = useModel.getState();
  return s.phase === 'open' && s.id === model && !s.rest.length ? openingNow() : null;
}

/** From the 3D Editor to the 3D Splitter, with a model on screen. `sure`: Undo or Redo asks for the design as it is, so there is nothing to choose. */
export function toSplitter(seen: CameraView | null, sure: false | 'undo' | 'redo' = false): Promise<void> {
  // The design as it is now: what is done to it later is seen the next time.
  const p = docStore.project, tab = useTabs.getState().active;
  return go('splitter', p.name, 'The model could not be shown here. It is still in Edit.', async (mine) => {
    let link = (await known()).find((l) => l.project === p.id) ?? null;
    if (!mine()) return;
    const was = link, own = partsOf(link), source = files.get(p.id), first = (sent: readonly Sent[]): CameraView | null => beside(seen, sent[0], p, true);
    // One model is open at a time. The cuts of the one that goes come back with its design, but not what Redo still had there.
    const goes = designOfModel();
    if (goes && goes.project !== p.id && redoCounts.now()) toast(`What you took back in “${useModel.getState().name}” can no longer be made again with Redo, as “${p.name}” is opened here now. All else of it is kept.`, 'info', 8000);
    /** Both are the same from here on, unless another model was opened meanwhile. */
    const synced = (opening: number | null, sent: Sent[], parts = false, at: Both | null = null): void => {
      if (opening === null || opening !== openingNow() || useModel.getState().phase !== 'open') return;
      // With more in it than the design has, it goes there on the way back.
      const steps = (at?.later && at.steps) ?? stepsNow().steps;
      same({ project: p.id, tab, source: sourceNow(), model: useModel.getState().id, opening, stamp: stampOf(steps), size: sizeOf(steps), steps, sizes: (at?.later && at.sizes) ?? sizesNow(), sent, parts, paint: paintMark(steps), made: at?.made }, was);
    };
    const fresh = (): Sent[] => shownIn(p, own).map((n) => sentOf('0', n, p));
    /** Opens a file as a new model; the one before stays in the list. */
    const open = (fileName: string, data: ArrayBuffer, unit: number): Promise<number | null> =>
      openWith(fileName, p.name, data, ({ size, up }) => ({ version: 1, tallMm: size[up === 'y' ? 1 : 2] * unit, turns: up === 'y' ? 1 : 0, cuts: [], names: {} }));
    /** What the design was painted with when it came from the 3D Splitter. */
    let paint: Paint | null = null;
    const fromScratch = async (): Promise<void> => {
      const parts = await given(p, own);
      if (!mine()) return;
      // Read before the triangles are handed over.
      const rings = shownIn(p, own).flatMap((n, i) => solidZones(p, n.id, () => skinOf(parts[i]!)));
      const buffers = parts.flatMap((g) => ('node' in g ? [] : [g.positions.buffer as ArrayBuffer, g.indices.buffer as ArrayBuffer])), { bytes, of, inks } = await inWorker((a) => a.file(Comlink.transfer(parts, buffers), rings));
      if (!mine()) return;
      const opening = await open(`${p.name}.glb`, bytes.buffer as ArrayBuffer, 1000);
      if (opening !== null && opening === openingNow() && paint?.on && !(await paintFile(of, inks, inks.map((i) => p.printing.filaments.find((f) => f.id === i.filamentId)), paint).catch(() => false)))
        toast('Not all filaments of the parts could come along. Look them over in “Paint with filaments”.', 'warning', 10_000);
      if (opening !== null && opening === openingNow() && !source && !was && shownIn(p, own).some((n) => n.kind === 'mesh' && n.hadPicture === true && n.paint))
        toast('Split is using the colors saved in Edit. The fine picture from the original file is unavailable. Open the original in Split for sharper colors.', 'warning', 10_000);
      synced(opening, fresh());
    };
    if (link && !(link.opening === openingNow() && useModel.getState().phase !== 'none')) {
      // Closed since, or from before a reload: it is opened again with its steps.
      ownTab('splitter');
      if (link.model !== null && useModel.getState().id !== link.model) await openKeptModel(link.model);
      if (!mine()) return;
      link = link.model !== null && useModel.getState().id === link.model ? { ...link, opening: openingNow(), tab } : null; // deleted from the list
    }
    if (link) {
      ownTab('splitter');
      showModel();
      if (!(await modelRests('splitter')) || !mine()) return;
      pauseCorrecting();
      const { base, change } = atThatTime(link, p), s = useModel.getState(), opening = openingNow(), { steps, waiting } = stepsNow(), stamp = stampOf(steps);
      if (opening !== link.opening) return;
      paint = (base.steps ?? steps).paint ?? null;
      if (base.sent.length === 1 && s.now.parts.length === 1 && base.sent[0]!.key === s.now.parts[0]!.key && deletedOf(s.now.cuts).length) base.parts = true;
      if (base.parts) base.sent = base.sent.map((x) => {
        const name = p.nodes[x.id]?.name.trim();
        if (!name || name === x.name || !s.now.parts.some((q) => q.key === x.key)) return x;
        nameFromCut(x.key, name);
        return { ...x, name };
      });
      if (change === 'none' && (base === link || (base.stamp === stamp && base.source === sourceNow()))) {
        // What changed here since is not in the 3D Editor yet: `stamp` stays the one of the last time, so it goes there on the way back.
        if (base === link) remember(link); else synced(opening, base.sent, base.parts);
        const view = first(base.sent);
        if (view) lookAgain(view);
        return;
      }
      if (link.left?.deref() === p) return remember(link);
      // Only parts deleted in Edit: they are deleted here as well, and the split stays.
      const rest = base === link && link.parts && stamp === link.stamp && !waiting && change === 'other' ? link.sent.filter((x) => p.nodes[x.id]) : [];
      if (rest.length && rest.length < link.sent.length && changeOf(p, rest, true) === 'none') {
        handingOver.now = true;
        try {
          const removed = link.sent.filter((x) => !p.nodes[x.id]).map((x) => x.key);
          if (!await deleteParts(removed)) { const parked = docOfTab(tab)?.project; link.left = new WeakRef(parked?.id === p.id ? parked : p); return remember(link); }
        } finally { handingOver.now = false; }
        if (!mine()) return;
        const keys = useModel.getState().now.parts.map((x) => x.key);
        if (keys.length === rest.length && rest.every((x) => keys.includes(x.key))) { const view = first(rest); synced(opening, rest, true); if (view) lookAgain(view); return; }
      }
      // The model has this very step of Edit waiting for Redo, with all that comes after it.
      if (sure === 'redo' && change === 'none' && base !== link && base.steps && base.source === sourceNow() && !waiting && bringsBack(base.steps)) {
        await stepOver('future');
        if (mine()) synced(opening, base.sent, base.parts, { ...base, later: undefined });
        return;
      }
      // Undo leads back from here: what was taken back before that is kept for Redo.
      if (was) {
        handingOver.now = true;
        // It belongs to what both had where the model stands now, which can be from before its last steps came to Edit.
        const at = [was, ...was.earlier].find((b) => b.stamp === stamp && b.source === sourceNow());
        delete was.later;
        // Redo comes back to where it stands now: with another height and back it can look the same at more than one place.
        if (at) at.sizes = sizesNow();
        try { if (at) at.later = (redoCounts.now() && stepsAhead()) || undefined; } finally { handingOver.now = false; }
      }
      if (change === 'none' && base !== link && base.later) {
        const again = await asThen(base);
        if (again !== null) return synced(again, base.sent, base.parts, base);
        if (!mine()) return;
      }
      const cut = s.now.cuts.length + waiting > 0, then = base === link ? null : base.steps;
      if (cut || stamp !== link.stamp) {
        useShared.setState({ busy: null });
        // Undo took the design back to what both had once: that is opened again with its steps, so nothing is lost. Else a split is never lost without a question.
        const use = sure || (change === 'none' && stamp === link.stamp && !waiting) || await new Promise<boolean>((answer) => useShared.setState({ ask: { name: s.name, parts: s.now.parts.length, cut, hidden: shownIn(p, own).filter((n) => !n.visible).length, answer } }));
        useShared.setState({ ask: null });
        if (!mine()) return;
        if (!use) {
          // Placement can finish while we read the link. Undo must recognize the design we actually set aside.
          const parked = docOfTab(tab)?.project;
          link.left = new WeakRef(parked?.id === p.id ? parked : p);
          return remember(link);
        }
        // The file itself, turned or stretched, or with its steps of then: its picture stays sharp. Not when it has another size here since, nor when it was only changed and not split: those changes would be missing.
        const again = then && change === 'none' ? await asThen(base) : null;
        if (again !== null) return synced(again, base.sent, base.parts, base);
        if (!mine()) return;
        const changed = base === link && typeof change === 'object' && link.size === sizeOf(steps) && (link.parts || link.stamp === link.size) ? await openChanged(change.pose) : null;
        if (changed !== null) synced(changed, fresh()); else if (mine()) await fromScratch();
        return;
      }
      // Not worked on here since. With Undo it can be another file that is in the design again.
      if (base.source !== sourceNow()) {
        const again = change === 'none' ? await asThen(base) : null;
        if (again !== null) synced(again, base.sent, base.parts, base); else if (mine()) await fromScratch();
        return;
      }
      // Else it is turned and resized as it is.
      const moved = first(base.sent), done = change === 'other' ? false : base === link ? change !== 'none' && (await reshape(change.pose))
        : !!then && !then.cuts.length && (await shapeAsBefore(then)) && (change === 'none' || (mine() && (await reshape(change.pose))));
      if (done) { synced(opening, fresh()); if (moved && mine()) lookAgain(moved); return; }
      if (mine()) await fromScratch();
      return;
    }
    ownTab('splitter');
    const since = source ? changeOf(p, source.sent, false) : 'other';
    if (!source || since === 'other' || (since !== 'none' && !isPose(since.pose))) return await fromScratch();
    const data = await source.file.arrayBuffer();
    if (!mine()) return;
    const opening = await open(source.file.name, data, source.unit);
    if (opening === null || (since !== 'none' && !(await reshape(since.pose)))) return;
    synced(opening, fresh());
    const view = since === 'none' ? first(source.sent) : null;
    if (view && mine()) lookAgain(view);
  });
}
