/**
 * The model open in the 3D Splitter: the file as it came, how it was sized, and the cuts made in it, as a list of steps. The parts
 * are what those steps give, so a model is kept as its file and its steps, and opening it again makes the cuts again.
 */
import * as Comlink from 'comlink';
import { create } from 'zustand';
import type { Vec3 } from '@charm-studio/core';
import { splitterDefaults } from '@charm-studio/defaults';
import { downloadBytes, MODEL_LIMITS, modelFormat } from '@charm-studio/io';
import { ModelLibrary } from '@charm-studio/persistence';
import type { PartShape } from '@charm-studio/render';
import { toast } from '../state/app';
import { defaultRecipe, dot, reach, readRecipe, type CutStep, type Plane, type Recipe } from './recipe';
import type { Health, ModelWorkerApi, Opened, PartData, PlaceData } from './worker';

export interface ModelPart {
  key: string;
  shape: PartShape;
  volumeMm3: number;
  min: Vec3;
  max: Vec3;
  /** Where it goes when the parts are fully apart, mm. */
  way: Vec3;
  /** Number in its name and colour. */
  number: number;
}
interface Shown { parts: ModelPart[]; cuts: CutStep[] }

export interface ModelState {
  /** Nothing open, a file being read, or a model to work on. */
  phase: 'none' | 'opening' | 'open';
  /** In view. A model can stay open while a design is in view. */
  inView: boolean;
  id: string | null;
  name: string;
  info: Opened | null;
  tallMm: number;
  turns: number;
  health: Health | null;
  /** What is being worked on, in words for the screen. */
  busy: string | null;
  problem: string | null;
  now: Shown;
  past: Shown[];
  future: Shown[];
  names: Record<string, string>;
  hidden: string[];
  selected: string | null;
  /** The cut being set up; null while the model is only looked at. */
  plane: Plane | null;
  drawing: boolean;
  places: PlaceData[] | null;
  /** Places that are not to be cut. */
  kept: number[];
  apart: number;
  byPart: boolean;
}

const NOTHING: ModelState = {
  phase: 'none', inView: false, id: null, name: '', info: null, tallMm: 0, turns: 0, health: null, busy: null, problem: null, now: { parts: [], cuts: [] }, past: [], future: [],
  names: {}, hidden: [], selected: null, plane: null, drawing: false, places: null, kept: [], apart: 0, byPart: false,
};
export const useModel = create<ModelState>(() => NOTHING);
export const modelLibrary = new ModelLibrary();
const get = useModel.getState, set = useModel.setState;

/** The model is what the user sees and what keys and undo are for. */
export const modelInView = (s: ModelState = get()): boolean => s.inView && s.phase !== 'none';

/* ------------------------------------------------------------------ the worker */

let worker: Worker | null = null;
let api: Comlink.Remote<ModelWorkerApi> | null = null;
/** Grows whenever another model takes over: an answer for an earlier one is dropped. */
let session = 0;

function begin(): { api: Comlink.Remote<ModelWorkerApi>; mine: () => boolean } {
  worker?.terminate();
  worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'model' });
  api = Comlink.wrap<ModelWorkerApi>(worker);
  const me = ++session;
  worker.onerror = () => {
    if (me === session) fail(new Error('The model needed more memory than this browser gives. Open it again.'));
  };
  return { api, mine: () => me === session };
}
const words = (e: unknown): string => (e instanceof Error ? (/memory|allocation|unreachable/i.test(e.message) ? 'This model needs more memory than this browser gives.' : e.message) : String(e));
function fail(e: unknown): void {
  set({ busy: null, problem: words(e) });
}

/* ------------------------------------------------------------------ open and close */

export async function openModelFile(file: File): Promise<void> {
  if (!modelFormat(file.name)) return toast('Choose a GLB, OBJ or STL file.', 'warning');
  if (file.size > MODEL_LIMITS.bytes) return toast(`This file is ${Math.round(file.size / 1e6)} MB. Files up to ${MODEL_LIMITS.bytes / 1e6} MB can be opened.`, 'warning');
  await load(file.name, file.name.replace(/\.[^.]+$/, '').slice(0, 120) || 'Model', () => file.arrayBuffer(), null, null);
}

export async function openKeptModel(id: string): Promise<void> {
  let kept: Awaited<ReturnType<ModelLibrary['open']>>;
  try {
    kept = await modelLibrary.open(id);
  } catch (e) {
    return toast(`This model could not be read: ${words(e)}`, 'error');
  }
  if (!kept) return toast('This model is no longer on this computer.', 'warning');
  const { data } = kept;
  await load(kept.fileName, kept.card.name, () => Promise.resolve(data), id, readRecipe(kept.recipe));
}

async function load(fileName: string, name: string, read: () => Promise<ArrayBuffer>, id: string | null, recipe: Recipe | null): Promise<void> {
  const { api, mine } = begin();
  set({ ...NOTHING, phase: 'opening', inView: true, name, id, busy: 'Opening the model…' });
  try {
    const data = await read();
    const info = await api.open(fileName, data);
    if (!mine()) return;
    const r = recipe ?? defaultRecipe(info);
    set({ info, names: r.names });
    if (info.pictureMissing) toast('The colours of this model are in a picture that could not be read, so some of it shows without colour. Its shape is complete.', 'warning', 8000);
    if (!(await settle(r.tallMm, r.turns))) return;
    if (!id) {
      try {
        const made = await modelLibrary.add(fileName, data, name, recipeNow());
        if (mine()) {
          set({ id: made });
          keep(); // with its picture, and anything done while the file was being written
        } else await modelLibrary.remove(made);
      } catch {
        if (mine()) toast('There is no room to keep this model in the browser. It stays open until you close this page.', 'warning', 8000);
      }
    }
    for (const [i, step] of r.cuts.entries()) {
      if (!mine()) return;
      set({ busy: `Making cut ${i + 1} of ${r.cuts.length} again…` });
      const places = await make(step, 0);
      if (places) throw new Error(`Cut ${i + 1} could not be made again, so it and the ones after it are left out.`);
    }
    if (mine()) set({ busy: null, past: [], future: [] });
  } catch (e) {
    if (!mine()) return;
    if (get().phase === 'opening') {
      closeModel();
      toast(words(e), 'error', 8000);
    } else fail(e);
  }
}

/** Puts the model at its size. False when another model took over. */
async function settle(tallMm: number, turns: number): Promise<boolean> {
  const info = get().info!, me = session, high = info.size[turns % 2 ? 1 : 2]!;
  if (!(high > 0)) throw new Error('This model is flat. Only models with a height can be split.');
  set({ busy: get().phase === 'open' ? 'Changing the size…' : 'Opening the model…', places: null, plane: null, health: null, problem: null });
  const d = await api!.settle(tallMm / high, turns);
  if (me !== session) return false;
  set({ phase: 'open', tallMm, turns, now: { parts: [partOf(d, [0, 0, 0], 1)], cuts: [] }, past: [], future: [], hidden: [], selected: d.key, kept: [], busy: 'Looking for faults…' });
  const health = await api!.check();
  if (me !== session) return false;
  set({ health, busy: null });
  return true;
}

/** Another size or another way up. Only before the first cut: the cuts belong to the size they were made at. */
export async function resizeModel(tallMm: number, turns: number): Promise<void> {
  if (get().busy || get().now.cuts.length) return;
  const me = session;
  try {
    if (await settle(tallMm, turns)) keep();
  } catch (e) {
    if (me === session) fail(e);
  }
}

export function closeModel(): void {
  session++;
  clearTimeout(looking);
  worker?.terminate();
  worker = null;
  api = null;
  set(NOTHING);
}
/** Puts a design in view. The model stays open in its tab. */
export const leaveModel = (): void => set({ inView: false });
export const showModel = (): void => set({ inView: true });

/* ------------------------------------------------------------------ the cut */

const partOf = ({ key, volumeMm3, min, max, picture }: PartData, way: Vec3, number: number): ModelPart => ({ key, volumeMm3, min, max, shape: picture, way, number });
export const partNamed = (s: Pick<ModelState, 'names'>, p: ModelPart): string => s.names[p.key] ?? (p.key === '0' ? 'Whole model' : `Part ${p.number}`);
export const selectedPart = (s: ModelState): ModelPart | undefined => s.now.parts.find((p) => p.key === s.selected);

export const WAYS: Record<'side' | 'front' | 'flat', Vec3> = { side: [1, 0, 0], front: [0, 1, 0], flat: [0, 0, 1] };
export function aim(normal: Vec3, share = 0.5): void {
  const p = selectedPart(get());
  if (!p) return;
  const [lo, hi] = reach(p, normal), mid = p.min.map((v, k) => (v + p.max[k]!) / 2) as Vec3, by = lo + share * (hi - lo) - dot(mid, normal);
  setPlane({ normal, point: mid.map((v, k) => v + by * normal[k]!) as Vec3 });
}

let looking = 0;
/** Moves the cut. Where it goes through is worked out as soon as it stays still. */
export function setPlane(plane: Plane | null): void {
  set({ plane, places: null, kept: [], drawing: false, problem: null });
  clearTimeout(looking);
  if (plane) looking = window.setTimeout(() => void look(), splitterDefaults.lookAfterMs);
}
export const drawCut = (): void => set({ drawing: true, plane: null, places: null, kept: [], problem: null });

let busyLooking = false;
async function look(): Promise<void> {
  // One look at a time; the newest place is looked at when the running one is done.
  if (busyLooking) return;
  busyLooking = true;
  try {
    for (;;) {
      const { plane, selected, health, busy } = get(), me = session;
      if (!plane || !selected || busy || !health?.ready) return;
      let places: PlaceData[] = [], problem: string | null = null;
      try {
        places = await api!.places(selected, plane);
      } catch (e) {
        problem = words(e);
      }
      if (me !== session) return;
      const s = get();
      if (s.plane === plane && s.selected === selected) return set({ places, problem });
    }
  } finally {
    busyLooking = false;
  }
}

export function togglePlace(id: number): void {
  const { kept, places, busy } = get();
  if (!places || places.length < 2 || busy) return;
  set({ kept: kept.includes(id) ? kept.filter((k) => k !== id) : [...kept, id], problem: null });
}

export function selectPart(key: string | null): void {
  const s = get();
  if (s.busy || key === s.selected) return;
  // A cut is set up for one part; another part starts with its own.
  clearTimeout(looking);
  set({ selected: key, plane: null, places: null, kept: [], drawing: false, problem: null });
}

/** Makes one step and shows its parts. `of`: how many places there were to choose from. Gives the exact places instead when those are others. */
async function make(step: CutStep, of: number): Promise<PlaceData[] | null> {
  const me = session, from = get().now, old = from.parts.find((p) => p.key === step.part);
  if (!old) throw new Error('This part is no longer there.');
  const r = await api!.cut(step.part, step.plane, step.at && { at: step.at, of });
  if (me !== session) return null;
  if (!r.parts) return r.places;
  const { parts } = r;
  const depth = step.part.split('.').length - 1, whole = Math.hypot(...old.max.map((v, k) => v - old.min[k]!));
  const go = whole * splitterDefaults.apartShare * 0.8 ** depth, n = step.plane.normal, mid = (p: { min: Vec3; max: Vec3 }): Vec3 => p.min.map((v, k) => (v + p.max[k]!) / 2) as Vec3;
  const taken = new Set(get().past.concat(from).flatMap((s) => s.parts.map((p) => p.number)));
  let next = Math.max(0, ...(from.cuts.length ? taken : []));
  const made = parts.map((d) => {
    // Along the cut, and a little away from the middle so that two arms cut at once do not go side by side.
    const out = mid(d).map((v, k) => v - mid(old)[k]!) as Vec3, along = dot(out, n);
    const way = old.way.map((w, k) => w + d.side * go * n[k]! + (parts.length > 2 ? 0.5 * (out[k]! - along * n[k]!) : 0)) as Vec3;
    return partOf(d, way, ++next);
  });
  const i = from.parts.indexOf(old), s = get(), now = { parts: [...from.parts.slice(0, i), ...made, ...from.parts.slice(i + 1)], cuts: [...from.cuts, { ...step, at: r.at }] };
  api!.forget(s.future.flatMap((f) => f.parts.map((p) => p.key)).filter((k) => !now.parts.some((p) => p.key === k) && !s.past.some((f) => f.parts.some((p) => p.key === k)) && !from.parts.some((p) => p.key === k))).catch(() => undefined);
  // Pieces now loose: show it, unless the slider was moved already.
  set({ now, past: [...s.past, from], future: [], selected: made[0]!.key, plane: null, places: null, kept: [], apart: s.apart || splitterDefaults.apartAfterCut });
  return null;
}

export async function cutModel(): Promise<void> {
  const s = get(), me = session;
  if (!s.plane || !s.selected || !s.places?.length || s.busy) return;
  const chosen = s.places.filter((p) => !s.kept.includes(p.id));
  if (!chosen.length) return set({ problem: 'Choose at least one red spot to cut.' });
  const all = chosen.length === s.places.length;
  set({ busy: 'Cutting…', problem: null });
  try {
    const others = await make({ part: s.selected, plane: s.plane, at: all ? null : chosen.map((p) => p.centre) }, s.places.length);
    if (me !== session) return;
    if (others) return set({ busy: null, places: others, kept: [], problem: `Looked at closely, the cut goes through ${others.length} ${others.length === 1 ? 'place' : 'places'}. Choose again which ones to cut. Nothing was cut yet.` });
    // Names given to the parts of a cut that was undone do not belong to these.
    const own = `${s.selected}.`;
    set((n) => ({ busy: null, names: Object.fromEntries(Object.entries(n.names).filter(([k]) => !k.startsWith(own))), hidden: n.hidden.filter((k) => !k.startsWith(own)) }));
    keep();
  } catch (e) {
    if (me === session) fail(e);
  }
}

/* ------------------------------------------------------------------ undo, names, saving */

function step(from: 'past' | 'future'): void {
  const s = get();
  if (s.busy || !s[from].length) return;
  clearTimeout(looking);
  const past = [...s.past], future = [...s.future];
  const to = from === 'past' ? past.pop()! : future.pop()!;
  (from === 'past' ? future : past).push(s.now);
  set({ now: to, past, future, selected: to.parts.some((p) => p.key === s.selected) ? s.selected : to.parts.find((p) => !s.now.parts.includes(p))?.key ?? to.parts[0]!.key, plane: null, places: null, kept: [], drawing: false, problem: null });
  keep();
}
export const undoModel = (): void => step('past');
export const redoModel = (): void => step('future');

export function renamePart(key: string, name: string): void {
  const clean = name.trim().slice(0, 80), names = { ...get().names };
  if (clean) names[key] = clean;
  else delete names[key];
  set({ names });
  keep();
}
export const hidePart = (key: string): void => set((s) => ({ hidden: s.hidden.includes(key) ? s.hidden.filter((k) => k !== key) : [...s.hidden, key] }));

const recipeNow = (): Recipe => {
  const s = get();
  return { version: 1, tallMm: s.tallMm, turns: s.turns, cuts: s.now.cuts, names: s.names };
};
/** The view gives the picture for the list of models. */
export const viewOfModel: { picture: (() => string) | null } = { picture: null };
let saving = Promise.resolve();
export function keep(): void {
  const { id, now } = get();
  if (!id) return;
  const recipe = recipeNow(), about = now.parts.length > 1 ? `${now.parts.length} parts` : 'Not cut yet';
  let picture: string | null = null;
  try {
    picture = viewOfModel.picture?.() ?? null;
  } catch {
    /* a picture is only nice to have */
  }
  saving = saving.then(async () => {
    if (!(await modelLibrary.keep(id, recipe, { about, ...(picture ? { picture } : {}) })) && get().id === id) toast('This model was deleted from the list, so changes to it are no longer kept.', 'warning');
  }).catch((e: unknown) => toast(`The last change could not be kept: ${words(e)}`, 'warning'));
}

export async function saveParts(only?: string): Promise<void> {
  const s = get(), me = session;
  if (s.busy) return;
  set({ busy: 'Making the files…', problem: null });
  try {
    const list = s.now.parts.filter((p) => !only || p.key === only).map((p) => ({ key: p.key, name: s.now.parts.length > 1 ? partNamed(s, p) : s.name }));
    const f = await api!.save(list, s.name);
    if (me !== session) return;
    set({ busy: null });
    downloadBytes(f.bytes, f.name);
    toast(`Saved ${f.name}. Open it in your printing program.`, 'success');
  } catch (e) {
    if (me === session) fail(e);
  }
}
