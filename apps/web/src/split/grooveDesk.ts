/**
 * "Give each area its own color" (owner, 2026-12-31): the eyes, arms and plates of a plain figure are told by the grooves round them and get a filament
 * each, to be changed area by area with Paint by hand. It is painting by hand done at once: a step to undo, over the colors of the file, which stay.
 */
import { colourDistance, plainSpools, type BambuCatalog, type Spool } from '@charm-studio/catalog';
import { splitterDefaults } from '@charm-studio/defaults';
import { create } from 'zustand';
import { useOwned } from '../printing/ownedFilaments';
import { loadCatalog, usePrinting } from '../printing/printing';
import { atHand, type OwnedSpool, type PaintWay } from '../printing/spools';
import { setHand, useByHand } from './byHand';
import { handInks, handNow, settledPaint, type FilamentCoat, type HandPaint } from './handPaint';
import { firstWay } from './inkChoice';
import { askModel, setPaint, useModel, type ModelState } from './model';
import { hexOfSpool } from './paintPart';

const D = splitterDefaults.grooveColours;
interface GrooveState {
  making: boolean;
  /** It is asked whether the colors there are may be covered. */
  asking: boolean;
  /** What was made last, as long as nothing else was painted over it. */
  made: { hand: HandPaint; count: number; most: number; evenMm: number } | null;
  problem: string | null;
}
const START: GrooveState = { making: false, asking: false, made: null, problem: null };
export const useGrooves = create<GrooveState>(() => START);
const { getState: get, setState: set } = useGrooves;

/** Only on the whole model: a part that was cut off is an area already. */
export const canGroove = (s: ModelState): boolean => s.phase === 'open' && !!s.health?.ready && s.now.parts.length === 1;
/** There is something to lose from sight: colors of the file, or what was painted by hand. */
export const hasLook = (s: ModelState): boolean => !!s.info?.coloured || Object.values(s.paint.hand ?? {}).some((h) => h.coats.length > 0);
export const madeNow = (g: GrooveState, s: ModelState): GrooveState['made'] => (g.made && s.paint.hand?.[s.now.parts[0]?.key ?? ''] === g.made.hand ? g.made : null);

/** Filaments that look as different as they can, a quiet one first for the body: from those at home when there are enough of them, else from all plain ones that do not shine. */
export function groovePool(cat: BambuCatalog, owned: readonly OwnedSpool[], from: PaintWay['from']): Spool[] {
  const mine = from === 'mine' ? atHand(owned, cat) : [], shop = plainSpools(cat.filaments.filter((f) => splitterDefaults.filaments.products.includes(f.name) && !f.finish.startsWith('Silk')));
  const apart = (list: readonly Spool[]): Spool[] => {
    const left = [...list], out: Spool[] = [];
    let next = left.length ? left.reduce((a, b) => (colourDistance(D.body, b.hex) < colourDistance(D.body, a.hex) ? b : a)) : null;
    while (next && out.length < D.filaments) {
      out.push(next);
      left.splice(left.indexOf(next), 1);
      const far = left.map((s) => Math.min(...out.map((o) => colourDistance(o.hex, s.hex)))), best = far.reduce((a, v, i) => (v > far[a]! ? i : a), 0);
      next = left.length && far[best]! >= D.differs ? left[best]! : null;
    }
    return out;
  };
  const own = apart(mine);
  return own.length >= D.leastOwn ? own : apart(shop);
}

/** `yes`: the colors there are may be covered; without it a model that has any is asked about first. */
export async function colourByGrooves({ yes = false, count = null, evenMm = D.evenMm }: { yes?: boolean; count?: number | null; evenMm?: number } = {}): Promise<void> {
  const s = useModel.getState(), again = madeNow(get(), s), part = s.now.parts[0];
  if (get().making || s.busy || !canGroove(s) || !part || useByHand.getState().waiting) return;
  if (!yes && !again && hasLook(s)) return set({ asking: true, problem: null });
  set({ making: true, asking: false, problem: null });
  const same = (): boolean => { const t = useModel.getState(); return t.now === s.now && t.paint === s.paint; };
  try {
    const cat = usePrinting.getState().catalog ?? (await loadCatalog()), owned = useOwned.getState().list, way = s.paint.way ?? firstWay(owned.length);
    if (!cat) throw new Error('no list');
    const pool = groovePool(cat, owned, way.from).map((q): Omit<FilamentCoat, 'on'> => ({ productId: q.productId, colour: q.colour, hex: q.hex }));
    const r = await askModel((a) => a.grooveColours(part.key, { count, evenMm, pool }));
    if (!same()) return set({ making: false, problem: useModel.getState().phase === 'open' ? 'The model has changed. Try again.' : null });
    if (!r) return set({ making: false, problem: 'No grooves were found on this model. Use the brush below instead.' });
    const was = settledPaint(s.paint, handInks(handNow({ paint: s.paint, parts: s.now.parts, cuts: s.now.cuts })), hexOfSpool);
    set({ making: false, made: { ...r, evenMm } });
    setPaint({ ...was, way, on: true, painted: true, hand: { ...was.hand, [part.key]: r.hand } });
    // The next click fills an area.
    if (!again) setHand({ tool: 'area' });
  } catch {
    set({ making: false, problem: 'The areas could not be found. Try again.' });
  }
}
export const keepColours = (): void => set({ asking: false });
useModel.subscribe((s, was) => { if (s.phase !== was.phase && s.phase !== 'open') set(START); else if (get().asking && s.now !== was.now) set({ asking: false }); });
