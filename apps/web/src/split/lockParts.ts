/**
 * A part that is finished can be locked: it keeps its shape, its seam, its connectors and its colors, whatever is cut, planned or cleaned next to
 * it. The shape is safe as long as no step works on the part itself. The connectors and the colors are worked out again from all parts after every
 * change, so a lock holds what they were. For the page and the worker: no state here.
 */
import type { KeptBall, KeptJoints, MagnetJoint, PegJoint } from '@charm-studio/mesh';

/**
 * What a part showed when it was locked, as far as that is not simply how it was cut. `triangles`: of the part, to tell that it is the same.
 * `one`: all of its skin like this triangle of the model. `runs`: from which triangle on, how many, and like which one.
 */
export interface LockedLook { triangles: number; one?: number; runs?: number[] }
/** `look`: missing for a model without colors. */
export interface PartLock extends KeptJoints { look?: LockedLook }
export type Locks = Readonly<Record<string, PartLock>>;

/** Something was asked for that would change a locked part. */
export class PartLocked extends Error { constructor(readonly keys: readonly string[], text: string) { super(text); } }

const listed = (names: readonly string[]): string => names.map((n) => `“${n}”`).join(' and '), verb = (names: readonly string[]): string => (names.length === 1 ? 'is' : 'are');
/** One line for each way a locked part would change. */
export const lockedWords = {
  self: (names: readonly string[]): string => `${listed(names)} ${verb(names)} locked, so nothing was changed.`,
  joint: (names: readonly string[]): string => `This cut goes through a connector of ${listed(names)}, or too close to it, and ${names.length === 1 ? 'that part is' : 'those parts are'} locked. Cut somewhere else, or unlock.`,
  ball: (names: readonly string[]): string => `${listed(names)} ${verb(names)} locked, and a ball in it belongs to this part, so this part stays. Unlock first to delete it.`,
  undo: (names: readonly string[]): string => `This would take ${listed(names)} away, and ${names.length === 1 ? 'it is' : 'they are'} locked.`,
  pegs: (names: readonly string[]): string => `${listed(names)} ${verb(names)} locked with connectors, so they stay on.`,
  size: 'Parts are locked, so the size stays as it is.',
  pose: 'Parts are locked, and another pose makes all of them again. Unlock them first.',
  slant: 'Parts are locked, and a slanted back makes all of them again. Unlock them first.',
  joints: (names: readonly string[]): string => `${listed(names)} ${verb(names)} locked, so the joints stay as they are. Unlock first, then choose this again.`,
};

const has = (l: KeptJoints): boolean => l.joints.length > 0 || !!l.magnets?.length || !!l.balls?.length;
/** The locked ones of these parts. */
export const lockedOf = (locks: Locks, keys: readonly string[]): string[] => keys.filter((k) => k in locks);
/** What the worker has to know of the locks to lay the connectors out; undefined without any. */
export function keptFor(locks: Locks, keys: readonly string[]): Record<string, KeptJoints> | undefined {
  const mine = lockedOf(locks, keys);
  return mine.length ? Object.fromEntries(mine.map((k) => { const { joints, magnets, balls } = locks[k]!; return [k, { joints, ...(magnets && { magnets }), ...(balls && { balls }) }]; })) : undefined;
}
/** Those that have connectors. */
export const heldFast = (locks: Locks, keys: readonly string[]): string[] => lockedOf(locks, keys).filter((k) => has(locks[k]!));
export const looksFor = (locks: Locks, keys: readonly string[]): Record<string, LockedLook> | undefined => {
  const mine = lockedOf(locks, keys).flatMap((k) => (locks[k]!.look ? [[k, locks[k]!.look!] as const] : []));
  return mine.length ? Object.fromEntries(mine) : undefined;
};

/** What a part shows, in as few numbers as it takes. */
export function lookOf(plain: Int32Array, shown: Int32Array): LockedLook {
  const triangles = plain.length, runs: number[] = [];
  if (shown === plain) return { triangles };
  const first = shown.find((s) => s !== -1);
  if (first !== undefined && shown.every((s, t) => s === (plain[t] === -1 ? -1 : first))) return { triangles, one: first };
  for (let t = 0; t < triangles; t++) {
    if (shown[t] === plain[t]) continue;
    const n = runs.length;
    if (n && runs[n - 3]! + runs[n - 2]! === t && runs[n - 1] === shown[t]) runs[n - 2]!++;
    else runs.push(t, 1, shown[t]!);
  }
  return runs.length ? { triangles, runs } : { triangles };
}
/** The other way round. Null when it is another part than then: it shows what it has. */
export function lookAgain(plain: Int32Array, { triangles, one, runs }: LockedLook): Int32Array | null {
  if (triangles !== plain.length) return null;
  if (one !== undefined) return plain.map((s) => (s === -1 ? -1 : one));
  if (!runs) return plain;
  const out = plain.slice();
  for (let i = 0; i + 2 < runs.length; i += 3) out.fill(runs[i + 2]!, runs[i]!, runs[i]! + runs[i + 1]!);
  return out;
}

/* ------------------------------------------------------------------ as kept with a design */

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v), vec = (v: unknown): boolean => Array.isArray(v) && v.length === 3 && v.every(num);
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** No number in it that is none, however deep: a file can be changed by hand. */
const sound = (v: unknown, deep = 0): boolean => (deep > 8 ? false : typeof v === 'number' ? Number.isFinite(v) : Array.isArray(v) ? v.every((q) => sound(q, deep + 1)) : obj(v) ? Object.values(v).every((q) => sound(q, deep + 1)) : true);
const side = (v: unknown): boolean => v === 0 || v === 1, pair = (v: unknown): boolean => Array.isArray(v) && v.length === 2 && side(v[0]) && v[0] === 1 - (v[1] as number);
const all = (v: unknown, yes: (q: Record<string, unknown>) => boolean): boolean => v === undefined || (Array.isArray(v) && v.every((q) => obj(q) && yes(q)));
const built = (q: Record<string, unknown>): boolean => pair([q.on, q.into]) && vec(q.way) && num(q.apartMm), rod = (q: Record<string, unknown>): boolean => built(q) && vec(q.at) && (q.widthMm as number) > 0 && (q.lengthMm as number) > 0;
const joint = (j: Record<string, unknown>): boolean => pair(j.parts) && vec(j.centre) && num(j.gapMm) && Array.isArray(j.pegs) && all(j.pegs, (p) => vec(p.at) && vec(p.way) && vec(p.side) && (p.widthMm as number) > 0 && (p.lengthMm as number) > 0)
  && all(j.posts, (p) => rod(p) && vec(p.side)) && all(j.pins, rod) && (j.taper === undefined || (obj(j.taper) && built(j.taper) && obj(j.taper.shape) && obj(j.taper.face) && Array.isArray(j.taper.face.outline) && vec(j.taper.face.at)));
const magnet = (m: Record<string, unknown>): boolean => pair(m.parts) && vec(m.centre) && obj(m.magnet) && Array.isArray(m.pairs) && all(m.pairs, (p) => obj(p.magnet) && Array.isArray(p.pockets) && p.pockets.length === 2 && all(p.pockets, (q) => side(q.part) && vec(q.at) && vec(q.way) && vec(q.magnetAt) && (q.diameterMm as number) > 0 && (q.depthMm as number) > 0));
const ball = (b: Record<string, unknown>): boolean => vec(b.at) && Array.isArray(b.round) && b.round.length > 0 && all(b.round, (r) => vec(r.at) && vec(r.way) && (r.radiusMm as number) > 0 && num(r.fromMm) && (r.toMm as number) > r.fromMm);
const look = (l: unknown): l is LockedLook => obj(l) && Number.isInteger(l.triangles) && (l.one === undefined || Number.isInteger(l.one)) && (l.runs === undefined || (Array.isArray(l.runs) && l.runs.length % 3 === 0 && l.runs.every(Number.isInteger)));
/** A lock that is damaged is left out: that part is not locked then, and nothing else is lost. */
export function readLocks(raw: unknown): Locks | undefined {
  if (!obj(raw)) return undefined;
  const out = Object.entries(raw).flatMap(([key, l]): [string, PartLock][] => (/^\d+(\.\d+)*$/.test(key) && obj(l) && sound(l) && Array.isArray(l.joints) && all(l.joints, joint) && all(l.magnets, magnet) && all(l.balls, ball) && (l.look === undefined || look(l.look))
    ? [[key, { joints: l.joints as PegJoint[], ...(l.magnets !== undefined && { magnets: l.magnets as MagnetJoint[] }), ...(l.balls !== undefined && { balls: l.balls as KeptBall[] }), ...(look(l.look) && { look: l.look }) }]] : []));
  return out.length ? Object.fromEntries(out) : undefined;
}
