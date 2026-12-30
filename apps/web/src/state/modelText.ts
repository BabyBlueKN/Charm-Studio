/**
 * Text on a model in the 3D Editor (docs/design/TEXT_ON_MODEL.md): which text is being changed, how it looks at this moment, and when it goes
 * into the design. Typing and dragging show the letters straight away; the part itself changes once there is a short pause.
 */
import * as Comlink from 'comlink';
import { create } from 'zustand';
import { mat4, newId, type Vec3 } from '@charm-studio/core';
import { modelTextDefaults as D } from '@charm-studio/defaults';
import { askedSize, defaultTextSpec, hasFixedPrintPart, isEffectivelyLocked, partAndInside, putTexts, resizedPart, rootOf, takeTextsOff, textsOf, transformToMatrix, type Ink, type MeshNode, type NodeId, type Project, type TextSpec, type WantedText } from '@charm-studio/document';
import type { MeshData } from '@charm-studio/kernel/browser';
import { TEXT_STOPS, textFrame, turnFor, type TextProblem, type TextShown } from '@charm-studio/mesh';
import type { PickHit } from '@charm-studio/render';
import { slotOf } from '../printing/printing';
import { fonts } from '../text/fonts';
import type { MadePart, TextedPart } from '../text/onModel';
import type { OnModelApi } from '../text/onModel.worker';
import { drawingRegions } from './artworkSources';
import { docStore, kernel, toast, useApp, viewportRef } from './app';

export interface ModelTextState {
  /** Waiting for a click on the place. */
  placing: boolean;
  /** The text being changed, and its part. `saved`: it is in the design. */
  nodeId: NodeId | null;
  draft: WantedText | null;
  saved: boolean;
  /** Shown and not in the design yet. */
  pending: boolean;
  /** How it looks, and the text it was made for. */
  shown: (TextShown & { of: WantedText }) | null;
  /** The part without this text, while the letters are somewhere else than in the design. */
  others: { id: NodeId; key: string; mesh: MeshData } | null;
  busy: boolean;
  problems: TextProblem[];
  thin: boolean;
  error: string | null;
  /** Changes of texts that were closed and could not be put on, one for each text of each part. Only the person opens one again. */
  unsaved: Unsaved[];
}
/** `base`: how that text was in the design at the time, '' when it was not there. As soon as it is anything else, this change is out of date. */
export interface Unsaved { key: string; nodeId: NodeId; draft: WantedText; base: string }
const CLOSED = { placing: false, nodeId: null, draft: null, saved: false, pending: false, shown: null, others: null, busy: false, problems: [], thin: false, error: null } satisfies Omit<ModelTextState, 'unsaved'>;
export const useModelText = create<ModelTextState>(() => ({ ...CLOSED, unsaved: [] }));
const get = useModelText.getState, set = useModelText.setState;

/** The worker, and what ends everything it was asked when it is stopped. */
let worker: { it: Worker; api: Comlink.Remote<OnModelApi>; over: Promise<never>; stop(): void } | null = null;
class Stopped extends Error {}
function working(): NonNullable<typeof worker> {
  if (worker) return worker;
  const it = new Worker(new URL('../text/onModel.worker.ts', import.meta.url), { type: 'module', name: 'text-on-model' });
  let end: (e: Error) => void;
  const over = new Promise<never>((_, no) => { end = no; });
  over.catch(() => undefined);
  return (worker = { it, api: Comlink.wrap<OnModelApi>(it), over, stop: () => { it.terminate(); worker = null; read.clear(); end(new Stopped()); } });
}
/** Whoever the worker works for: looking at the open text, a click, or the change of one text. `left`: nobody waits for it any more. */
interface Job { left: boolean }
/** What the worker was asked and has not answered, the oldest first: the jobs it is for. A model being read can be for several. */
const asked = new Set<Set<Job>>();
const nobody = (jobs: Set<Job>): boolean => [...jobs].every((j) => j.left);
/** The worker was stopped because of something else: this is still wanted, and can be asked again. */
class AskAgain extends Stopped {}
async function ask<T>(job: Job | Set<Job>, what: (api: Comlink.Remote<OnModelApi>) => Promise<T>): Promise<T> {
  const w = working(), jobs = job instanceof Set ? job : new Set([job]);
  asked.add(jobs);
  if (nobody(jobs)) watch([jobs]);
  try { return await Promise.race([what(w.api), w.over]); } catch (e) { throw e instanceof Stopped && !nobody(jobs) ? new AskAgain() : e; } finally { asked.delete(jobs); }
}
/**
 * What nobody waits for is let finish, which mostly is soon and saves reading the model again. When it is still going on after a while, the
 * worker is stopped. As long as it only waits behind something that is wanted, it does no harm.
 */
function watch(list: Set<Job>[]): void {
  const w = worker;
  setTimeout(() => {
    const [first] = asked, still = list.filter((m) => asked.has(m) && nobody(m));
    if (worker !== w || !still.length) return;
    if (nobody(first!)) w?.stop(); else watch(still);
  }, D.stopAfterMs);
}
/** What goes on now, one of each kind: 'look', 'pick', or the part and text that is changed. */
const going = new Map<string, Job>();
/** Nobody waits for these any more. Other jobs go on. */
function cancel(...keys: string[]): void {
  for (const k of keys) { const j = going.get(k); if (j) j.left = true; going.delete(k); }
  const list = [...asked].filter(nobody);
  if (list.length) watch(list);
}
/** A new job takes the place of the one of its kind that was going on. */
function begin(key: string): Job {
  cancel(key);
  const job: Job = { left: false };
  going.set(key, job);
  return job;
}
const end = (key: string, job: Job): void => { if (going.get(key) === job) going.delete(key); };
let look = begin('look');
/** A copied part has texts with the same ids, so the part belongs to the name. */
const keyOf = (id: NodeId, textId: string): string => `${id} ${textId}`;
const stored = (p: Project, id: NodeId, textId: string): WantedText | undefined => textsOf(p.nodes[id]).find((t) => t.id === textId);

/** Goes up with every undo, redo and opened design: what was planned before that is not put into the design any more. */
let turn = 0;
/** Everything of a part that a text is made from. Its place in the world is not. */
const stateOf = (p: Project, id: NodeId): unknown[] => { const n = p.nodes[id]; return !n ? [] : n.kind === 'mesh' ? [n.positions, n.indices, n.paint?.of, JSON.stringify(n.paint?.colours), n.texts, n.filamentId, n.color] : [JSON.stringify(partAndInside(p, id).map((x, i) => (i ? x : { ...x, transform: null, name: '', visible: true, locked: false })))]; };
const same = (a: readonly unknown[], b: readonly unknown[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/** What the worker has read of a part, and of which state of it. Our own changes leave the model under the letters as it was. */
const read = new Map<NodeId, { of: unknown[]; key: string; ready: Promise<unknown>; jobs: Set<Job> }>();
/** Reads a part, once for each state. Gives the name the worker knows it by. */
async function load(id: NodeId, job: Job): Promise<string> {
  const p = docStore.project, n = p.nodes[id], of = stateOf(p, id), had = read.get(id);
  if (!n) throw new Stopped();
  if (had && same(had.of, of)) { had.jobs.add(job); await had.ready; return had.key; }
  const key = newId(), jobs = new Set([job]), ready = n.kind === 'mesh' ? ask(jobs, (w) => w.mesh(key, n)) : (async () => {
    const still = { ...p, nodes: { ...p.nodes, [id]: { ...n, transform: { position: [0, 0, 0], rotation: [0, 0, 0], mirror: [false, false, false] } } } } as Project;
    const [mesh] = await kernel.exportMeshes(still, [id]);
    if (!mesh) throw new Error('This part has no surface yet.');
    await ask(jobs, (w) => w.solid(key, mesh.positions, mesh.indices));
    return true;
  })();
  read.clear(); // the worker keeps two; one here is enough to be sure that it still has it
  read.set(id, { of, key, ready, jobs });
  try {
    if (!(await ready)) toast('This model was changed after its text was made. That text is part of it now. You can put new text on it.', 'info', 7000);
  } catch (e) { if (read.get(id)?.key === key) read.delete(id); throw e; }
  return key;
}
/** The texts of a part that can still be changed. */
async function living(id: NodeId, job: Job): Promise<WantedText[]> {
  await load(id, job);
  return (await read.get(id)?.ready) ? textsOf(docStore.project.nodes[id]) : [];
}
/**
 * Makes the texts of a part and puts them into the design, in one go: `list` says which, from those that are there. When the part changes
 * meanwhile, it is made again on the part as it is then. After an undo, a redo or another design nothing is put in. False then.
 */
async function make(job: Job, id: NodeId, plan: number, list: (now: WantedText[]) => WantedText[] | null, put: (made: TextedPart, list: WantedText[]) => void): Promise<boolean> {
  for (let go = 0; go < 5; go++) try {
    const now = await living(id, job), of = stateOf(docStore.project, id), had = read.get(id), node = docStore.project.nodes[id];
    if (plan !== turn || !node) return false;
    if (!had || !same(had.of, of)) continue;
    const next = list(now)?.map((t): WantedText => (t.colour?.filamentId && !docStore.project.printing.filaments.some((f) => f.id === t.colour!.filamentId) ? { ...t, colour: { ...t.colour, filamentId: null } } : t));
    if (!next) return false;
    // What the part was before its first text comes back with the last one, but not once the model was changed: that would take the change back.
    const texts = node.kind === 'mesh' ? node.texts : undefined, was = node.kind !== 'mesh' ? partAndInside(docStore.project, id) : (await had.ready) ? texts?.plain.was : undefined, as = newId();
    const made: MadePart = next.length ? await ask(job, (w) => w.make(had.key, next, bodyOf(id), was, askedSize(texts), as)) : { texted: null, problems: [] };
    if (plan !== turn) return false;
    if (!same(stateOf(docStore.project, id), of)) continue;
    if (made.by && was && made.texted?.texts) { const { was: _, ...plain } = made.texted.texts.plain, grown = resizedPart(docStore.project, was, made.by); made.texted.texts = { ...made.texted.texts, plain: { ...plain, ...(grown && { was: grown }) } }; }
    put(made, next);
    // Its own letters are the only thing that changed: the model under them is what was read.
    if (made.texted) read.set(id, { of: stateOf(docStore.project, id), key: made.by ? as : had.key, ready: Promise.resolve(true), jobs: new Set() });
    return true;
  } catch (e) { if (!(e instanceof AskAgain)) throw e; }
  throw new Error('The part keeps changing, so the text could not be made. Try it again.');
}

const matrixOf = (id: NodeId): number[] => transformToMatrix(docStore.project.nodes[id]!.transform);
/** A place in the world, in the part's own coordinates. */
function localPlace(id: NodeId, point: Vec3, normal: Vec3): { point: Vec3; normal: Vec3 } {
  const back = mat4.invertRigid(matrixOf(id)), at = mat4.transformPoint(back, point), end = mat4.transformPoint(back, [point[0] + normal[0], point[1] + normal[1], point[2] + normal[2]]), way = end.map((v, d) => v - at[d]!) as Vec3, l = Math.hypot(...way) || 1;
  return { point: at, normal: way.map((v) => v / l) as Vec3 };
}
/**
 * The way the part looks at a click, over the size of a letter: on the flank of a small fold the text would lie askew. Places round it are
 * looked at from the same side; what faces elsewhere, such as the next side of a box, does not count.
 */
function facing(id: NodeId, hit: PickHit, letterMm: number): Vec3 {
  const vp = viewportRef.current, own = hit.smooth ?? hit.normal;
  if (!vp) return own;
  const frame = textFrame({ normal: own, turnDeg: 0 }), box = vp.renderer.domElement.getBoundingClientRect(), r = 0.6 * letterMm, sum = [...own];
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6, far = i % 2 ? r : r / 2, at = hit.point.map((v, d) => v + far * (Math.cos(a) * frame.x[d]! + Math.sin(a) * frame.y[d]!)) as Vec3, [x, y] = vp.screenPoint(at), beside = vp.pick({ clientX: box.left + x, clientY: box.top + y }, true, id);
    if (!beside || Math.hypot(...beside.point.map((v, d) => v - hit.point[d]!)) > 2 * r) continue;
    const n = beside.smooth ?? beside.normal;
    if (n[0] * own[0] + n[1] * own[1] + n[2] * own[2] > 0.3) for (let d = 0; d < 3; d++) sum[d]! += n[d]!;
  }
  const l = Math.hypot(...sum);
  return sum.map((v) => v / l) as Vec3;
}
/** The colour of a part itself. One with a text in a colour of its own keeps it as its first colour. */
const bodyOf = (id: NodeId): Ink => { const p = docStore.project, n = p.nodes[id]!, slot = slotOf(p, id); return n.kind === 'mesh' && n.paint && n.texts?.plain.colours === 0 ? { ...n.paint.colours[0]! } : { hex: slot?.hex ?? p.nodes[id]!.color, filamentId: slot?.id ?? null }; };

/** Why there can be no text on this part; null when there can. */
export function whyNoText(p: Project, id: NodeId): string | null {
  const n = p.nodes[id];
  if (!n) return 'Click a part.';
  if (hasFixedPrintPart(p, id)) return n.kind === 'stamp' ? 'A stamp has text of its own: use Text in the tools.' : 'Parts of a cookie set keep their shape. Text goes on other parts.';
  if (n.role === 'hole') return 'This is a hole. Text goes on a solid part.';
  if (isEffectivelyLocked(p, id)) return 'This part is locked. Unlock it in the list of parts first.';
  return null;
}

export function startPlacing(): void {
  if (get().placing) return stopPlacing();
  finish();
  useApp.setState({ tool: 'select' });
  set({ placing: true });
}
export const stopPlacing = (): void => { if (get().placing) set({ placing: false }); };

/** The size of the nozzle the letters are printed with, mm. */
export const nozzleMm = (): number => docStore.project.printing.printer?.nozzles[0]?.diameterMm ?? D.nozzleMm;
const thinnest = (): number => D.lineWidths * D.lineRatio * nozzleMm();

/** A click on the view. True when it was for the text and nothing else is to happen. */
export function textPick(hit: PickHit | null): boolean {
  const s = get();
  cancel('pick');
  if (s.placing) {
    if (!hit || hit.inner) { toast('Click on a part, at the place for the text.', 'info'); return true; }
    const id = rootOf(docStore.project, hit.id), why = whyNoText(docStore.project, id);
    if (why) toast(why, 'info', 6000); else void placeAt(id, hit);
    return true;
  }
  const id = hit ? rootOf(docStore.project, hit.id) : null, n = id ? docStore.project.nodes[id] : undefined;
  if (s.draft && id !== s.nodeId) finish();
  if (hit && n?.kind === 'mesh' && n.texts && !n.locked && useApp.getState().selection.length <= 1) {
    const job = begin('pick');
    void (async () => {
      const list = await living(n.id, job), found = list.length ? await ask(job, (w) => w.at(read.get(n.id)!.key, list, localPlace(n.id, hit.point, hit.normal).point)) : null;
      if (job.left || docStore.project.nodes[n.id] !== n) return;
      if (found) openText(n.id, found);
      else if (get().nodeId === n.id) finish();
    })().catch((e) => { if (!job.left) failed(e); }).finally(() => end('pick', job));
    if (s.draft) return true;
  }
  return false;
}

const failed = (e: unknown): void => { if (e instanceof Stopped) return set({ busy: false }); console.warn(e); set({ busy: false, error: e instanceof Error ? e.message : String(e) }); };

let words: TextSpec | null = null;
async function placeAt(id: NodeId, hit: PickHit): Promise<void> {
  const place = localPlace(id, hit.point, facing(id, hit, words?.capHeightMm ?? D.capHeightMm)), n = docStore.project.nodes[id]!, mirrored = n.transform.mirror.filter(Boolean).length % 2 === 1;
  const up = localPlace(id, [0, 0, 0], [0, 0, 1]).normal, back = localPlace(id, [0, 0, 0], [0, 1, 0]).normal;
  // The text stands upright as it is seen; on a top it reads from the front.
  const turn = turnFor(place.normal, Math.abs(hit.normal[2]) > 0.9 ? back : up);
  const text: TextSpec = { ...(words ?? { ...defaultTextSpec('Text', D.fontId, D.fontName), capHeightMm: D.capHeightMm }), align: 'center', vAlign: 'middle', thicken: { enabled: false, minStrokeMm: thinnest(), minGapMm: 0 } };
  if ((docStore.project.nodes[id] as MeshNode).texts && textsOf(docStore.project.nodes[id]).length >= D.limits.textsPerPart) return toast(`A part can have ${D.limits.textsPerPart} texts at most.`, 'info');
  useApp.setState({ selection: [id] });
  const draft: WantedText = { id: newId(), text, regions: [], ...place, turnDeg: mirrored ? -turn : turn, raised: true, depthMm: D.depthMm.raised, colour: null, ...(mirrored && { mirrored: true }) };
  set({ ...CLOSED, nodeId: id, draft });
  // The word stands there at once, so that its place and size can be seen; what is typed over it straight away is the same undo step.
  changeText({ text: { ...text } }, { key: 'words' });
}

export function openText(id: NodeId, textId: string): void {
  const draft = textsOf(docStore.project.nodes[id]).find((t) => t.id === textId);
  if (!draft || (get().draft?.id === textId && get().nodeId === id)) return;
  finish();
  drawn.set(draft.text, draft.regions);
  useApp.setState({ selection: [id] });
  set({ ...CLOSED, nodeId: id, draft, saved: true });
  void refreshShown();
}

/** Done with this text: what is still waiting goes into the design first. */
export function finish(): void {
  const s = get();
  if (s.draft && s.pending && s.nodeId) {
    clearTimeout(timer);
    if (broken?.of === s.draft) leave(s.nodeId, broken.draft); else void commit();
  }
  cancel('pick');
  look = begin('look');
  if (s.draft && s.draft.drawing === undefined) words = { ...s.draft.text, content: words?.content ?? 'Text' };
  set({ ...CLOSED });
}

/** The outlines that belong to the settings of a text. A size being dragged shows the old ones larger or smaller, and those never go into the design. */
const drawn = new WeakMap<TextSpec, WantedText['regions']>();
let timer: ReturnType<typeof setTimeout> | undefined, step = '', letters = 0;
/** `key`: changes with the same one, one after the other, are one undo step. `live`: still being dragged, so not into the design yet. */
export function changeText(patch: Partial<Omit<WantedText, 'id'>>, { key = '', live = false }: { key?: string; live?: boolean } = {}): void {
  const s = get();
  if (!s.draft || !s.nodeId) return;
  const next = { ...s.draft, ...patch };
  step = key;
  clearTimeout(timer);
  if (patch.text && patch.text !== s.draft.text) {
    // Another size of the same letters shows at once; the font has the last word.
    const k = patch.text.capHeightMm / s.draft.text.capHeightMm, own = ++letters;
    if (k !== 1) next.regions = next.regions.map((g) => ({ outer: g.outer.map(([x, y]) => [x * k, y * k]), holes: g.holes.map((h) => h.map(([x, y]) => [x * k, y * k])) }));
    if (next.drawing !== undefined) {
      // A drawing has no font to ask: it is as large as it is made.
      drawn.set(next.text, next.regions);
      set({ draft: next, pending: true, error: null });
      void refreshShown();
      if (!live) later();
      return;
    }
    set({ draft: next, pending: true, error: null });
    if (!live || k === 1) void outlines(next.text, own);
    else if (next.regions.length) void refreshShown();
    return;
  }
  set({ draft: next, pending: true, error: null });
  if ('colour' in patch && Object.keys(patch).length === 1) { if (!live) later(0); return; }
  void refreshShown();
  if (!live) later();
}
const PAUSE_MS = 450;
const later = (ms = PAUSE_MS): void => { clearTimeout(timer); timer = setTimeout(() => void commit(), ms); };

/** A drawing in place of the words, from a file or a shape of the library. The place, colour and height stay. */
export async function takeDrawing(name: string, open: () => Promise<File>): Promise<void> {
  const own = ++letters, id = get().draft?.id;
  set({ busy: true, error: null });
  try {
    const high = get().draft?.drawing === undefined ? D.drawing.heightMm : get().draft!.text.capHeightMm, regions = (await drawingRegions(await open(), high)) as WantedText['regions'], s = get();
    if (own !== letters || !s.draft || s.draft.id !== id) return;
    const text = { ...s.draft.text, capHeightMm: high, curve: { ...s.draft.text.curve, mode: 'none' as const } };
    clearTimeout(timer);
    drawn.set(text, regions);
    step = 'drawing';
    set({ draft: { ...s.draft, text, regions, drawing: name.slice(0, 200) }, pending: true, thin: false, busy: false });
    void refreshShown();
    later();
  } catch (e) { if (own === letters && get().draft?.id === id) failed(e); }
}
/** Words again in place of a drawing. */
export function backToWords(): void {
  const { draft } = get();
  if (draft?.drawing === undefined) return;
  const { drawing: _, ...rest } = draft;
  set({ draft: rest });
  changeText({ text: { ...draft.text, capHeightMm: words?.capHeightMm ?? D.capHeightMm }, regions: [] }, { key: 'words' });
}

async function outlines(text: TextSpec, own: number): Promise<void> {
  // A drawing has its outlines; there is no font to ask.
  if (get().draft?.drawing !== undefined) return later();
  try {
    const empty = !text.content.trim(), art = empty ? null : await fonts().outlines(text.fontId, text), s = get();
    if (own !== letters || !s.draft) return;
    if (!art?.regions.length) return set({ error: empty ? 'Type a word or a name.' : art!.notes.find((n) => n.severity === 'error')?.message ?? 'This font cannot draw these letters.', shown: null });
    const missing = art.notes.find((n) => n.severity === 'error');
    if (missing) return set({ error: missing.message });
    drawn.set(text, art.regions as WantedText['regions']);
    set({ draft: { ...s.draft, regions: art.regions as WantedText['regions'] }, thin: art.notes.some((n) => /thin/.test(n.code)) });
    void refreshShown();
    later();
  } catch (e) { if (own === letters) failed(e); }
}

let showing = false, again = false;
/** Has the letters drawn for the text as it is now. While one picture is being made only the newest after it is kept. */
async function refreshShown(): Promise<void> {
  if (showing) { again = true; return; }
  showing = true;
  try {
    do {
      again = false;
      const { draft, nodeId, pending } = get();
      if (!draft || !nodeId || !draft.regions.length) return;
      const other = (): boolean => get().draft?.id !== draft.id || get().nodeId !== nodeId;
      const key = await load(nodeId, look), { colour: _, ...outline } = draft;
      if (other()) { again = !!get().draft; continue; } // closed while the model was read
      const shown = await ask(look, (w) => w.show(key, outline, pending));
      if (other()) { again = !!get().draft; continue; }
      // No room there: the letters that were there last go along, so that there is something to hold.
      set({ problems: shown.problems, ...((shown.indices.length || !get().shown) && { shown: { ...shown, of: draft } }) });
      const s = get(), n = docStore.project.nodes[nodeId];
      if (s.saved && s.pending && !s.others && n?.kind === 'mesh' && n.texts) {
        const colours = docStore.project.printing.filaments, palette = (n.paint?.colours ?? [bodyOf(nodeId)]).map((c) => colours.find((f) => f.id === c.filamentId)?.hex ?? c.hex);
        const mesh = await ask(look, (w) => w.others(key, n, textsOf(n).filter((t) => t.id !== draft.id), bodyOf(nodeId), palette));
        if (!other() && get().pending) set({ others: { id: nodeId, key: `without-${newId()}`, mesh } });
      }
    } while (again);
  } catch (e) { failed(e); if (e instanceof Stopped) setTimeout(() => void refreshShown()); } finally { showing = false; }
}

let making: Promise<void> = Promise.resolve();
/** The change that is open and could not be put on. `of`: the state of the panel it was made from. */
let broken: { of: WantedText; draft: WantedText } | null = null;
/** A change that could not be put on and is not open any more. */
function leave(nodeId: NodeId, draft: WantedText): void {
  const key = keyOf(nodeId, draft.id), p = docStore.project;
  if (p.nodes[nodeId]) set({ unsaved: [...get().unsaved.filter((u) => u.key !== key), { key, nodeId, draft, base: JSON.stringify(stored(p, nodeId, draft.id) ?? '') }] });
}
export const leaveIt = (u: Unsaved): void => set({ unsaved: get().unsaved.filter((o) => o !== u) });
export function openUnsaved(u: Unsaved): void {
  const why = whyNoText(docStore.project, u.nodeId);
  if (why) return toast(why, 'info', 6000);
  finish();
  if (!get().unsaved.includes(u)) return; // a newer change of the same text was open
  leaveIt(u);
  drawn.set(u.draft.text, u.draft.regions);
  useApp.setState({ selection: [u.nodeId], tool: 'select' });
  set({ ...CLOSED, nodeId: u.nodeId, draft: u.draft, saved: !!stored(docStore.project, u.nodeId, u.draft.id), pending: true });
  void refreshShown();
  later();
}

function commit(): Promise<void> {
  const { draft: of, nodeId: id, error } = get(), key = step, plan = turn;
  if (!of || !id || !of.regions.length || error) return Promise.resolve();
  // A newer change of the same text takes the place of every one before. Those of other texts are still wanted.
  const name = keyOf(id, of.id), job = begin(name);
  look = begin('look');
  set({ unsaved: get().unsaved.filter((u) => u.key !== name) });
  return (making = making.then(async () => {
    if (plan !== turn) return end(name, job);
    const mine = (): boolean => plan === turn && get().nodeId === id && get().draft?.id === of.id;
    /** It was not put on. With a newer change on its way this one does not matter. */
    const not = (draft: WantedText, error: string | null): void => {
      if (job.left || (mine() && get().draft !== of && get().pending)) return;
      if (!mine() || get().draft !== of) return leave(id, draft); // closed, or opened again as it is in the design
      if (error) { broken = { of, draft }; set({ error }); }
    };
    let draft = of;
    if (mine()) set({ busy: true });
    try {
      const regions = drawn.get(of.text) ?? (of.drawing !== undefined ? of.regions : ((await fonts().outlines(of.text.fontId, of.text)).regions as WantedText['regions']));
      if (!regions.length) return;
      if (regions !== of.regions) draft = { ...of, regions };
      const thin = draft.drawing !== undefined && await ask(job, (w) => w.thin(draft.regions, thinnest()));
      let known = false;
      await make(job, id, plan, (now) => { known = now.some((t) => t.id === draft.id); return known ? now.map((t) => (t.id === draft.id ? draft : t)) : [...now, draft]; }, (made) => {
        const own = made.problems.filter((p) => p.id === draft.id).map((p) => p.problem);
        if (mine() && get().draft === of) set({ problems: own, ...(draft.drawing !== undefined && { thin }) });
        if (!made.texted) return not(draft, stops(own) ? null : 'Another text on this part does not fit any more. Move that one, or make it less deep.');
        putTexts(docStore, id, made.texted, known ? 'Change text' : 'Add text', { coalesceKey: `text ${draft.id} ${key}` });
        if (!mine()) return;
        const fresh = get().draft !== of && !get().pending ? stored(docStore.project, id, of.id) : undefined;
        set({ saved: true, ...(get().draft === of && { pending: false }), ...(fresh && { draft: fresh }) });
        if (fresh) { drawn.set(fresh.text, fresh.regions); void refreshShown(); } // opened again before this was in the design
      });
    } catch (e) { if (!(e instanceof Stopped)) { console.warn(e); not(draft, e instanceof Error ? e.message : String(e)); } } finally { if (mine()) set({ busy: false }); end(name, job); }
  }));
}

export function deleteText(id: NodeId, textId: string): void {
  const plan = turn;
  clearTimeout(timer);
  set({ ...CLOSED });
  const name = keyOf(id, textId), job = begin(name);
  look = begin('look');
  making = making.then(async () => {
    try {
      await make(job, id, plan, (now) => (now.some((t) => t.id === textId) ? now.filter((t) => t.id !== textId) : null), (made, left) => {
        docStore.endCoalesce();
        if (!left.length) takeTextsOff(docStore, id);
        else if (made.texted) putTexts(docStore, id, made.texted, 'Delete text');
        else toast('Another text on this part does not fit any more, so this one was not deleted. Move that one first.', 'warning', 7000);
      });
    } catch (e) { if (!(e instanceof Stopped)) toast(e instanceof Error ? e.message : String(e), 'warning'); } finally { end(name, job); }
  });
}

/**
 * The letters flat, straight over the place: there at once, while the worker still lays them on the surface. Null when those shown are the
 * right ones, moved, turned or sized at most.
 */
export function flatLetters(s: ModelTextState): { outlines: WantedText['regions']; place: ReturnType<typeof textFrame> & { point: Vec3 }; mirrored: boolean; liftMm: number } | null {
  const { draft, shown } = s;
  if (!draft?.regions.length || !s.pending) return null;
  const like = (t: WantedText): string => JSON.stringify([t.drawing, { ...t.text, capHeightMm: 0 }, t.mirrored]);
  if (shown && (shown.of.regions === draft.regions || like(shown.of) === like(draft))) return null;
  return { outlines: draft.regions, place: { ...textFrame(draft), point: draft.point }, mirrored: !!draft.mirrored, liftMm: draft.raised ? draft.depthMm : 0 };
}

/** Where the letters are drawn: where they were made, or carried along stiffly until those for the new place are ready. */
export function ghostMatrix(s: ModelTextState): number[] | null {
  if (!s.nodeId || !s.draft || !s.shown || !docStore.project.nodes[s.nodeId]) return null;
  const world = matrixOf(s.nodeId), a = s.shown.of, b = s.draft;
  if (a === b) return world;
  const from = textFrame(a), to = textFrame(b), k = b.text.capHeightMm / a.text.capHeightMm, cols = [0, 1, 2].map((c) => [0, 1, 2].map((r) => (to.x[r]! * from.x[c]! + to.y[r]! * from.y[c]! + b.normal[r]! * a.normal[c]!) * k));
  const move = [0, 1, 2].map((r) => b.point[r]! - cols.reduce((sum, c, i) => sum + c[r]! * a.point[i]!, 0));
  return mat4.multiply(world, [...cols[0]!, 0, ...cols[1]!, 0, ...cols[2]!, 0, ...move, 1]);
}

/** The text goes to where the pointer is on its part. */
export function dragText(ev: { clientX: number; clientY: number }): void {
  const s = get(), hit = s.nodeId ? viewportRef.current?.pick(ev, true, s.nodeId) : null;
  if (!hit || !s.nodeId) return;
  changeText(localPlace(s.nodeId, hit.point, facing(s.nodeId, hit, s.draft?.text.capHeightMm ?? D.capHeightMm)), { key: 'move', live: true });
}
/** The pointer was let go: now it goes into the design. */
export function dragDone(): void {
  docStore.endCoalesce();
  const { draft } = get();
  if (draft && !drawn.has(draft.text)) void outlines(draft.text, ++letters); else later(0);
}
export const stops = (problems: readonly TextProblem[]): boolean => problems.some((p) => TEXT_STOPS.includes(p));

// Whatever happens to the design from elsewhere wins: undo, another design, the part or its selection gone.
docStore.subscribe((p, kind) => {
  const s = get();
  if (kind !== 'edit') { turn++; letters++; cancel(...going.keys()); look = begin('look'); clearTimeout(timer); }
  const still = kind === 'load' ? [] : s.unsaved.filter((u) => p.nodes[u.nodeId] && JSON.stringify(stored(p, u.nodeId, u.draft.id) ?? '') === u.base);
  if (still.length < s.unsaved.length) set({ unsaved: still });
  if (kind === 'load') { read.clear(); set({ ...CLOSED }); words = null; return; }
  if (s.draft && s.nodeId && kind !== 'edit') {
    const now = textsOf(p.nodes[s.nodeId]).find((t) => t.id === s.draft!.id);
    if (!now) set({ ...CLOSED });
    else { drawn.set(now.text, now.regions); set({ draft: now, pending: false, busy: false, others: null, saved: true, error: null }); void refreshShown(); }
  }
  // A part that was resized otherwise than its letters can be: they are made again in their own shape, as part of that same step.
  if (kind === 'edit') for (const n of Object.values(p.nodes)) if (n.kind === 'mesh' && n.texts?.stretched && !seen.has(n.texts)) { seen.add(n.texts); void unstretch(n.id, n.texts, docStore.historyMark()); }
});
const seen = new WeakSet<object>();
async function unstretch(id: NodeId, of: object, step: object | undefined): Promise<void> {
  const still = (): boolean => { const n = docStore.project.nodes[id]; return n?.kind === 'mesh' && n.texts === of; };
  try {
    // Whatever was undone since, as long as these are the letters that are there.
    for (let go = 0; still() && go < 3; ) { const name = `fit ${id}`, job = begin(name); try { if (await make(job, id, turn, (now) => (still() ? now : null), ({ texted }) => {
      if (!texted) return toast('The text does not fit on the part in its new shape. Move it or make it smaller.', 'warning', 7000);
      // Something else was done since: then it is a step of its own, or undoing that would take the letters along.
      putTexts(docStore, id, texted, 'Make the text again', { amendLast: docStore.historyMark() === step });
      toast('The letters keep their own size and shape.', 'info');
    })) return; } catch (e) { if (!(e instanceof Stopped)) throw e; go++; } finally { end(name, job); } }
  } catch (e) { toast(e instanceof Error ? e.message : String(e), 'warning'); }
}
useApp.subscribe((s, was) => { const t = get(); if (s.selection !== was.selection && t.nodeId && !(s.selection.length === 1 && s.selection[0] === t.nodeId)) finish(); if (s.tool !== was.tool && s.tool !== 'select') { stopPlacing(); finish(); } });
