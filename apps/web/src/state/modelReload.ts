import { modelInView, openingNow, openAsRead, readKeptModel, useModel } from '../split/model';
import { goToStep, useSide } from '../split/side';
import { useInks } from '../split/inkChoice';
import { useUiMode } from './uiMode';
import { toast } from './app';

const key = 'charm-studio:model-in-view';

/** Only the model on screen in this browser tab. Its file and steps stay in the model library. */
export function noteModel(): void {
  const s = useModel.getState(), { step } = useSide.getState();
  try {
    if (useUiMode.getState().tab === 'splitter' && !useInks.getState().panel && modelInView(s) && s.id && (step === 'ready' || step === 'cut')) {
      sessionStorage.setItem(key, JSON.stringify({ id: s.id, step }));
    } else sessionStorage.removeItem(key);
  } catch { /* Session storage can be unavailable. */ }
}

export async function restoreModel(stopped: () => boolean): Promise<void> {
  let saved: { id?: unknown; step?: unknown } | null;
  try {
    const raw = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    saved = raw ? JSON.parse(raw) : null;
  } catch { return; }
  if (!saved || typeof saved.id !== 'string' || (saved.step !== 'ready' && saved.step !== 'cut')) return;
  const { id, step } = saved, opening = openingNow(), page = useUiMode.getState(), side = useSide.getState();
  if (page.tab !== 'splitter' || useModel.getState().phase !== 'none') return;
  const current = () => !stopped() && page === useUiMode.getState() && side === useSide.getState() && opening === openingNow();
  const kept = await readKeptModel(id).catch(() => null);
  if (!current()) return;
  if (!kept) return toast('The last model could not be reopened.', 'warning');
  // ModelSplit starts a new opening at Prepare unless a tile was requested.
  useSide.setState({ wish: step });
  goToStep(step);
  try { await openAsRead(id, kept); }
  finally { useSide.setState((s) => s.wish === step ? { wish: null } : s); }
}
