/**
 * The quick preview of a plan: its parts as pieces that can be pulled apart, there seconds after the plan and renewed after each correction.
 * It is only looked at. The exact cut (`cutPlan`) does not use it, and while that goes on each piece gives way to the exact part.
 */
import { splitterDefaults } from '@charm-studio/defaults';
import type { Vec3 } from '@charm-studio/core';
import { askModel, partsChosen, shownOf, useModel, type ModelPart, type ModelState, type PlanMark, type PlanState, type Quick, type QuickPiece } from './model';
import { BODY, partOfPiece } from './quickPieces';
import { BODY_TINT, goFor, planTints, rgbOf } from './apart';
import type { QuickData } from './worker';

const { getState: get, setState: set } = useModel;
const planOf = (s: ModelState): PlanState | null => s.plan ?? s.dots?.plan?.state ?? null;

/** Where the pieces go when they are pulled apart: each the way it comes off, and that far that it lies free of all others as the view looks at it first; the body stays. */
export function placed(list: readonly (QuickData & { way?: Vec3 })[]): QuickPiece[] {
  const lo = [0, 1, 2].map((k) => Math.min(...list.map((p) => p.min[k]!))), hi = [0, 1, 2].map((k) => Math.max(...list.map((p) => p.max[k]!))), whole = Math.hypot(...hi.map((v, k) => v - lo[k]!)), go = whole * splitterDefaults.apartShare;
  const mid = (p: Pick<QuickData, 'min' | 'max'>): Vec3 => p.min.map((v, k) => (v + p.max[k]!) / 2) as Vec3, base = list.find((p) => p.key === BODY), centre = base ? mid(base) : (lo.map((v, k) => (v + hi[k]!) / 2) as Vec3);
  // Compared in cells of this size, turned as the view looks at it first: to the right, up, and to the eye. The largest finds its place first.
  const { cell, step, steps, front } = splitterDefaults.planPieces.free, wide = whole * cell, on = step * whole, taken = new Set<string>(), long = Math.hypot(...front), flat = Math.hypot(front[0], front[1]);
  const eye = front.map((v) => v / long) as Vec3, right: Vec3 = [-front[1] / flat, front[0] / flat, 0], up: Vec3 = [eye[1] * right[2] - eye[2] * right[1], eye[2] * right[0] - eye[0] * right[2], eye[0] * right[1] - eye[1] * right[0]], dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const size = (p: QuickData): number => Math.hypot(...p.max.map((v, k) => v - p.min[k]!)), ways = new Map<string, Vec3>();
  for (const p of [...list].sort((a, b) => Number(b.key === BODY) - Number(a.key === BODY) || size(b) - size(a))) {
    const away = mid(p).map((v, k) => v - centre[k]!) as Vec3, far = Math.hypot(...away) || 1, out = p.out ?? (away.map((v) => v / far) as Vec3), by = goFor(p, out, go, whole), own = new Set<string>(), at = p.picture.positions;
    for (let i = 0; i < at.length; i += 3) { const q: Vec3 = [at[i]!, at[i + 1]!, at[i + 2]!]; own.add(`${Math.round(dot(q, right) / wide)},${Math.round(dot(q, up) / wide)}`); }
    // First the way it comes off; as far again as it needs to the side it is on, so that nothing lies before anything else.
    const cells = [...own].map((c) => c.split(',').map(Number) as [number, number]), start = out.map((v) => v * by) as Vec3, h = dot(away, right) + dot(start, right), v = dot(away, up) + dot(start, up), l = Math.hypot(h, v) || 1, side = right.map((r, k) => (h * r + v * up[k]!) / l || Number(l === 1 && k === 0)) as Vec3;
    let way: Vec3 = [0, 0, 0];
    const shown = (): [number, number][] => { const a = Math.round(dot(way, right) / wide), b = Math.round(dot(way, up) / wide); return cells.map((c) => [c[0] + a, c[1] + b]); };
    if (p.key !== BODY) for (let n = 0; n <= steps; n++) { way = start.map((q, k) => q + n * on * side[k]!) as Vec3; if (shown().every(([a, b]) => !taken.has(`${a},${b}`))) break; }
    // With two cells of room round it.
    for (const [a, b] of shown()) for (let i = -2; i <= 2; i++) for (let k = -2; k <= 2; k++) taken.add(`${a + i},${b + k}`);
    ways.set(p.key, way);
  }
  return list.map((p) => ({ id: p.key, shape: p.picture, volumeMm3: p.volumeMm3, min: p.min, max: p.max, way: ways.get(p.key)! }));
}

let made = new Map<string, QuickData>(), sent = '', from: string | null = null, working: Promise<void> | null = null, turn = 0, seconds = 0;
/** How long the last preview took to be there, s: for measuring. */
export const quickSeconds = (): number => seconds;
/** Waits until the preview shows the plan as it is. */
export async function quickReady(): Promise<void> { await new Promise((r) => setTimeout(r)); while (working) await working; }

function drop(): void {
  turn++;
  if (!from && !get().quick) return;
  made = new Map();
  sent = '';
  from = null;
  const was = get().quick;
  // The slider goes back to where it was, unless it was moved meanwhile.
  if (was) set((n) => ({ quick: null, ...(was.apart && n.apart === was.apart.now && { apart: was.apart.before }) }));
  if (get().phase === 'open') askModel((a) => a.planPiecesDone()).catch(() => undefined);
}
const same = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
/** Whether pieces made for one plan are those of another: the same areas of the same parts. */
const fits = (a: PlanMark, b: PlanMark): boolean => a.part === b.part && same(a.masks, b.masks) && same(a.order, b.order);
/** What there is to show: the plan as it is, or what is being cut. */
const wanted = (s: ModelState): PlanMark | null => { const plan = planOf(s); return plan ? shownOf(plan) : (s.splitting && s.cutSoFar?.shown) || null; };
async function renew(): Promise<void> {
  const mine = turn;
  for (;;) {
    const s = get(), plan = s.plan;
    if (mine !== turn || !plan || plan.edit) return;
    const mark = shownOf(plan), objects = mark.masks, ids = plan.items.map((i) => i.id), now = JSON.stringify([plan.part, objects.flatMap((o, i) => (o ? [ids[i], o] : []))]);
    if (now === sent || !objects.some(Boolean)) { if (!objects.some(Boolean) && s.quick) drop(); return; }
    const fresh = from !== plan.part || !sent, start = performance.now(), r = await askModel((a) => a.planPieces(plan.part, objects, ids, fresh));
    if (mine !== turn || !wanted(get())) return;
    if (fresh) made = new Map();
    for (const p of r.pieces) made.set(p.key, p);
    for (const id of made.keys()) if (!r.ids.includes(id)) made.delete(id);
    from = plan.part;
    seconds = (performance.now() - start) / 1000;
    // The plan was changed while this was made: these pieces are not shown, the next round makes those of the plan as it is.
    // While it is cut there is no such round: then nothing is shown of it but what is cut.
    const then = wanted(get());
    if (!then || !fits(mark, then)) continue;
    sent = now;
    set((n) => {
      const apart = n.quick ? n.quick.apart : n.apart ? undefined : { before: n.apart, now: splitterDefaults.planPieces.apart };
      return { quick: { ...mark, pieces: placed([...made.values()]), colours: n.quick?.colours ?? true, ...(apart && { apart }) }, ...(!n.quick && apart && { apart: apart.now }) };
    });
  }
}
function follow(): void {
  const s = get();
  if (!planOf(s) && !(s.splitting && s.cutSoFar?.shown)) return drop();
  if (!s.plan || s.plan.edit) return;
  if (working) { again = true; return; }
  // Without a preview the plan is shown as it always was.
  working = renew().catch(() => drop()).finally(() => { working = null; if (again) { again = false; follow(); } });
}
let waits = false, again = false;
/** Once what is being changed is changed: a plan put there only to be cut at once needs no preview. */
function later(): void {
  if (waits) return;
  waits = true;
  setTimeout(() => { waits = false; follow(); });
}
let last: PlanState['items'] | null = null;
useModel.subscribe((s, was) => {
  if (s.plan === was.plan && s.splitting === was.splitting && s.dots === was.dots && s.phase === was.phase) return;
  const items = s.plan && !s.plan.edit ? s.plan.items : null;
  if (items && items === last && s.splitting === was.splitting) return;
  last = items;
  if (s.plan || s.quick || from) later();
});

/** The preview, when it is what the view shows: not while a part is changed by clicks or dots, which need the model whole,
 * nor while a line is drawn across one, nor while a connector is chosen: the model is faded then, and the areas of the plan are drawn over it. Nor
 * from the moment that the plan is changed until its new pieces are there: old ones are never shown for a new plan, nor while that is cut. */
export const quickShown = (s: ModelState): Quick | null => (s.quick && !(s.plan && typeof s.joinShown?.of === 'number') && !s.dots && !s.seeInside && !s.onPlate && !s.plan?.edit && !s.plan?.line && !(s.plan?.lit && s.plan.litAt === undefined) && (s.plan ? fits(s.quick, shownOf(s.plan)) : !!s.cutSoFar?.shown && fits(s.quick, s.cutSoFar.shown)) ? s.quick : null);

const under = (k: string, of: string): boolean => k === of || k.startsWith(`${of}.`), css = (c: readonly number[], faint: boolean): string => rgbOf(c.map((v) => Math.round(faint ? 0.3 * v + 0.7 * 215 : v)));
/** The piece of the preview that something in the view is; undefined for anything else. */
export const quickPieceOf = (id: string): string | undefined => (id.startsWith('quick ') ? id.slice(6) : undefined);
/** What stands in the view instead of the parts: the pieces, and in the place of each that is cut already its exact parts. */
export function quickItems(s: ModelState, quick: Quick): { id: string; part?: ModelPart; shape: QuickPiece['shape']; way: Vec3; tint: string }[] {
  // The part looked at or pointed at, else those chosen to be grouped or split.
  const one = s.plan && (s.plan.walk ?? (s.plan.lit && s.plan.litAt !== undefined ? s.plan.items[s.plan.litAt]?.id : undefined)), lit = one ? [one] : s.plan ? partsChosen(s.plan) : [], tints = planTints(quick.order), ready = s.cutSoFar?.ready ?? {};
  return quick.pieces.flatMap((p) => {
    const id = partOfPiece(p.id), tint = css(tints.get(id) ?? BODY_TINT, lit.length > 0 && !lit.includes(id)), exact = (ready[id] ?? []).flatMap((k) => s.now.parts.filter((q) => under(q.key, k)));
    // The exact parts stand in the place of the first of its pieces.
    if (exact.length && p.id !== id) return [];
    return exact.length ? exact.map((part) => ({ id: part.key, part, shape: part.shape, way: p.way, tint })) : [{ id: `quick ${p.id}`, shape: p.shape, way: p.way, tint }];
  });
}
