/** Brings a model to one form (W-74): opened in the 3D workspace upright, on the ground and at the height that was asked for, then all that "Get your model ready" does, as one step that can be undone. */
import { closePages } from '../state/pages';
import { goToTab } from '../ui/AppTabs';
import { loadCatalog } from '../printing/printing';
import { defaultRecipe } from '../split/recipe';
import { cancelModel, keptId, modelLibrary, openKeptModel, openWith, planParts, showModel, stopStep, useModel, viewOfModel, type ModelState } from '../split/model';
import { plateOf, useSplitPrinter } from '../split/plates';
import { lookNow, readyAll, useReady } from '../split/ready';
import { readyReport } from '../split/readyWords';
import { splitterDefaults } from '@charm-studio/defaults';
import { roomForModel } from '../ui/openFiles';
import { asBytes } from './helper';
import { tallFor } from './size';
import { Fault, Stopped, type Result, type Run } from './types';
import type { Side } from './wishes';

/** The place of the model, with nothing over it: going to the tab one is on already closes no page. */
function toModel(): void {
  closePages();
  goToTab('splitter');
}
/** Waits until something is true of the model that is open. False when it was closed or another one was opened. */
function until(of: string, good: () => boolean, signal: AbortSignal): Promise<boolean> {
  return new Promise((go, no) => {
    const here = (s: ModelState): boolean => s.phase === 'open' && s.name === of;
    const end = (): void => { off.forEach((f) => f()); signal.removeEventListener('abort', look); };
    const look = (): void => {
      if (signal.aborted) { end(); no(new Stopped()); }
      else if (!here(useModel.getState())) { end(); go(false); }
      else if (good()) { end(); go(true); }
    };
    const off = [useModel.subscribe(look), useReady.subscribe(look)];
    signal.addEventListener('abort', look);
    look();
  });
}

<<<<<<< HEAD
export async function bringAndOpen(run: Run, data: Uint8Array, fileName: string, signal: AbortSignal, know: (modelId: string) => Promise<void>): Promise<{ result: Result; modelId: string | null; seen: Partial<Record<Side, Uint8Array>> }> {
=======
/** The splitter's report is still written the British way. */
const american = (words: string): string => words.replaceAll('colour', 'color').replaceAll('Colour', 'Color');
export async function bringAndOpen(run: Run, data: Uint8Array | null, fileName: string, signal: AbortSignal, know: (modelId: string) => Promise<void>): Promise<{ result: Result; modelId: string | null; seen: Partial<Record<Side, Uint8Array>> }> {
>>>>>>> origin/claude/generator-mends
  const { name } = run.ask, state = useModel.getState, closed = new Fault('The model was closed before it was ready. Open it again to go on.');
  // What is open in Edit stays in its own tab: it is not handed over to make place for this one.
  closePages();
  roomForModel();
  if (state().busy) throw new Fault(`Wait until “${state().name}” is ready, then go on here.`);
  let capped = false;
  const recipe = (info: Parameters<typeof defaultRecipe>[0]) => { const r = defaultRecipe(info), tall = tallFor(run.ask, info, splitterDefaults.heightRangeMm[1]); capped = !!tall?.capped; return { ...r, ...(tall && { tallMm: tall.tallMm }) }; };
  // Stopped before while it was made ready: it is in the list already. A deleted one is made anew.
  const again = run.modelId && (await modelLibrary.list()).some((m) => m.id === run.modelId) ? run.modelId : null;
  if (again) {
    await openKeptModel(again);
    if (state().id !== again) throw new Fault('The model could not be opened.');
  } else {
    if (!data) throw new Fault('The model is no longer on this computer. Start again with the same pictures.');
    if ((await openWith(fileName, name, data.slice().buffer, recipe)) === null) throw new Fault('The model could not be opened.');
    const id = await keptId();
    if (id) await know(id);
  }
  // Its look says what it needs. Without one it is opened as it came, and that is said.
  if (!(await until(state().name, () => !!state().health && !state().busy && (!!lookNow(state(), useReady.getState()) || useReady.getState().failed), signal))) throw closed;
  const stop = (): void => cancelModel();
  signal.addEventListener('abort', stop, { once: true });
  try { await readyAll(); } finally { signal.removeEventListener('abort', stop); }
  if (signal.aborted) throw new Stopped();
  if (!(await until(state().name, () => !!state().health && !state().busy && (!!state().id || state().unsaved), signal))) throw closed;
  const s = state(), report = readyReport(s.now.cuts), part = s.now.parts[0]!, size = part.max.map((v, k) => v - part.min[k]!) as Result['size'];
  return { modelId: s.id, result: { tallMm: size[2], size, triangles: part.shape.indices.length / 3, closed: s.health!.ready, done: report?.done ?? [], left: report?.left ? report.left : null, ...((capped as boolean) && { capped: true }) }, seen: sidesOf() };
}
/** The model from its four sides; left and right are its own. It stands with its front to -y. */
function sidesOf(): Partial<Record<Side, Uint8Array>> {
  const { view } = viewOfModel, ways: Record<Side, [number, number, number]> = { front: [0, -1, 0.12], back: [0, 1, 0.12], left: [1, 0, 0.12], right: [-1, 0, 0.12] };
  return view ? Object.fromEntries(Object.entries(ways).map(([side, way]) => [side, asBytes(view.look({ way, apart: 0, box: view.around({ way, apart: 0 }) }, 768).split(',')[1]!)])) : {};
}

/** Shows the model of a run again. False when it is no longer in the list. */
export async function showMade(modelId: string): Promise<boolean> {
  if (useModel.getState().id === modelId) { toModel(); showModel(); }
  else { closePages(); roomForModel(); await openKeptModel(modelId); }
  return useModel.getState().id === modelId;
}
/** "Split it for me", from here: the plan of the parts is made and shown, and nothing is cut before it was looked at. Gives back how many parts it has. */
export async function splitMade(modelId: string | null, name: string, signal: AbortSignal = new AbortController().signal): Promise<number> {
  const state = useModel.getState, gone = new Fault('The model is no longer open here. Open it and choose “Split it for me”.');
  if (modelId ? !(await showMade(modelId)) : state().phase !== 'open' || state().name !== name) throw gone;
  if (!(await until(state().name, () => !!state().health && !state().busy, signal))) throw gone;
  if (!state().health!.ready) throw new Fault('The model is not closed yet, so no parts can be proposed. Repair it first.');
  if (state().now.parts.length > 1) throw new Fault('This model is cut already.');
  signal.addEventListener('abort', stopStep, { once: true });
  try { await planParts(splitterDefaults.autoSplit.mostParts, plateOf(await loadCatalog(), useSplitPrinter.getState().id)); } finally { signal.removeEventListener('abort', stopStep); }
  if (signal.aborted) throw new Stopped();
  const { plan, problem } = state();
  if (!plan && problem) throw new Fault(problem);
  return plan?.items.length ?? 0;
}
