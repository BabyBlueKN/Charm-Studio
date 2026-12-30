/**
 * The plan of the parts as it is kept with a model that is not cut yet (owner, 2026-12-28), so that names, groups, connectors, corrections and locks are still
 * there when it is opened again. A model kept before has none. A plan that cannot be read is left out, and the model opens without it.
 */
import type { FitGaps } from '../state/joinLists';
import type { PlanItem, PlanState } from './model';

export interface SavedPlan extends Pick<PlanState, 'part' | 'items' | 'straight' | 'smoothed' | 'most' | 'plate' | 'byShape'> {
  /** After so many steps of the model. */
  at: number;
  smoothedMm?: number;
  /** The last step is the smoothing that was made for it, and goes when the plan is cancelled. */
  undoes?: true;
  every?: true;
  gaps?: FitGaps;
  plug?: NonNullable<PlanState['plug']>;
}

export function planToSave(plan: PlanState | null | undefined, at: number): SavedPlan | undefined {
  // The plan of parts that are cut already belongs to those: nothing of it is kept.
  if (!plan || plan.cut) return undefined;
  const { part, items, straight, smoothed, smoothedMm, most, plate, every, byShape, after, gaps, plug } = plan;
  return { at, part, items, straight, smoothed, most, plate, ...(smoothedMm !== undefined && { smoothedMm }), ...(every && { every }), ...(byShape && { byShape }), ...(after && at > 0 && { undoes: true as const }), ...(gaps && { gaps }), ...(plug && { plug }) };
}

const SKIN = /^([A-Za-z0-9+/]+={0,2})?(~([A-Za-z0-9+/]+={0,2})?)?$/, HOLDS = ['auto', 'plug', 'bars', 'peg', 'none', 'seat', 'pin', 'taper', 'ball', 'filament', 'dowel'], KINDS = ['limb', 'colour', 'plane'];
const number = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v), text = (v: unknown, most = 200): v is string => typeof v === 'string' && v.length <= most;
const vec = (v: unknown): boolean => Array.isArray(v) && v.length === 3 && v.every(number), flat = (p: unknown): boolean => { const q = p as { normal?: unknown; point?: unknown } | null; return !!q && vec(q.normal) && vec(q.point); };
const line = (e: unknown): boolean => { const q = e as { loop?: unknown; way?: unknown } | null; return !!q && Array.isArray(q.loop) && q.loop.length > 2 && q.loop.every(vec) && vec(q.way); };
const list = (v: unknown, of: (x: unknown) => boolean, most = 2000): boolean => Array.isArray(v) && v.length <= most && v.every(of);
/** Nothing but plain values, none of them no number: what is not looked at by name below can do no harm in the reckoning. */
const plain = (v: unknown, deep = 0): boolean => v === null || v === undefined || typeof v === 'boolean' || typeof v === 'string' || number(v) || (deep < 12 && typeof v === 'object' && Object.values(v as object).every((x) => plain(x, deep + 1)));
function item(v: unknown, deep = 0): boolean {
  const i = v as (Partial<PlanItem> & { group?: Record<string, unknown> }) | null;
  if (!i || typeof i !== 'object' || deep > 20 || !text(i.id) || !text(i.name) || !KINDS.includes(i.kind as string) || typeof i.on !== 'boolean' || typeof i.object !== 'string' || !SKIN.test(i.object) || !HOLDS.includes(i.connector as string) || !vec(i.rgb)) return false;
  if ((i.kind === 'plane' && !i.plane) || (i.plane && !flat(i.plane)) || (i.edge && !(line(i.edge) && flat(i.edge.flat))) || (i.widest && !(line(i.widest) && typeof i.widest.object === 'string' && SKIN.test(i.widest.object))) || (i.band && !(line(i.band) && typeof i.band.round === 'string')) || (i.end && !flat(i.end))) return false;
  const { group: g, ...rest } = i;
  if (!plain(rest)) return false;
  return !g || (Array.isArray(g.was) && g.was.length > 1 && g.was.every((m) => item(m, deep + 1)) && list(g.order, (o) => text(o)) && list(g.rings, (o) => text(o)) && list(g.beside, (b) => { const q = b as Record<string, unknown> | null; return !!q && text(q.id) && typeof q.was === 'string' && SKIN.test(q.was) && typeof q.now === 'string' && SKIN.test(q.now); }) && g.was.every((m) => (g.order as string[]).includes((m as PlanItem).id)));
}
/** The plan as kept, or none when it is damaged or from a newer version. */
export function readPlan(raw: unknown, cuts: number): SavedPlan | undefined {
  const p = raw as Partial<SavedPlan> | null | undefined;
  if (!p || typeof p !== 'object' || p.at !== cuts || !text(p.part) || !Array.isArray(p.items) || !p.items.length || p.items.length > 1000 || !p.items.every((i) => item(i))) return undefined;
  if (new Set(p.items.map((i) => i.id)).size !== p.items.length || !number(p.most) || !number(p.smoothed) || typeof p.straight !== 'boolean') return undefined;
  const size = p.plate, row = (v: unknown, also?: (k: string, g: unknown) => boolean): boolean => !!v && typeof v === 'object' && Object.entries(v).every(([k, g]) => (number(g) && g >= 0 && g <= 2) || !!also?.(k, g)),
    gaps = p.gaps === undefined || row(p.gaps, (k, g) => k === 'lying' && row(g)), plug = p.plug === undefined || (!!p.plug && number(p.plug.share) && number(p.plug.deepMm));
  if (!size || !number(size.widthMm) || !number(size.depthMm) || !number(size.heightMm) || !gaps || !plug) return undefined;
  return { at: p.at, part: p.part, items: p.items, straight: p.straight, smoothed: p.smoothed, most: p.most, plate: size, ...(number(p.smoothedMm) && { smoothedMm: p.smoothedMm }), ...(p.every === true && { every: true as const }), ...(p.byShape === true && { byShape: true as const }), ...(p.undoes === true && { undoes: true as const }), ...(p.gaps && { gaps: p.gaps }), ...(p.plug && { plug: p.plug }) };
}
/** The highest number among the ids of a list and of what its groups were made of (`p12`), so that new ones are new. */
export const lastId = (items: readonly PlanItem[]): number => items.reduce((n, i) => Math.max(n, Number(/^p(\d+)$/.exec(i.id)?.[1] ?? 0), i.group ? lastId(i.group.was) : 0), 0);
