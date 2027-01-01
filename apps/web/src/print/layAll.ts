/** "Position for me" (owner, 2026-12-29): looks at all parts of a figure, a few at a time, and lays them all in one step to undo. What a person laid by hand stays, unless it is asked for too. */
import * as Comlink from 'comlink';
import { create } from 'zustand';
import type { FinLayers, Lying, Position } from '../export/position';
import type { TiltLayers, TiltOffer } from '../export/tilted';
import { askModel, downOf, laidByHand, LANES, setPartsDown, useModel, waysNow, type ModelState } from '../split/model';
import type { PositionApi } from './position.worker';

type Vec3 = [number, number, number];
/** What was done with a part. `turned`: laid otherwise than before. `was`: how it stood before. `cleaner`: then it would come out much cleaner, with support of ours. */
export interface LaidPart { key: string; turned: boolean; cleaner: boolean; was: Lying; lies: Lying; /** Tilted, less of it would hang. `on`: so it lies now. */ tilt?: TiltOffer & { on: boolean } }
interface LayAll {
  busy: { done: number; all: number } | null;
  /** Of the parts as they were laid then: another way or another cut, and it is no longer true. */
  said: { now: ModelState['now']; lay: ModelState['lay']; parts: readonly LaidPart[]; /** Left alone, as a person laid them. */ byHand: readonly string[]; /** All parts were asked for, not one. */ whole: boolean } | null;
  problem: string | null;
}
export const useLayAll = create<LayAll>(() => ({ busy: null, said: null, problem: null }));
/** What was said still holds for the parts as they lie now. Undo takes it back too. */
export const saidNow = ({ said }: Pick<LayAll, 'said'>, { now, lay }: Pick<ModelState, 'now' | 'lay'>): LayAll['said'] => (said && said.now === now && (['on', 'stay', 'tilt', 'goal', 'hand', 'down'] as const).every((k) => said.lay[k] === lay[k]) ? said : null);

/** One part as it lay before again, chosen by a person now; the rest of what was said still holds. */
export function layBack(key: string): void {
  const said = saidNow(useLayAll.getState(), useModel.getState()), part = said?.parts.find((p) => p.key === key);
  if (!said || !part) return;
  setPartsDown({ [key]: part.was.down });
  const { now, lay } = useModel.getState();
  useLayAll.setState({ said: { ...said, now, lay, parts: said.parts.map((p) => (p === part ? { ...p, turned: false, cleaner: false, lies: p.was } : p)) } });
}

/** A figure tilted as it was offered, or upright again. Its foot belongs to the same step. */
export function tiltIt(key: string, on: boolean): void {
  const said = saidNow(useLayAll.getState(), useModel.getState()), part = said?.parts.find((p) => p.key === key);
  if (!said || !part?.tilt) return;
  setPartsDown({ [key]: on ? part.tilt.down : part.lies.down }, false, { key, value: on ? '1' : null });
  const { now, lay } = useModel.getState();
  useLayAll.setState({ said: { ...said, now, lay, parts: said.parts.map((p) => (p === part ? { ...p, tilt: { ...part.tilt!, on } } : p)) } });
}

/** Of those parts, the ones that were laid on their edge in the trust that thin fins hold them: they get their fins with it. */
export const finsWanted = (keys: readonly string[]): string[] => (useLayAll.getState().said?.parts ?? []).filter((p) => keys.includes(p.key) && p.lies.stands === 'fins').map((p) => p.key);

let run = 0, workers: Worker[] = [];
function end(): void { for (const w of workers) w.terminate(); workers = []; }
export function stopLaying(): void { run++; end(); useLayAll.setState({ busy: null }); }

/** `keys`: only these. `also`: those that were laid by hand too. `tilting`: the layers of a whole figure, for which a tilt is looked for as well. `finsIn`: the layers of a part, for which its fins would be made. False: it was stopped, or something else was changed meanwhile. */
export async function layAll({ keys, whole, also = false, tilting = null, finsIn }: { keys: readonly string[]; whole: boolean; also?: boolean; tilting?: TiltLayers | null; finsIn?: ((key: string) => FinLayers | null) | undefined }): Promise<boolean> {
  stopLaying();
  const s = useModel.getState(), mine = ++run, still = (): boolean => { const n = useModel.getState(); return mine === run && n.now === s.now && n.lay === s.lay; };
  // A part that was clicked is asked for by name.
  const byHand = whole && !also ? keys.filter((k) => laidByHand(s.lay, k)) : [], sizeOf = (k: string): number => s.now.parts.find((p) => p.key === k)?.shape.indices.length ?? 0;
  // The largest first, as it takes longest.
  const todo = keys.filter((k) => !byHand.includes(k)).sort((a, b) => sizeOf(b) - sizeOf(a)), all = todo.length, found = new Map<string, Position & { tilt?: TiltOffer | null }>(), ways = waysNow(s);
  useLayAll.setState({ busy: { done: 0, all }, said: null, problem: null });
  try {
    await Promise.all(Array.from({ length: Math.min(LANES, all) }, async () => {
      const worker = new Worker(new URL('./position.worker.ts', import.meta.url), { type: 'module', name: 'position' }), api = Comlink.wrap<PositionApi>(worker);
      workers.push(worker);
      const broken = new Promise<never>((_, no) => { worker.onerror = (e) => no(new Error(e.message || 'The parts could not be looked at.')); });
      for (let key = todo.shift(); key !== undefined && still(); key = todo.shift()) {
        const part = await askModel((a) => a.laidPart(key!, !!s.joined)), known = ways?.parts[key]?.best.down, now = downOf(s, key).down ?? [0, 0, -1];
        if (!still()) return;
        found.set(key, await Promise.race([api.position(Comlink.transfer(part, [part.positions.buffer, part.indices.buffer, part.hidden.buffer] as ArrayBuffer[]), [...now] as Vec3, known ? [[...known] as Vec3] : [], tilting, finsIn?.(key) ?? true), broken]));
        if (still()) useLayAll.setState({ busy: { done: found.size, all } });
      }
    }));
    if (!still()) { if (mine === run) stopLaying(); return false; }
    end();
    const turned = Object.fromEntries([...found].flatMap(([k, p]) => (p.turned ? [[k, p.best.down] as const] : [])));
    if (Object.keys(turned).length) setPartsDown(turned, true);
    const n = useModel.getState();
    useLayAll.setState({ busy: null, said: { now: n.now, lay: n.lay, byHand, whole, parts: keys.flatMap((key) => { const p = found.get(key); return p ? [{ key, turned: p.turned, cleaner: p.cleaner, was: p.now, lies: p.best, ...(p.tilt && { tilt: { ...p.tilt, on: false } }) }] : []; }) } });
    return true;
  } catch (e) {
    if (mine !== run) return false;
    stopLaying();
    useLayAll.setState({ problem: e instanceof Error ? e.message : String(e) });
    return false;
  }
}
