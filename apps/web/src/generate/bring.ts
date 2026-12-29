/** Brings a model to one form (W-74): opened in the 3D workspace upright, on the ground and at the height that was asked for, then all that "Get your model ready" does, as one step that can be undone. */
import { goToTab } from '../ui/AppTabs';
import { loadCatalog } from '../printing/printing';
import { defaultRecipe } from '../split/recipe';
import { cancelModel, openKeptModel, openWith, planParts, showModel, useModel, type ModelState } from '../split/model';
import { plateOf, useSplitPrinter } from '../split/plates';
import { lookNow, readyAll, useReady } from '../split/ready';
import { readyReport } from '../split/readyWords';
import { wholeHeight } from './run';
import { Fault, Stopped, type Result, type Run } from './types';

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

export async function bringAndOpen(run: Run, data: Uint8Array, fileName: string, signal: AbortSignal): Promise<{ result: Result; modelId: string | null }> {
  const { name } = run.ask, tallMm = wholeHeight(run.ask), state = useModel.getState, closed = new Fault('The model was closed before it was ready. Open it again to go on.');
  goToTab('splitter');
  if (state().busy) throw new Fault(`Wait until “${state().name}” is ready, then go on here.`);
  if ((await openWith(fileName, name, data.slice().buffer, (info) => ({ ...defaultRecipe(info), tallMm }))) === null) throw new Fault('The model could not be opened.');
  // Its look says what it needs. Without one it is opened as it came, and that is said.
  if (!(await until(name, () => !!state().health && !state().busy && (!!lookNow(state(), useReady.getState()) || useReady.getState().failed), signal))) throw closed;
  const stop = (): void => cancelModel();
  signal.addEventListener('abort', stop, { once: true });
  try { await readyAll(); } finally { signal.removeEventListener('abort', stop); }
  if (signal.aborted) throw new Stopped();
  if (!(await until(name, () => !!state().health && !state().busy && (!!state().id || state().unsaved), signal))) throw closed;
  const s = state(), report = readyReport(s.now.cuts), part = s.now.parts[0]!, size = part.max.map((v, k) => v - part.min[k]!) as Result['size'];
  return { modelId: s.id, result: { tallMm: size[2], size, triangles: part.shape.indices.length / 3, closed: s.health!.ready, done: report?.done ?? [], left: report?.left ?? null } };
}

/** Shows the model of a run again. False when it is no longer in the list. */
export async function showMade(modelId: string): Promise<boolean> {
  goToTab('splitter');
  if (useModel.getState().id === modelId) showModel();
  else await openKeptModel(modelId);
  return useModel.getState().id === modelId;
}
/** "Split it for me", from here: the plan of the parts is made and shown, and nothing is cut before it was looked at. */
export async function splitMade(modelId: string, most: number): Promise<void> {
  if (await showMade(modelId)) await planParts(most, plateOf(await loadCatalog(), useSplitPrinter.getState().id));
}
