/**
 * Text on a model in the 3D Editor (docs/design/TEXT_ON_MODEL.md): which text is being changed, how it looks at this moment, and when it goes
 * into the design. Typing and dragging show the letters straight away; the part itself changes once there is a short pause.
 */
import * as Comlink from 'comlink';
import { create } from 'zustand';
import { mat4, newId, type Vec3 } from '@charm-studio/core';
import { modelTextDefaults as D } from '@charm-studio/defaults';
import { defaultTextSpec, hasFixedPrintPart, isEffectivelyLocked, partAndInside, putTexts, rootOf, takeTextsOff, textsOf, transformToMatrix, type Ink, type MeshNode, type NodeId, type Project, type TextSpec, type WantedText } from '@charm-studio/document';
import type { MeshData } from '@charm-studio/kernel/browser';
import { TEXT_STOPS, textFrame, turnFor, type TextProblem, type TextShown } from '@charm-studio/mesh';
import type { PickHit } from '@charm-studio/render';
import { slotOf } from '../printing/printing';
import { fonts } from '../text/fonts';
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
}
const CLOSED = { placing: false, nodeId: null, draft: null, saved: false, pending: false, shown: null, others: null, busy: false, problems: [], thin: false, error: null } satisfies ModelTextState;
export const useModelText = create<ModelTextState>(() => ({ ...CLOSED }));
const get = useModelText.getState, set = useModelText.setState;

let worker: Comlink.Remote<OnModelApi> | null = null;
const api = (): Comlink.Remote<OnModelApi> => (worker ??= Comlink.wrap<OnModelApi>(new Worker(new URL('../text/onModel.worker.ts', import.meta.url), { type: 'module', name: 'text-on-model' })));

/** What the worker has read of a part, and of which state of it. Our own changes leave the model under the letters as it was. */
const read = new Map<NodeId, { of: string; key: string; ready: Promise<unknown> }>();
const stateOf = (p: Project, id: NodeId): string => { const n = p.nodes[id]; return n?.kind === 'mesh' ? `${n.positions.length} ${n.indices.length} ${n.texts?.plain.sum ?? ''} ${tail(n.positions)}` : JSON.stringify(partAndInside(p, id).map((x, i) => (i ? x : { ...x, transform: null, name: '', color: '', filamentId: null, visible: true, locked: false }))); };
/** Enough of a long text to tell two apart: pieces of it, evenly spread. */
const tail = (s: string): string => { let out = ''; for (let i = 0; i < 64; i++) out += s.slice(Math.floor((i * s.length) / 64), Math.floor((i * s.length) / 64) + 12); return out; };
/** Reads a part, once for each state. Gives the name the worker knows it by. */
async function load(id: NodeId): Promise<string> {
  const p = docStore.project, n = p.nodes[id]!, of = stateOf(p, id), had = read.get(id);
  if (had?.of === of) { await had.ready; return had.key; }
  const key = newId(), ready = n.kind === 'mesh' ? api().mesh(key, n) : (async () => {
    const still = { ...p, nodes: { ...p.nodes, [id]: { ...n, transform: { position: [0, 0, 0], rotation: [0, 0, 0], mirror: [false, false, false] } } } } as Project;
    const [mesh] = await kernel.exportMeshes(still, [id]);
    if (!mesh) throw new Error('This part has no surface yet.');
    await api().solid(key, mesh.positions, mesh.indices);
    return true;
  })();
  read.clear(); // the worker keeps two; one here is enough to be sure that it still has it
  read.set(id, { of, key, ready });
  try {
    if (!(await ready)) toast('This model was changed after its text was made. That text is part of it now. You can put new text on it.', 'info', 7000);
  } catch (e) { read.delete(id); throw e; }
  return key;
}
/** The texts of a part that can still be changed. */
async function living(id: NodeId): Promise<WantedText[]> {
  await load(id);
  return (await read.get(id)!.ready) ? textsOf(docStore.project.nodes[id]) : [];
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
  if (s.placing) {
    if (!hit) { toast('Click on a part, at the place for the text.', 'info'); return true; }
    const id = rootOf(docStore.project, hit.id), why = whyNoText(docStore.project, id);
    if (why) toast(why, 'info', 6000); else void placeAt(id, hit);
    return true;
  }
  const id = hit ? rootOf(docStore.project, hit.id) : null, n = id ? docStore.project.nodes[id] : undefined;
  if (s.draft && id !== s.nodeId) finish();
  if (hit && n?.kind === 'mesh' && n.texts && !n.locked && useApp.getState().selection.length <= 1) {
    void (async () => {
      const list = await living(n.id), found = list.length ? await api().at(read.get(n.id)!.key, list, localPlace(n.id, hit.point, hit.normal).point) : null;
      if (docStore.project.nodes[n.id] !== n) return;
      if (found) openText(n.id, found);
      else if (get().nodeId === n.id) finish();
    })().catch(failed);
    if (s.draft) return true;
  }
  return false;
}

const failed = (e: unknown): void => { console.warn(e); set({ busy: false, error: e instanceof Error ? e.message : String(e) }); };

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
  changeText({ text });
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
  if (s.draft && s.pending && s.nodeId) { clearTimeout(timer); void commit(); }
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
      const key = await load(nodeId), { colour: _, ...outline } = draft, shown = await api().show(key, outline, pending);
      if (get().draft?.id !== draft.id) { again = !!get().draft; continue; }
      // No room there: the letters that were there last go along, so that there is something to hold.
      set({ problems: shown.problems, ...((shown.indices.length || !get().shown) && { shown: { ...shown, of: draft } }) });
      const s = get(), n = docStore.project.nodes[nodeId];
      if (s.saved && s.pending && !s.others && n?.kind === 'mesh' && n.texts) {
        const colours = docStore.project.printing.filaments, palette = (n.paint?.colours ?? [bodyOf(nodeId)]).map((c) => colours.find((f) => f.id === c.filamentId)?.hex ?? c.hex);
        const mesh = await api().others(key, n, textsOf(n).filter((t) => t.id !== draft.id), bodyOf(nodeId), palette);
        if (get().draft?.id === draft.id && get().pending) set({ others: { id: nodeId, key: `without-${newId()}`, mesh } });
      }
    } while (again);
  } catch (e) { failed(e); } finally { showing = false; }
}

let making: Promise<void> = Promise.resolve();
function commit(): Promise<void> {
  const { draft, nodeId, error } = get(), key = step;
  if (!draft || !nodeId || !draft.regions.length || error) return Promise.resolve();
  return (making = making.then(async () => {
    try {
      const regions = drawn.get(draft.text) ?? ((await fonts().outlines(draft.text.fontId, draft.text)).regions as WantedText['regions']);
      if (regions.length) await store(nodeId, regions === draft.regions ? draft : { ...draft, regions }, key, draft);
    } catch (e) { failed(e); }
  }));
}
/** `asked`: the state of the panel this was made for. */
async function store(id: NodeId, draft: WantedText, step: string, asked: WantedText): Promise<void> {
  const mine = (): boolean => get().draft?.id === draft.id;
  if (mine()) set({ busy: true });
  try {
    const epoch = docStore.loadEpoch, list = await living(id), before = docStore.project.nodes[id], key = read.get(id)?.key;
    if (!before || !key) return;
    const known = list.some((t) => t.id === draft.id), next = known ? list.map((t) => (t.id === draft.id ? draft : t)) : [...list, draft];
    const was = before.kind === 'mesh' ? before.texts?.plain.was : partAndInside(docStore.project, id);
    const made = await api().make(key, next, bodyOf(id), was);
    if (docStore.loadEpoch !== epoch || docStore.project.nodes[id] !== before) return;
    if (draft.drawing !== undefined) { const thin = await api().thin(draft.regions, thinnest()); if (mine()) set({ thin }); }
    if (mine()) set({ problems: made.problems.filter((p) => p.id === draft.id).map((p) => p.problem) });
    if (!made.texted) { if (!mine()) toast('The text did not fit there, so that change was not kept.', 'warning', 6000); return; }
    putTexts(docStore, id, made.texted, known ? 'Change text' : 'Add text', { coalesceKey: `text ${draft.id} ${step}` });
    read.set(id, { of: stateOf(docStore.project, id), key, ready: Promise.resolve(true) });
    if (mine()) set({ saved: true, ...(get().draft === asked && { pending: false }) });
  } catch (e) { if (mine()) failed(e); else toast(e instanceof Error ? e.message : String(e), 'warning'); } finally { if (mine()) set({ busy: false }); }
}

export function deleteText(id: NodeId, textId: string): void {
  clearTimeout(timer);
  set({ ...CLOSED });
  making = making.then(async () => {
    try {
      const n = docStore.project.nodes[id];
      if (n?.kind !== 'mesh' || !n.texts?.list.some((t) => t.id === textId)) return;
      const left = (await living(id)).filter((t) => t.id !== textId);
      docStore.endCoalesce();
      if (!left.length) takeTextsOff(docStore, id);
      else {
        const { texted } = await api().make(read.get(id)!.key, left, bodyOf(id), n.texts.plain.was);
        if (texted && docStore.project.nodes[id] === n) putTexts(docStore, id, texted, 'Delete text');
      }
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'warning'); }
  });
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
  if (kind === 'load') { clearTimeout(timer); set({ ...CLOSED }); words = null; return; }
  if (s.draft && s.nodeId && kind !== 'edit') {
    clearTimeout(timer);
    const now = textsOf(p.nodes[s.nodeId]).find((t) => t.id === s.draft!.id);
    if (!now) set({ ...CLOSED });
    else { set({ draft: now, pending: false, others: null, saved: true, error: null }); void refreshShown(); }
  }
  // A part stretched in one direction: its letters are made again in their own shape, as part of that same step.
  if (kind === 'edit') for (const n of Object.values(p.nodes)) if (n.kind === 'mesh' && n.texts?.stretched && !seen.has(n)) { seen.add(n); void unstretch(n.id, n); }
});
const seen = new WeakSet<MeshNode>();
async function unstretch(id: NodeId, n: MeshNode): Promise<void> {
  try {
    const list = await living(id), { texted } = await api().make(read.get(id)!.key, list, bodyOf(id));
    if (docStore.project.nodes[id] !== n) return;
    if (!texted) return toast('The text does not fit on the part in its new shape. Move it or make it smaller.', 'warning', 7000);
    putTexts(docStore, id, texted, 'Resize', { amendLast: true });
  } catch (e) { toast(e instanceof Error ? e.message : String(e), 'warning'); }
}
useApp.subscribe((s, was) => { const t = get(); if (s.selection !== was.selection && t.nodeId && !(s.selection.length === 1 && s.selection[0] === t.nodeId)) finish(); if (s.tool !== was.tool && s.tool !== 'select') { stopPlacing(); finish(); } });
