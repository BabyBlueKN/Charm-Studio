/**
 * One 3D model in two tabs: the 3D Splitter keeps its file and its steps, the 3D Editor shows its parts as a design of the same name.
 * Nothing is copied while one works; what changed goes along when one goes to the other tab (docs/design/SHARED_3D_SPACE.md).
 */
import * as Comlink from 'comlink';
import { create } from 'zustand';
import { knownSize, transformToMatrix, type MeshNode, type Project } from '@charm-studio/document';
import type { CameraView } from '@charm-studio/render';
import { useOwned } from '../printing/ownedFilaments';
import { bodiesNow, keptId, lookAgain, openChanged, openingNow, openKeptModel, openSteps, openWith, partNamed, renamePart, reshape, shapeAsBefore, showModel, stepsNow, useModel } from '../split/model';
import { stampOf, type Recipe } from '../split/recipe';
import { fitWhenReady } from './actions';
import { docStore, kernel, toast, useApp, viewportRef } from './app';
import { openedDesign } from './designs';
import { handPlaced } from './placement';
import { changeOf, colourOf, knownMark, placesOf, sentOf, untouched, type Change, type Sent } from './sameShape';
import type { Given, SharedApi } from './shared.worker';
import { enterWorkspace, onlyIn, ownTab, roomForDesign, showTab, tabOfProject, useTabs } from './tabs';
import { useUiMode } from './uiMode';
import { withDetails } from './wording';

/** What is shared, said while it takes a moment; and the question when a split would be lost. `cut`: the model has steps; else only its size was changed. */
export const useShared = create<{ busy: string | null; ask: { name: string; parts: number; cut: boolean; answer: (use: boolean) => void } | null }>(() => ({ busy: null, ask: null }));

/** What both sides had when one went from one to the other: a few letters and numbers, no triangles and no pictures. */
interface Both {
  /** The steps of the 3D Splitter (`stampOf`). */
  stamp: string;
  /** The same for its size alone, without any cut. */
  size: string;
  sent: Sent[];
  /** The parts of a split. */
  parts: boolean;
  /** The steps themselves, until the page closes: for when Undo in the 3D Editor brings the parts of then back. */
  steps?: Recipe;
}
const sizeOf = (steps: Recipe): string => stampOf({ ...steps, cuts: [] });
interface Link extends Both {
  /** The design in the 3D Editor. */
  project: string; tab: number | null;
  /** The model in the 3D Splitter: its place in Your 3D models, and which opening of it. */
  model: string | null; opening: number | null;
  /** What both had before that, the last first. */
  earlier: Both[];
  /** The design as it was when the split was kept as it is: not asked again for that one. */
  left?: WeakRef<Project>;
}
const KEY = 'charm-studio:shared-models', MOST = 20, EARLIER = 8;
/** Those of this window. What another window wrote down is read each time, so that neither forgets those of the other. */
let links: Link[] = [];
type Stored = Pick<Link, 'project' | 'model' | 'stamp' | 'size' | 'sent' | 'parts'>;
function stored(): Stored[] {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '[]') as Stored[];
    return (Array.isArray(raw) ? raw : []).filter((l) => typeof l?.project === 'string' && typeof l.model === 'string' && typeof l.stamp === 'string' && Array.isArray(l.sent) && l.sent.every((x) => Array.isArray(x?.turn) && typeof x.own === 'string'));
  } catch {
    return [];
  }
}
const known = (): Link[] => [...links, ...stored().filter((l) => !links.some((x) => x.project === l.project)).map(({ project, model, stamp, size, sent, parts }): Link => ({ project, model, stamp, size, sent, parts, tab: null, opening: null, earlier: [] }))];
function writeDown(): void {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(known().filter((l) => l.model).slice(0, MOST).map(({ project, model, stamp, size, sent, parts }): Stored => ({ project, model, stamp, size, sent, parts }))));
  } catch {
    /* private mode: the two go together until the page closes */
  }
}
function remember(link: Link): void {
  links = [link, ...links.filter((l) => l !== link && l.project !== link.project)].slice(0, MOST);
  writeDown();
}
/** Both are the same from here on. What they had before stays known, for Undo. */
function same(at: Omit<Link, 'earlier' | 'left'>): void {
  const was = known().find((l) => l.project === at.project);
  remember({ ...at, earlier: was ? [{ stamp: was.stamp, size: was.size, sent: was.sent, parts: was.parts, steps: was.steps }, ...was.earlier].slice(0, EARLIER) : [] });
}
// Its place in the list is known once its file is written there, and is another one when another window changed the one it was.
useModel.subscribe((s, was) => {
  if (s.id === was.id || !s.id) return;
  const mine = links.filter((l) => l.opening === openingNow() && l.model !== s.id);
  for (const l of mine) l.model = s.id;
  if (mine.length) writeDown();
});
/** What both had when the design looked as it does now: at the last time, or, after Undo, at one before. Else the last time, with what changed since. */
function atThatTime(link: Link, p: Project): { base: Both; change: Change } {
  const all = [link, ...link.earlier].map((base: Both) => ({ base, change: changeOf(p, base.sent, base.parts) }));
  return all.find((x) => x.change === 'none') ?? all.find((x) => x.change !== 'other') ?? all[0]!;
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
const inTab = (tab: 'editor' | 'splitter'): boolean => useUiMode.getState().tab === tab;
/** Until the model is not being worked on. False when it was closed, or the person went elsewhere. */
const modelRests = (tab: 'editor' | 'splitter'): Promise<boolean> => new Promise((done) => {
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
/** Counts each wish to go: only the last one is carried out, after the one before has ended, so that two never work on the same model. */
let going = 0, last: Promise<void> = Promise.resolve();
function go(tab: 'editor' | 'splitter', name: string, failed: string, job: (mine: () => boolean) => Promise<void>): Promise<void> {
  const me = ++going, before = last, mine = (): boolean => me === going && inTab(tab);
  endWork?.();
  useShared.getState().ask?.answer(false);
  const wait = setTimeout(() => { if (mine()) useShared.setState({ busy: `Bringing “${name}” here…` }); }, 150);
  return (last = (async () => {
    await before;
    try {
      if (mine()) await job(mine);
    } catch (e) {
      if (e === OVERTAKEN) return;
      if (mine()) { if (tab === 'editor') enterWorkspace('editor'); else showModel(); }
      toast(withDetails(failed, e), 'error', 8000);
    } finally {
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
  const taken = new Set(useTabs.getState().tabs.map((t) => t.name));
  for (let i = 2; ; i++) if (!taken.has(`${name} (${i})`)) return `${name} (${i})`;
}

/** From the 3D Splitter to the 3D Editor, with the model in view. */
export const toEditor = (seen: CameraView | null): Promise<void> => go('editor', useModel.getState().name, 'The model could not be shown in the 3D Editor. It is still in the 3D Splitter.', async (mine) => {
  if (!(await modelRests('editor')) || !mine()) { if (mine()) enterWorkspace('editor'); return; }
  const s = useModel.getState(), { now } = s, opening = openingNow(), model = await keptId();
  // What is shown goes along, not what waits because it could not be made again.
  const { steps, waiting } = stepsNow(), stamp = stampOf(steps), still = (): boolean => mine() && openingNow() === opening && useModel.getState().now === now;
  if (!still()) { if (mine()) enterWorkspace('editor'); return; }
  let link: Link | null = null;
  for (const l of known().filter((x) => x.opening === opening || (model !== null && x.model === model))) {
    const tab = await tabOfProject(l.project, s.name);
    if (!mine()) return;
    if (tab === null) continue;
    await showTab(tab);
    if (!mine()) return;
    if (docStore.project.id !== l.project) continue;
    link = { ...l, tab, opening, model: model ?? l.model };
    break;
  }
  const named = now.parts.map((q) => ({ key: q.key, name: now.parts.length > 1 ? partNamed(s, q) : s.name }));
  if (link && link.stamp === stamp) {
    // Nothing new here but perhaps names. What was done in the 3D Editor since is there as it was left.
    onlyIn('editor');
    const p = docStore.project, others = link.parts ? link.sent.flatMap((x) => { const to = named.find((n) => n.key === x.key)?.name; return to && to !== x.name && p.nodes[x.id] ? [{ x, to }] : []; }) : [];
    if (others.length) docStore.transact('Names from the 3D Splitter', (d) => { for (const { x, to } of others) d.nodes[x.id]!.name = to.slice(0, 200); });
    link.sent = link.sent.map((x) => { const to = others.find((o) => o.x === x)?.to; return to ? { ...x, name: to } : x; });
    remember(link);
    const view = beside(seen, link.sent[0], docStore.project);
    if (view) viewportRef.current?.setCameraView(view);
    return;
  }
  /** What can be replaced in the design on screen with nothing lost; null when it was changed there too. */
  const place = (): { base: Both; by: (readonly number[])[] } | null => {
    if (!link || waiting || docStore.project.id !== link.project) return null;
    const p = docStore.project, { base } = atThatTime(link, p), by = untouched(p, base.sent, base.parts) ? placesOf(p, base.sent, named.map((n) => n.key)) : null;
    return by && { base, by };
  };
  const bodies = await bodiesNow();
  if (!bodies || !still()) { if (mine()) enterWorkspace('editor'); return; }
  const free = place(), had = docStore.project, slots = free ? had.printing.filaments : [];
  // A name given in the 3D Editor stays, unless the part has another one here since.
  const names = named.map(({ key, name }) => {
    const x = free?.base.sent.find((q) => q.key === key), there = x && had.nodes[x.id]?.name;
    return x && there && there !== x.name && (x.name === name || named.length === 1) ? there : name;
  });
  const buffers = bodies.flatMap((b) => [b.positions, b.indices, ...(b.rgb ? [b.rgb] : [])].map((a) => a.buffer as ArrayBuffer));
  const { project, ids, read } = await inWorker((a) => a.nodes(Comlink.transfer(bodies, buffers), names, s.name, slots, useOwned.getState().list));
  if (!mine()) return;
  ids.forEach((x, i) => { const n = project.nodes[x] as MeshNode; knownSize(n, read[i]!.size); knownMark(n, read[i]!.mark); });
  const sent = named.map(({ key }, i) => sentOf(key, project.nodes[ids[i]!]!, project));
  // Looked at again: the design may have been changed while the triangles were on their way.
  const into = free && docStore.project.printing.filaments === slots ? place() : null;
  if (into) {
    const old = new Map(into.base.sent.map((x) => [x.id, x.key])), p = docStore.project;
    ids.forEach((x, i) => {
      const n = project.nodes[x]!, was = p.nodes[into.base.sent.find((q) => q.key === named[i]!.key)?.id ?? ''];
      n.transform.position = n.transform.position.map((v, k) => v + into.by[i]![k]!) as typeof n.transform.position;
      if (was) Object.assign(n, { visible: was.visible, locked: was.locked });
      handPlaced.add(x); // the parts of a split touch each other: not laid apart as parts just added are
    });
    docStore.transact('Show the model as it is in the 3D Splitter', (d) => {
      for (const x of old.keys()) delete d.nodes[x];
      d.rootIds = [...d.rootIds.filter((x) => !old.has(x)), ...ids];
      for (const x of ids) d.nodes[x] = project.nodes[x] as (typeof d.nodes)[string];
      d.printing.filaments = project.printing.filaments;
    });
    useApp.setState({ selection: [] });
  } else {
    // Changed on both sides: the design that is there stays as it is, in its own tab.
    if (link) project.name = ownName(s.name);
    roomForDesign();
    docStore.load(project);
    openedDesign(null, false);
    useApp.setState({ selection: [], fileName: null });
    if (link) toast(`“${s.name}” was changed in both tabs. What the 3D Splitter has is here as “${project.name}”. Your changes are in the tab beside it.`, 'info', 10_000);
  }
  onlyIn('editor');
  same({ project: docStore.project.id, tab: useTabs.getState().active, model, opening, stamp, size: sizeOf(steps), steps, sent, parts: named.length > 1 });
  if (named.length > 1) named.forEach(({ key, name }, i) => { if (names[i] !== name && openingNow() === opening) renamePart(key, names[i]!); });
  const view = into ? beside(seen, sent[0], docStore.project) : seen;
  if (view) viewportRef.current?.setCameraView(view); else void fitWhenReady();
});

/** Whether the design on screen is a 3D model that the 3D Splitter can take: opened triangles, perhaps with exact shapes on them. */
export const isModel = (p: Project = docStore.project): boolean => p.rootIds.some((id) => p.nodes[id]!.kind === 'mesh' && p.nodes[id]!.visible);

/** The parts of the design with their colours, as they stand. Exact shapes are worked out for it, as finely as for a file: what is on screen may be from before the last change. */
async function given(p: Project): Promise<Given[]> {
  const shown = p.rootIds.map((id) => p.nodes[id]!).filter((n) => n.visible && n.role !== 'hole'), exact = shown.filter((n) => n.kind !== 'mesh');
  const made = exact.length ? await kernel.exportMeshes(p, exact.map((n) => n.id)) : [], none = exact.find((n) => !made.some((m) => m.id === n.id));
  if (none) throw new Error(`“${none.name}” could not be made.`);
  return shown.flatMap((n): Given[] => (n.kind === 'mesh' ? [{ matrix: [...transformToMatrix(n.transform)], colour: colourOf(n, p), node: n }]
    : made.filter((m) => m.id === n.id).map((m) => ({ matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], colour: colourOf(n, p), positions: m.positions, indices: m.indices }))));
}

/** From the 3D Editor to the 3D Splitter, with a model on screen. */
export function toSplitter(seen: CameraView | null): Promise<void> {
  // The design as it is now: what is done to it later is seen the next time.
  const p = docStore.project, tab = useTabs.getState().active;
  return go('splitter', p.name, 'The model could not be shown in the 3D Splitter. It is still in the 3D Editor.', async (mine) => {
    let link = known().find((l) => l.project === p.id) ?? null;
    const source = files.get(p.id), first = (sent: readonly Sent[]): CameraView | null => beside(seen, sent[0], p, true);
    /** Both are the same from here on, unless another model was opened meanwhile. */
    const synced = (opening: number | null, sent: Sent[], parts = false): void => {
      if (opening === null || opening !== openingNow() || useModel.getState().phase !== 'open') return;
      const { steps } = stepsNow();
      same({ project: p.id, tab, model: useModel.getState().id, opening, stamp: stampOf(steps), size: sizeOf(steps), steps, sent, parts });
    };
    const fresh = (): Sent[] => p.rootIds.filter((id) => p.nodes[id]!.visible).map((id) => sentOf('0', p.nodes[id]!, p));
    /** Opens a file as a new model; the one before stays in the list. */
    const open = (fileName: string, data: ArrayBuffer, unit: number): Promise<number | null> =>
      openWith(fileName, p.name, data, ({ size, up }) => ({ version: 1, tallMm: size[up === 'y' ? 1 : 2] * unit, turns: up === 'y' ? 1 : 0, cuts: [], names: {} }));
    const fromScratch = async (): Promise<void> => {
      const parts = await given(p);
      if (!mine()) return;
      const buffers = parts.flatMap((g) => ('node' in g ? [] : [g.positions.buffer as ArrayBuffer, g.indices.buffer as ArrayBuffer])), bytes = await inWorker((a) => a.file(Comlink.transfer(parts, buffers)));
      if (mine()) synced(await open(`${p.name}.glb`, bytes.buffer as ArrayBuffer, 1000), fresh());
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
      const { base, change } = atThatTime(link, p), s = useModel.getState(), opening = openingNow(), { steps, waiting } = stepsNow(), stamp = stampOf(steps);
      if (opening !== link.opening) return;
      if (base.parts) base.sent = base.sent.map((x) => {
        const name = p.nodes[x.id]?.name.trim();
        if (!name || name === x.name || !s.now.parts.some((q) => q.key === x.key)) return x;
        renamePart(x.key, name);
        return { ...x, name };
      });
      if (base === link ? change === 'none' : change === 'none' && base.stamp === stamp) {
        // What changed here since is not in the 3D Editor yet: `stamp` stays the one of the last time, so it goes there on the way back.
        if (base === link) remember(link); else synced(opening, base.sent, base.parts);
        const view = first(base.sent);
        if (view) lookAgain(view);
        return;
      }
      if (link.left?.deref() === p) return remember(link);
      const cut = s.now.cuts.length + waiting > 0, then = base === link ? null : base.steps;
      if (cut || stamp !== link.stamp) {
        useShared.setState({ busy: null });
        const use = await new Promise<boolean>((answer) => useShared.setState({ ask: { name: s.name, parts: s.now.parts.length, cut, answer } }));
        useShared.setState({ ask: null });
        if (!mine()) return;
        if (!use) { link.left = new WeakRef(p); return remember(link); }
        // The file itself, turned or stretched, or with its steps of then: its picture stays sharp. Not when it has another size here since, nor when it was only changed and not split: those changes would be missing.
        if (then && change === 'none') synced(await openSteps(then), base.sent, base.parts);
        else if (base === link && typeof change === 'object' && link.size === sizeOf(steps) && (link.parts || link.stamp === link.size)) synced(await openChanged(change.pose), fresh());
        else await fromScratch();
        return;
      }
      // Not worked on here since: it is turned and resized as it is.
      const moved = first(base.sent), done = change === 'other' ? false : base === link ? change !== 'none' && (await reshape(change.pose))
        : !!then && !then.cuts.length && (await shapeAsBefore(then)) && (change === 'none' || (mine() && (await reshape(change.pose))));
      if (done) { synced(opening, fresh()); if (moved && mine()) lookAgain(moved); return; }
      if (mine()) await fromScratch();
      return;
    }
    ownTab('splitter');
    const own = source ? changeOf(p, source.sent, false) : 'other';
    if (!source || own === 'other') return await fromScratch();
    const data = await source.file.arrayBuffer();
    if (!mine()) return;
    const opening = await open(source.file.name, data, source.unit);
    if (opening === null || (own !== 'none' && !(await reshape(own.pose)))) return;
    synced(opening, fresh());
    const view = own === 'none' ? first(source.sent) : null;
    if (view && mine()) lookAgain(view);
  });
}
