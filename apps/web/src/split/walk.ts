/**
 * Go over the parts: the plan of Split it for me looked at part by part, places that may be wrong first, and put right on the model at once. What the
 * tools do to the plan is in `model.ts` (`fixPlan`), what they do to the skin in packages/mesh/src/planFix.ts. This is only the screen.
 */
import type { CutAway } from '@charm-studio/mesh';
import { create } from 'zustand';
import type { Vec3 } from '@charm-studio/core';
import { splitterDefaults } from '@charm-studio/defaults';
import { askModel, fixPlan, openWhileFixing, planFixed, recutPlan, reopenPlan, shownObjects, toRecut, useModel, walkPlan, type OpenPart, type PlanItem, type PlanState } from './model';
import type { PlanLook, PlanStray } from './planFixJob';

/** Something to look at on a part. `key` tells it from the others, also after corrections elsewhere. */
export interface Doubt { key: string; words: string; /** Goes to this part (its `id`, null: the body) with one click. */ give?: { stray: PlanStray; to: string | null }; at: Vec3; way: Vec3; radiusMm: number }
export interface Stop { id: string; doubt?: Doubt }
interface WalkState {
  stops: Stop[];
  at: number;
  way: 'click' | 'brush';
  add: boolean;
  brushMm: number;
  /** The edge goes to the groove or colour line beside a stroke. */
  settle: boolean;
  /** The last click: which of the areas round it was taken, and the plan before it. */
  click: { triangle: number; size: number; of: number; from: PlanItem[] } | null;
  /** How far the edge of the part was moved, and the plan before that. */
  edge: { mm: number; from: PlanItem[] } | null;
  look: PlanLook | null;
  /** The parts `look` is of. */
  of: PlanItem[] | null;
  waiting: number;
  /** Of a model that is cut already: how many parts have to be cut again. */
  recut: { again: number; of: number } | null;
}
const CLOSED: WalkState = { stops: [], at: 0, way: 'brush', add: true, brushMm: splitterDefaults.planFix.brushMm, settle: true, click: null, edge: null, look: null, of: null, waiting: 0, recut: null };
export const useWalk = create<WalkState>(() => CLOSED);
const { getState: get, setState: set } = useWalk;
const planNow = (): PlanState | null => useModel.getState().plan;
/** At most so many doubtful places: with more one stops looking. */
const MOST_DOUBTS = 10;

const mm2 = (v: number): string => (v < 100 ? `${v < 10 ? v.toFixed(1) : Math.round(v)} mm²` : `${(v / 100).toFixed(1)} cm²`);
export const partName = (i: PlanItem | undefined): string => i?.name || 'a part without a name';
/** Why a part of the plan is not cut, in a sentence. */
export const openWords = (o: OpenPart): string => (o.why === 'tiny' ? 'It is tiny and held in from all around.' : o.text ?? 'It could not be cut.');
/** What may be wrong in a plan, worst first, each on the part it is told at. */
export function doubtsOf(items: readonly PlanItem[], look: PlanLook, open: readonly OpenPart[] = []): Stop[] {
  // What could not be cut comes first, with the reason, where it is.
  const failed = open.flatMap((o): Stop[] => { const k = items.findIndex((i) => i.id === o.id), p = look.parts[k]; return p && items[k]!.on && (o.why === 'failed' || o.why === 'tiny') ? [{ id: o.id, doubt: { key: `open ${o.id}`, words: openWords(o), at: p.at, way: p.way, radiusMm: p.radiusMm } }] : []; });
  const strays = look.strays.flatMap((s): (Stop & { size: number })[] => {
    // What lies on the body is told at the part it seems to belong to.
    const on = items[s.from < 0 ? s.to : s.from], to = items[s.to];
    if (!on || (s.from >= 0 && items[s.from]!.locked) || to?.locked) return [];
    const it = s.loose ? `A loose bit of ${mm2(s.mm2)}` : `A patch of ${mm2(s.mm2)}`;
    const words = s.from < 0 ? `${it} beside it looks like it belongs to this part.` : `${it} here ${s.loose ? 'hangs on' : 'has the colour of'} ${to ? partName(to) : 'the body'}.`;
    return [{ id: on.id, size: s.mm2, doubt: { key: `${s.from < 0 ? 'body' : on.id} ${to?.id ?? 'body'} ${s.triangle}`, words, give: { stray: s, to: to?.id ?? null }, at: s.at, way: s.way, radiusMm: s.radiusMm } }];
  });
  const thin = look.parts.flatMap((p, k): (Stop & { size: number })[] => { const i = items[k]!; return p?.thin && !i.locked ? [{ id: i.id, size: p.mm2, doubt: { key: `thin ${i.id}`, words: 'It is very thin everywhere, so it may break. Make it wider, or join it with the part beside it.', at: p.at, way: p.way, radiusMm: p.radiusMm } }] : []; });
  return [...failed, ...[...strays, ...thin].sort((a, b) => b.size - a.size).slice(0, MOST_DOUBTS).map(({ size: _, ...s }) => s)];
}
/** The parts one goes through: those with a doubt first, then all in the order of the plan. */
const partsOf = (items: readonly PlanItem[]): PlanItem[] => items.filter((i) => i.on && i.object);

let turn = 0;
async function lookAnew(): Promise<PlanLook | null> {
  const plan = planNow(), mine = ++turn;
  if (!plan) return null;
  try {
    const look = await askModel((a) => a.planLook(plan.part, shownObjects(plan)));
    if (mine !== turn || !planNow()) return null;
    set({ look, of: plan.items, ...(plan.cut && { recut: await toRecut() }) });
    return look;
  } catch { return null; } // the parts can be gone over without it
}
/** Starts going over the parts, at `id` or at the first doubt. */
export async function openWalk(id?: string): Promise<void> {
  const plan = planNow(), first = plan && partsOf(plan.items)[0];
  if (!plan || !first || plan.edit) return;
  const { way, add, brushMm, settle } = get();
  set({ ...CLOSED, way, add, brushMm, settle, stops: partsOf(plan.items).map((i) => ({ id: i.id })), at: Math.max(0, partsOf(plan.items).findIndex((i) => i.id === id)), waiting: 1 });
  walkPlan(id ?? first.id);
  void askModel((a) => a.planReady(plan.part)).catch(() => undefined);
  const look = await lookAnew(), now = planNow();
  if (!now?.walk) return void set({ waiting: 0 });
  if (look && now.items.length === look.parts.length) {
    const stops = [...doubtsOf(now.items, look, openWhileFixing()), ...partsOf(now.items).map((i): Stop => ({ id: i.id }))], broke = stops.findIndex((s) => s.id === id && s.doubt?.key.startsWith('open ')), at = !id ? 0 : broke >= 0 ? broke : stops.findIndex((s) => s.id === id && !s.doubt);
    set({ stops, at: Math.max(0, at) });
    walkPlan(stops[Math.max(0, at)]!.id);
  }
  set((s) => ({ waiting: s.waiting - 1 }));
}
/** Goes over the parts of a model that is cut already: its plan comes back, on the model as it was. */
export async function walkCut(id?: string): Promise<void> { if (reopenPlan()) await openWalk(id); }
/** Cuts again what was changed, and shows the cut parts. */
export async function cutAgain(): Promise<void> { walkPlan(null); await recutPlan(); }
export const closeWalk = (): void => walkPlan(null);
export function goTo(at: number): void {
  const { stops } = get(), stop = stops[(at + stops.length) % stops.length];
  if (!stop) return;
  set({ at: stops.indexOf(stop), click: null, edge: null });
  walkPlan(stop.id);
}
export const goBy = (by: number): void => goTo(get().at + by);
/** It is right as it is: the next one, and this doubt does not come again. */
export function fine(): void {
  const { stops, at } = get();
  if (!stops[at]?.doubt) return goBy(1);
  const left = stops.filter((_, i) => i !== at);
  set({ stops: left });
  goTo(at % left.length);
}
export const itemAt = (plan: PlanState | null, id: string | undefined): number => plan?.items.findIndex((i) => i.id === id) ?? -1;

type Made = Awaited<ReturnType<typeof fixPlan>>;
/** The list follows the plan: parts that went leave it, new ones come in, and doubts that were put right are no longer told. */
let later: ReturnType<typeof setTimeout> | undefined;
/** Looked at once nothing was changed for a moment: the next correction does not wait for it. */
export function follow(): void {
  clearTimeout(later);
  later = setTimeout(followNow, 700);
}
function followNow(): void {
  const plan = planNow();
  if (!plan?.walk) return;
  void lookAnew().then((look) => {
    const now = planNow();
    if (!look || !now?.walk) return;
    const doubts = new Map(doubtsOf(now.items, look, openWhileFixing()).map((s) => [s.doubt!.key, s])), here = get().stops[get().at], parts = partsOf(now.items), known = new Set(parts.map((i) => i.id));
    const stops = [...get().stops.filter((s) => s.doubt && known.has(s.id)).flatMap((s) => { const d = doubts.get(s.doubt!.key); return d ? [d] : []; }), ...parts.map((i): Stop => ({ id: i.id }))];
    const at = stops.findIndex((s) => s.doubt?.key === here?.doubt?.key && s.id === now.walk);
    set({ stops, at: at >= 0 ? at : Math.max(0, stops.findIndex((s) => s.id === now.walk && !s.doubt)) });
  });
}
async function run(job: Promise<Made>): Promise<Made> {
  set((s) => ({ waiting: s.waiting + 1 }));
  try {
    const made = await job;
    if (made) follow();
    return made;
  } finally {
    set((s) => ({ waiting: Math.max(0, s.waiting - 1) }));
  }
}
const here = (): { plan: PlanState; part: number } | null => {
  const plan = planNow(), part = itemAt(plan, plan?.walk);
  if (!plan || part < 0) return null;
  if (plan.items[part]!.locked) { useModel.setState({ problem: 'This part is locked. Unlock it to change it.' }); return null; }
  return { plan, part };
};
const open = (): boolean => !!planNow()?.walk && !planNow()!.edit;

/** A click on the model; false when the parts are not gone over. */
export function walkSpot(from: Vec3, way: Vec3, on?: string): boolean {
  if (!open()) return false;
  const w = here();
  if (!w || get().way !== 'click') return true;
  void run(fixPlan({ kind: 'click', part: w.part, add: get().add, at: { from, way }, ...(on && { on }) })).then((made) => { if (made) set({ edge: null, click: made.click ? { ...made.click, from: w.plan.items } : null }); });
  return true;
}
/** Another size of what was clicked last. */
let sizing = 0;
export function sizeClick(size: number): void {
  const { click, add } = get(), w = here(), mine = ++sizing;
  if (!click || !w) return;
  set({ click: { ...click, size } });
  void run(fixPlan({ kind: 'click', part: itemAt({ ...w.plan, items: click.from }, w.plan.walk), add, at: { triangle: click.triangle }, size }, click.from, () => mine === sizing));
}
export function walkStroke(eye: Vec3, ways: Vec3[], on?: string, cut?: CutAway): boolean {
  if (!open()) return false;
  const w = here(), { add, brushMm, settle } = get();
  // `waiting` changes also when nothing was painted, so that the stroke is taken off the model.
  if (!w) { set((s) => ({ waiting: s.waiting + 1 })); set((s) => ({ waiting: s.waiting - 1 })); return true; }
  set({ click: null, edge: null });
  void run(fixPlan({ kind: 'brush', part: w.part, add, eye, ways, cut, radiusMm: brushMm / 2, ...(on && { on }), ...(settle && { settle: splitterDefaults.planFix.settle }) }));
  return true;
}
/** The whole edge out or in, from where it was before the slider was touched. While the slider goes only the newest place is worked out. */
let sliding = 0;
export function slideEdge(mm: number): void {
  const w = here(), mine = ++sliding;
  if (!w) return;
  const was = get().edge, from = was?.from ?? w.plan.items;
  set({ click: null, edge: { mm, from } });
  void run((was ? Promise.resolve() : planFixed()).then(() => fixPlan({ kind: 'edge', part: itemAt({ ...w.plan, items: from }, w.plan.walk), mm }, was ? from : undefined, () => !was || mine === sliding)));
}
/** One part of two; `to` null: with the body. */
export async function joinTo(to: string | null): Promise<void> {
  const w = here();
  if (!w) return;
  const next = to ?? get().stops.find((s) => s.id !== w.plan.walk)?.id;
  const made = await run(fixPlan({ kind: 'join', part: w.part, to: to === null ? -1 : itemAt(w.plan, to) }));
  if (!made) return;
  set({ click: null, edge: null, stops: get().stops.filter((s) => s.id !== w.plan.walk) });
  if (!next) return closeWalk();
  goTo(Math.max(0, get().stops.findIndex((s) => s.id === next && !s.doubt)));
}
/** Puts the doubt right: a stray bit goes where it belongs. One that has no such answer leaves the tools to the user. */
export async function fixDoubt(): Promise<void> {
  const d = get().stops[get().at]?.doubt, plan = planNow();
  if (!d || !plan) return;
  if (!d.give) return void set({ way: 'brush', add: true });
  const { stray, to } = d.give, from = stray.from < 0 ? -1 : itemAt(plan, plan.walk);
  const made = await run(fixPlan({ kind: 'bit', from, to: to === null ? -1 : itemAt(plan, to), triangle: stray.triangle, loose: stray.loose }));
  // It is right now: on to the next one.
  if (made) fine();
}
/** Another tool, or its size. */
export const setWalk = (change: Partial<Pick<WalkState, 'way' | 'add' | 'brushMm' | 'settle'>>): void => set({ ...change, click: null });

// Undo and redo, a part that was drawn, and the plan being closed.
useModel.subscribe((m, was) => {
  if (m.plan === was.plan || m.plan?.items === was.plan?.items) return;
  // Everything was one part, and that is taken back: there is something to go over again.
  if (m.plan?.cut && was.plan?.cut && !m.plan.walk && !m.plan.edit && !partsOf(was.plan.items).length && partsOf(m.plan.items).length) return void openWalk();
  const { click, edge } = get();
  if (!m.plan?.walk) return;
  // A step back or forth: what the sliders stood for is no longer there.
  if ((m.plan.forth?.length ?? 0) !== (was.plan?.forth?.length ?? 0) && (m.plan.forth?.length ?? 0) > 0) { if (click || edge) set({ click: null, edge: null }); follow(); }
  else if (!was.plan) { set({ click: null, edge: null }); follow(); }
});
if (import.meta.env.DEV && typeof window !== 'undefined') (window.__charmStudio ??= {}).walk = useWalk;
