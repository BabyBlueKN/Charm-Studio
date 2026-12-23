/** Choosing magnets for the joints of the open model (CX-47): one by one or all at once, and measuring which sizes fit. */
import { create } from 'zustand';
import { magnetDefaults } from '@charm-studio/defaults';
import { magnetHold, type Magnet, type MagnetAsk } from '@charm-studio/mesh';
import { holdsItself } from './clean';
import { allWords, forAll, gluedThrough, insteadOf, listed, magnetFor, type GluedThrough, type JointMagnets } from './magnets';
import { askModel, chooseJoints, failWith, partNamed, setPegs, useModel, type Joined, type ModelPart, type ModelState } from './model';
import { isMagnet, jointKey, MAGNET_LAYOUT, type JointChoice, type MagnetChoice } from './recipe';

export interface Fit { magnet: Magnet; fit: 0 | 1 | 2 }
interface MagnetState {
  /** The size for "Magnets in all joints" and for the next joint, and the test piece. */
  size: Magnet;
  /** What was measured, by joint, for the parts and the room it was measured with. `list` missing: at work; null: it failed. */
  fits: Record<string, { parts: [ModelPart, ModelPart]; gapMm: number; roomMm: number; list?: Fit[] | null }>;
  /** "Magnets in all joints" as it was asked last, with the parts and the choices it left: `keys` got magnets, the rest did not. What came of it: `saidNow`. */
  said: { now: ModelState['now']; pegs: ModelState['pegs']; keys: string[]; refused: { key: string; text: string }[]; rest: { seated: number; held: number; none: number } } | null;
  /** The joints as they were found last, so that they stay in the list while they are worked out again. */
  last: Pick<Joined, 'now' | 'joints' | 'magnets'> | null;
}
export const useMagnets = create<MagnetState>()(() => ({ size: magnetDefaults.usual, fits: {}, said: null, last: null }));
useModel.subscribe((s, was) => {
  if (s.joined && s.joined !== was.joined) useMagnets.setState({ last: { now: s.joined.now, joints: s.joined.joints, magnets: s.joined.magnets } });
  // Another model, or none: nothing of it stays.
  if (s.phase !== was.phase && s.phase !== 'open') useMagnets.setState({ fits: {}, said: null, last: null });
});

const partsOf = (s: ModelState, key: string): [ModelPart, ModelPart] | null => { const two = key.split('|').map((k) => s.now.parts.find((p) => p.key === k)); return two[0] && two[1] ? [two[0], two[1]] : null; };
/** Whether one of two parts sits in the other by a seat or plug of its own, which it keeps. */
export const hasSeat = (s: ModelState, key: string): boolean => !!partsOf(s, key)?.some((p) => holdsItself(p.clean));
export const roomOf = (s: ModelState): number => s.pegs.magnets?.roomMm ?? magnetDefaults.roomMm;
export const jointName = (s: ModelState, key: string): string => (partsOf(s, key) ?? []).map((p) => partNamed(s, p)).join(' and ');

/** Chooses magnets of a size for one joint. `hold` missing: as many as fit. */
export function chooseMagnet(key: string, magnet: Magnet, hold?: MagnetChoice['hold']): void {
  useMagnets.setState({ size: magnet });
  chooseJoints({ [key]: magnetFor(magnet, hasSeat(useModel.getState(), key), hold) });
}
export const setMagnetRoom = (roomMm: number): void => setPegs({ magnets: { layout: MAGNET_LAYOUT, roomMm } });

/** How many of each common size fit in a joint, if that is measured for the parts as they are. */
export function fitsNow(s: ModelState, m: Pick<MagnetState, 'fits'>, key: string): Fit[] | null | undefined {
  const f = m.fits[key], two = partsOf(s, key);
  return f && two && f.parts[0] === two[0] && f.parts[1] === two[1] && f.gapMm === s.pegs.gapMm && f.roomMm === roomOf(s) ? f.list : undefined;
}
/** Measures that, beside everything else. */
export async function measureFits(key: string): Promise<void> {
  const s = useModel.getState(), parts = partsOf(s, key), gapMm = s.pegs.gapMm, roomMm = roomOf(s), had = useMagnets.getState().fits[key];
  if (!parts || (had && had.parts[0] === parts[0] && had.parts[1] === parts[1] && had.gapMm === gapMm && had.roomMm === roomMm)) return;
  const mine = { parts, gapMm, roomMm }, put = (list: Fit[] | null): void => useMagnets.setState((m) => (m.fits[key] === mine ? { fits: { ...m.fits, [key]: { ...mine, list } } } : m));
  useMagnets.setState((m) => ({ fits: { ...m.fits, [key]: mine } }));
  try {
    put(await askModel((a) => a.magnetFits(parts[0].key, parts[1].key, gapMm, roomMm)));
  } catch (e) {
    console.warn('The magnets could not be measured:', e);
    put(null);
  }
}

/** How hard one pair pulls, magnets lying as deep as they are drawn. */
const holds = (m: Magnet): number => magnetHold(m, 2 * magnetDefaults.belowMm, magnetDefaults.remanenceT);
/**
 * Magnets of one size in all joints that can take them, as one step. `smaller`: where the size does not fit, the largest common one that
 * does; and where only one fits, so that the parts could turn, two of a smaller size, if those hold as hard. `seats`: also where a part
 * has a seat or plug of its own. What did not get any, and why, is said (`saidNow`).
 */
export async function magnetsEverywhere(magnet: Magnet, { smaller, seats }: { smaller: boolean; seats: boolean }): Promise<void> {
  const s = useModel.getState(), { now, joined } = s;
  if (s.busy || !joined || joined.now !== now) return;
  const chosen = s.pegs.joints, { ask, ...rest } = forAll(joined.joints, chosen, seats), keys = ask.map((j) => jointKey(...j.between));
  const asks: Record<string, MagnetAsk> = Object.fromEntries(keys.map((k) => { const { mode: _, ...a } = magnetFor(magnet, hasSeat(s, k)); return [k, a]; }));
  const still = (): boolean => { const n = useModel.getState(); return n.now === now && n.phase === 'open'; };
  useMagnets.setState({ size: magnet, said: null });
  useModel.setState({ busy: 'Measuring where magnets fit…', problem: null });
  try {
    const tries = keys.length ? await askModel((a) => a.magnetTries(now.parts.map((p) => p.key), asks, s.pegs.gapMm, roomOf(s))) : {};
    if (!still()) return;
    const change: Record<string, JointChoice | null> = {}, refused: { key: string; text: string }[] = [];
    for (const k of keys) {
      const t = tries[k], less = smaller ? t?.largest : undefined, size = !t?.hold || (t.hold === 'one' && less && 2 * holds(less) >= holds(magnet)) ? less : magnet;
      if (size) change[k] = magnetFor(size, hasSeat(s, k));
      else {
        // Magnets chosen before would not fit either: the joint goes back to its peg.
        if (isMagnet(chosen?.[k])) change[k] = null;
        refused.push({ key: k, text: t?.text ?? 'These two parts do not meet in a cut face.' });
      }
    }
    useModel.setState({ busy: null });
    if (Object.keys(change).length) chooseJoints(change);
    useMagnets.setState({ said: { now, pegs: useModel.getState().pegs, keys: keys.filter((k) => change[k]), refused, rest } });
  } catch (e) {
    if (still()) failWith(e);
  }
}
/**
 * What "Magnets in all joints" did, from the pockets as they were made, not from the trial before: a smaller magnet in one joint leaves other
 * room in the next. Null while they are being made, and once anything else was chosen.
 */
export function saidNow(s: ModelState, said: MagnetState['said']): string[] | null {
  if (!said || said.now !== s.now || said.pegs !== s.pegs || s.joined?.now !== s.now) return null;
  const { joints, magnets } = s.joined, made = said.keys.flatMap((k) => magnets.filter((m) => jointKey(...m.between) === k).map((m) => ({ ...m, key: k })));
  // Told of single joints: those whose parts can turn on one magnet, and those that have none.
  const told = [...made.filter((m) => !m.hold || (m.hold === 'one' && !m.seat)), ...said.refused.map((r) => ({ ...r, hold: null }))].map(({ key, text, hold }) => {
    const j = hold ? undefined : joints.find((q) => jointKey(...q.between) === key);
    return { name: jointName(s, key), text, ...(j && { instead: insteadOf(j.pegs || (j.built?.count ?? 0), j.why) }) };
  });
  return allWords(made.filter((m) => m.hold), told, said.rest);
}
/** Every joint with magnets back to what the Splitter chooses, as one step. */
export function pegsEverywhere(): void {
  const { pegs } = useModel.getState(), keys = Object.entries(pegs.joints ?? {}).filter(([, o]) => isMagnet(o)).map(([k]) => k);
  useMagnets.setState({ said: null });
  if (keys.length) chooseJoints(Object.fromEntries(keys.map((k) => [k, null])));
}

/** The joints with magnets that glue holds together all the same. */
export function gluedNow(s: Pick<ModelState, 'now' | 'past'>, joints: Joined['joints'], magnets: readonly JointMagnets[]): GluedThrough[] {
  const then = new Map([...s.past, s.now].flatMap((q) => q.parts.map(({ key, way, clean }) => [key, { key, way, ...(clean && { clean }) }] as const)));
  return gluedThrough(joints, magnets, s.now.cuts, then);
}
export { listed };
