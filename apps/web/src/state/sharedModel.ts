/**
 * One 3D model in two tabs: the 3D Splitter keeps its file and its steps, the 3D Editor shows its parts as a design of the same name.
 * Nothing is copied while one works; what changed goes along when one goes to the other tab (docs/design/SHARED_3D_SPACE.md).
 */
import * as Comlink from 'comlink';
import { create } from 'zustand';
import { transformToMatrix, type MeshNode, type Project } from '@charm-studio/document';
import type { CameraView } from '@charm-studio/render';
import { useOwned } from '../printing/ownedFilaments';
import { bodiesNow, keptId, lookAgain, openChanged, openingNow, openKeptModel, openWith, partNamed, renamePart, reshape, showModel, useModel } from '../split/model';
import { fitWhenReady } from './actions';
import { docStore, toast, useApp, viewportRef } from './app';
import { openedDesign } from './designs';
import { handPlaced } from './placement';
import { changeOf, sentOf, type Change, type Sent } from './sameShape';
import type { Given, SharedApi } from './shared.worker';
import { enterWorkspace, onlyIn, ownTab, roomForDesign, showTab, useTabs } from './tabs';
import { useUiMode } from './uiMode';
import { withDetails } from './wording';

/** What is shared, said while it takes a moment; and the question when a split would be lost. */
export const useShared = create<{ busy: string | null; ask: { name: string; parts: number; answer: (use: boolean) => void } | null }>(() => ({ busy: null, ask: null }));

interface Link {
  /** The design in the 3D Editor. */
  project: string; tab: number | null;
  /** The model in the 3D Splitter: its place in Your 3D models, and which opening of it. */
  model: string | null; opening: number | null;
  /** What the 3D Splitter showed when both were the same. */
  now: ReturnType<typeof useModel.getState>['now'] | null;
  sent: Sent[];
  /** The parts of a split. */
  parts: boolean;
  /** The design as it was when the split was kept as it is: not asked again for that one. */
  left?: Project;
}
const KEY = 'charm-studio:shared-models', MOST = 20;
let links: Link[] | null = null;
function known(): Link[] {
  if (links) return links;
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '[]') as Link[];
    links = (Array.isArray(raw) ? raw : []).filter((l) => typeof l?.project === 'string' && typeof l.model === 'string' && Array.isArray(l.sent) && l.sent.every((x) => Array.isArray(x?.turn))).map((l) => ({ project: l.project, model: l.model, sent: l.sent, parts: !!l.parts, tab: null, opening: null, now: null }));
  } catch {
    links = [];
  }
  return links;
}
function remember(link: Link): void {
  links = [link, ...known().filter((l) => l !== link && l.project !== link.project)].slice(0, MOST);
  // Its place in the list is known once its file is written there.
  void keptId().then((id) => {
    if (link.opening === openingNow()) link.model = id ?? link.model;
    try {
      globalThis.localStorage?.setItem(KEY, JSON.stringify(known().filter((l) => l.model).map(({ project, model, sent, parts }) => ({ project, model, sent, parts }))));
    } catch {
      /* private mode: the two go together until the page closes */
    }
  });
}

/** A file opened in the 3D Editor: the 3D Splitter gets the file itself, with its picture and all its colours. */
interface Source { file: File; unit: number; sent: Sent[] }
const files = new Map<string, Source>();
/** `unit`: how many mm one of its numbers is. */
export function openedFrom(p: Project, file: File, unit: number): void {
  if (!/\.(glb|obj|stl)$/i.test(file.name)) return;
  files.set(p.id, { file, unit, sent: p.rootIds.map((id) => sentOf(id, p.nodes[id] as MeshNode)) });
  if (files.size > 4) files.delete(files.keys().next().value!);
}

async function inWorker<T>(job: (api: Comlink.Remote<SharedApi>) => Promise<T>): Promise<T> {
  const worker = new Worker(new URL('./shared.worker.ts', import.meta.url), { type: 'module' });
  try {
    return await Promise.race([job(Comlink.wrap<SharedApi>(worker)), new Promise<never>((_, no) => { worker.onerror = () => no(new Error('The browser stopped this, perhaps for lack of memory.')); })]);
  } finally {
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
/** Counts each wish to go, so that only the last one is carried out. */
let going = 0;

/** Where the camera stands, moved along with the parts. */
const beside = (v: CameraView | null | undefined, sent: Sent | undefined, node: MeshNode | undefined, back = false): CameraView | null => {
  if (!v || !sent || !node) return v ?? null;
  const by = node.transform.position.map((p, k) => (p - sent.at[k]!) * (back ? -1 : 1));
  return { ...v, target: v.target.map((t, k) => t + by[k]!) as unknown as CameraView['target'] };
};

/** From the 3D Splitter to the 3D Editor, with the model in view. */
export async function toEditor(seen: CameraView | null): Promise<void> {
  const me = ++going, s0 = useModel.getState();
  const mine = (): boolean => me === going && inTab('editor');
  const wait = setTimeout(() => { if (mine()) useShared.setState({ busy: `Bringing “${s0.name}” here…` }); }, 150);
  try {
    if (!(await modelRests('editor')) || !mine()) { if (mine()) enterWorkspace('editor'); return; }
    const s = useModel.getState(), { now } = s, id = await keptId();
    if (!mine()) return;
    const tabs = useTabs.getState().tabs, link = known().find((l) => (l.opening === openingNow() || (id !== null && l.model === id)) && l.tab !== null && tabs.some((t) => t.key === l.tab));
    if (link && link.now === now) {
      await showTab(link.tab!);
      if (docStore.project.id !== link.project || !mine()) return;
      onlyIn('editor');
      const view = beside(seen, link.sent[0], docStore.project.nodes[link.sent[0]?.id ?? ''] as MeshNode | undefined);
      if (view) viewportRef.current?.setCameraView(view);
      return;
    }
    const bodies = await bodiesNow();
    if (!bodies || !mine() || useModel.getState().now !== now) return void (mine() && enterWorkspace('editor'));
    if (link) await showTab(link.tab!);
    const into = link && docStore.project.id === link.project ? link : null;
    const names = now.parts.map((p) => (now.parts.length > 1 ? partNamed(s, p) : s.name));
    const { project, ids, marks } = await inWorker((a) => a.nodes(bodies, names, s.name, into ? docStore.project.printing.filaments : [], useOwned.getState().list));
    if (!mine() || (into && docStore.project.id !== into.project)) return;
    const sent = now.parts.map((p, i) => sentOf(p.key, project.nodes[ids[i]!] as MeshNode, marks[i]));
    if (into) {
      const old = new Set(into.sent.map((x) => x.id));
      for (const x of ids) handPlaced.add(x); // the parts of a split touch each other: not laid apart as parts just added are
      docStore.transact('Show the model as it is in the 3D Splitter', (d) => {
        for (const x of old) delete d.nodes[x];
        d.rootIds = [...d.rootIds.filter((x) => !old.has(x)), ...ids];
        for (const x of ids) d.nodes[x] = project.nodes[x] as (typeof d.nodes)[string];
        d.printing.filaments = project.printing.filaments;
      });
      useApp.setState({ selection: [] });
    } else {
      roomForDesign();
      docStore.load(project);
      openedDesign(null, false);
      useApp.setState({ selection: [], fileName: null });
    }
    onlyIn('editor');
    remember({ project: docStore.project.id, tab: useTabs.getState().active, model: id, opening: openingNow(), now, sent, parts: now.parts.length > 1 });
    if (seen) viewportRef.current?.setCameraView(seen); else void fitWhenReady();
  } catch (e) {
    if (mine()) enterWorkspace('editor');
    toast(withDetails('The model could not be shown in the 3D Editor. It is still in the 3D Splitter.', e), 'error', 8000);
  } finally {
    clearTimeout(wait);
    if (me === going) useShared.setState({ busy: null });
  }
}

/** Whether the design on screen is a 3D model that the 3D Splitter can take: opened triangles, perhaps with exact shapes on them. */
export const isModel = (p: Project = docStore.project): boolean => p.rootIds.some((id) => p.nodes[id]!.kind === 'mesh' && p.nodes[id]!.visible);

/** The parts of the design with their colours, as they stand. */
function given(p: Project): Given[] {
  const { results, meshes } = useApp.getState();
  return p.rootIds.flatMap((id): Given[] => {
    const n = p.nodes[id]!, at = { matrix: [...transformToMatrix(n.transform)], colour: p.printing.filaments.find((f) => f.id === n.filamentId)?.hex ?? n.color };
    if (!n.visible || n.role === 'hole') return [];
    if (n.kind === 'mesh') return [{ ...at, node: n }];
    const m = meshes.get(results.get(id)?.meshKey ?? '');
    return m ? [{ ...at, positions: m.positions, indices: m.indices }] : [];
  });
}

/** From the 3D Editor to the 3D Splitter, with a model on screen. */
export async function toSplitter(seen: CameraView | null): Promise<void> {
  const me = ++going, p = docStore.project, tab = useTabs.getState().active, link = known().find((l) => l.project === p.id), source = files.get(p.id);
  const mine = (): boolean => me === going && inTab('splitter');
  const first = (sent: readonly Sent[]): CameraView | null => beside(seen, sent[0], p.nodes[sent[0]?.id ?? ''] as MeshNode | undefined, true);
  const wait = setTimeout(() => { if (mine()) useShared.setState({ busy: `Bringing “${p.name}” here…` }); }, 150);
  /** Both are the same from here on. */
  const same = (sent: Sent[], parts: boolean): void => remember({ project: p.id, tab, model: useModel.getState().id, opening: openingNow(), now: useModel.getState().now, sent, parts });
  const fresh = (): Sent[] => p.rootIds.filter((id) => p.nodes[id]!.visible).map((id) => sentOf('0', p.nodes[id]!, undefined, p.nodes));
  /** Opens a file as a new model; the one before stays in the list. False when it did not open. */
  const open = async (fileName: string, data: ArrayBuffer, unit: number): Promise<boolean> => {
    const was = openingNow();
    await openWith(fileName, p.name, data, ({ size, up }) => ({ version: 1, tallMm: size[up === 'y' ? 1 : 2] * unit, turns: up === 'y' ? 1 : 0, cuts: [], names: {} }));
    return openingNow() !== was && useModel.getState().phase === 'open';
  };
  const fromScratch = async (): Promise<void> => {
    const parts = given(p), bytes = await inWorker((a) => a.file(parts));
    if (!mine()) return;
    if (await open(`${p.name}.glb`, bytes.buffer as ArrayBuffer, 1000)) same(fresh(), false);
  };
  try {
    let model = link ?? null;
    if (model && !(model.opening === openingNow() && useModel.getState().phase !== 'none')) {
      // Closed since, or from before a reload: it is opened again with its steps.
      const listed = model.model !== null && useModel.getState().id !== model.model;
      ownTab('splitter');
      if (listed) await openKeptModel(model.model!);
      if (!mine()) return;
      if (useModel.getState().id === model.model && model.model !== null) Object.assign(model, { opening: openingNow(), tab, now: null });
      else model = null; // deleted from the list
    }
    const change: Change = model ? changeOf(p, model.sent, model.parts) : 'other';
    if (model) {
      ownTab('splitter');
      showModel();
      if (!(await modelRests('splitter')) || !mine()) return;
      const s = useModel.getState();
      if (model.parts) for (const x of model.sent) {
        const name = p.nodes[x.id]?.name.trim();
        if (name && name !== x.name && s.now.parts.some((q) => q.key === x.key)) { renamePart(x.key, name); x.name = name; }
      }
      if (change === 'none' || model.left === p) {
        // The steps that were made again after a reload are the ones the 3D Editor shows.
        model.now ??= s.now;
        const view = first(model.sent);
        if (view) lookAgain(view);
        return remember(model);
      }
      const plain = s.now.cuts.length === 0;
      if (plain && change !== 'other') {
        const moved = first(model.sent);
        if (await reshape(change.pose)) { same(fresh(), false); if (moved) lookAgain(moved); }
        return;
      }
      if (!plain) {
        useShared.setState({ busy: null });
        const use = await new Promise<boolean>((answer) => useShared.setState({ ask: { name: s.name, parts: s.now.parts.length, answer } }));
        useShared.setState({ ask: null });
        if (!use) { model.left = p; return; }
        if (!mine()) return;
      }
      if (change !== 'other') {
        // The file itself, turned or stretched: its picture stays sharp.
        if (await openChanged(change.pose)) same(fresh(), false);
        return;
      }
      return await fromScratch();
    }
    ownTab('splitter');
    const own = source ? changeOf(p, source.sent, false) : 'other';
    if (!source || own === 'other') return await fromScratch();
    const data = await source.file.arrayBuffer();
    if (!mine()) return;
    if (!(await open(source.file.name, data, source.unit)) || !mine()) return;
    if (own !== 'none' && !(await reshape(own.pose))) return;
    same(fresh(), false);
    const view = own === 'none' ? first(source.sent) : null;
    if (view) lookAgain(view);
  } catch (e) {
    if (mine()) showModel();
    toast(withDetails('The model could not be shown in the 3D Splitter. It is still in the 3D Editor.', e), 'error', 8000);
  } finally {
    clearTimeout(wait);
    if (me === going) useShared.setState({ busy: null });
  }
}
