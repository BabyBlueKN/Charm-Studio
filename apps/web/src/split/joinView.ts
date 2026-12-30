/**
 * The chosen joint seen through its parts (CX-57), as long as it is chosen: its connector, the hole for it and the cut face, as they were
 * made, and while its sliders move as they will be. Only the view and the numbers of the sliders: the parts are made by `place` in model.ts.
 */
import { splitterDefaults } from '@charm-studio/defaults';
import type { JoinAsk, JoinMade, TriMesh, Vec3 } from '@charm-studio/mesh';
import type { Focus, FocusShape } from '@charm-studio/render';
import { askModel, ownPins, planJoin, setPegJoint, setPlanItem, useModel, type Joined, type ModelState } from './model';
import { isMagnet, jointKey, type HandChoice, type JoinKind, type TunedKind, type Tune } from './recipe';
import { seamLines } from './shellSeam';
import type { FaceShown } from './worker';

/** A joint as it was made, by the names of its parts. */
export interface MadeJoin extends Omit<JoinMade, 'on' | 'into'> { on: string; into: string; props?: true }
/** `of`: the joint by its key, or the number in the plan. `ask`: the numbers shown. `live`: as the sliders stand, nothing is made yet. `stopped`: at the edge of the cut. */
/** The cut of a splitting tool (CX-56, `cutTool.ts`), shown like a joint: `of` begins with this. */
export const TOOL_CUT = 'tool ';
const isTool = (of: string | number): of is string => typeof of === 'string' && of.startsWith(TOOL_CUT);
/** Set by the tool: the face of the cut that is checked, and what keeps the numbers chosen for its connector. */
export const toolCut: { of: string | null; part: string; face: FaceShown | null; keep: ((change: { [K in keyof Tune]: Tune[K] | undefined }) => void) | null } = { of: null, part: '', face: null, keep: null };
export interface JoinView extends Focus { of: string | number; ask: JoinAsk; live: boolean; stopped: boolean; on: FaceShown | null }

const get = useModel.getState, set = useModel.setState, D = splitterDefaults.pegs;
const jointOf = (s: ModelState, of: string | number): Joined['joints'][number] | undefined => (typeof of === 'string' ? s.joined?.joints.find((j) => jointKey(...j.between) === of) : undefined);
/** The numbers with what was chosen by hand in place of them. */
export function withTune(ask: JoinAsk, t: Tune = {}): JoinAsk {
  const at = { ...(t.at && { at: [t.at[0], t.at[1]] as [number, number] }), ...(t.tiltDeg !== undefined && { tiltDeg: t.tiltDeg }), ...(t.towardDeg !== undefined && { towardDeg: t.towardDeg }) }, size = { ...(t.widthMm !== undefined && { widthMm: t.widthMm }), ...(t.depthMm !== undefined && { lengthMm: t.depthMm }), ...(t.gapMm !== undefined && { gapMm: t.gapMm }) };
  if (ask.kind === 'peg') return { ...ask, ...size, ...(ask.drill && t.pivot !== undefined && { pivot: t.pivot }), ...(t.turnDeg !== undefined && { turnDeg: t.turnDeg }), ...at };
  if (ask.kind === 'pin') return { ...ask, ...size, ...(t.count && { count: t.count === 1 ? 1 as const : 2 as const }), ...(t.betweenMm !== undefined && { betweenMm: t.betweenMm }), ...at };
  return ask.kind === 'taper' ? { ...ask, shape: { ...ask.shape, ...t.taper }, ...at } : ask;
}

/* The face of the cut, worked out once for each joint and each kind of connector on it. */
interface Cut { faces: [TriMesh, TriMesh] | null; shown: FaceShown | null; on: string; into: string | null; apartMm: number }
const cuts = new Map<string, Promise<Cut>>();
let cutsOf: object | null = null;
function cutOf(of: string | number): Promise<Cut | null> {
  const s = get(), about = typeof of === 'number' ? s.plan?.shown ?? null : s.now;
  if (isTool(of)) return Promise.resolve(of === toolCut.of && toolCut.face ? { faces: null, shown: toolCut.face, on: toolCut.part, into: null, apartMm: 0 } : null);
  if (cutsOf !== about) { cuts.clear(); cutsOf = about; }
  if (typeof of === 'number') {
    const item = s.plan?.items[of], part = s.plan?.part, plane = item?.plane;
    if (!item || !part || !plane) return Promise.resolve(null);
    return kept(`${of} ${item.object.length} ${plane.point.join()} ${item.shellSeam ?? ''}`, async () => ({ faces: null, shown: await askModel((a) => a.planFace(part, { plane, ...(item.edge && { edge: { loop: seamLines(item)[0]!.loop } }) }, !ownPins(item))), on: part, into: null, apartMm: 0 }));
  }
  const joint = jointOf(s, of);
  // While the parts are worked out again: the face of before, whichever connector was on it.
  if (!joint) return [...cuts.entries()].reverse().find(([k]) => k.startsWith(`${of} `))?.[1] ?? Promise.resolve(null);
  if (!joint.made) return Promise.resolve(null);
  const { on, into, way, apartMm } = joint.made, seat = joint.why === 'seated';
  return kept(`${of} ${on} ${way?.map((v) => v.toFixed(3)).join() ?? ''} ${seat}`, async () => {
    const r = await askModel((a) => a.joinFace(on, into, apartMm + (seat ? 1 : 0.5), { ...(way && { way }), middle: joint.at }));
    return { ...r, on, into, apartMm };
  });
}
function kept(key: string, make: () => Promise<Cut>): Promise<Cut> {
  const had = cuts.get(key);
  // Last used, last in the list.
  cuts.delete(key);
  const cut = had ?? make();
  cuts.set(key, cut);
  if (!had) cut.catch(() => cuts.delete(key));
  return cut;
}

const shapeOf = (kind: FocusShape['kind'], parts: readonly string[], { positions, indices }: Pick<TriMesh, 'positions' | 'indices'>): FocusShape => ({ kind, parts, positions, indices });
const facesOf = (cut: Cut | null): FocusShape[] => (cut?.faces ? cut.faces.map((f, i) => shapeOf('face', [i ? cut.into! : cut.on], f)) : []);
/** A round pocket as a closed drum. */
function drum(at: Vec3, way: Vec3, r: number, deep: number): TriMesh {
  const n = 32, a: Vec3 = Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], cross = (p: Vec3, q: Vec3): Vec3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], w = cross(way, a), l = Math.hypot(...w), u = w.map((v) => v / l) as Vec3, v = cross(way, u);
  const ring = (h: number): number[] => Array.from({ length: n }, (_, i) => { const c = r * Math.cos((2 * Math.PI * i) / n), s = r * Math.sin((2 * Math.PI * i) / n); return at.map((p, k) => p + h * way[k]! + c * u[k]! + s * v[k]!); }).flat();
  const mid = (h: number): number[] => at.map((p, k) => p + h * way[k]!), indices: number[] = [];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; indices.push(i, j, n + j, i, n + j, n + i, 2 * n, j, i, 2 * n + 1, n + i, n + j); }
  return { positions: Float32Array.from([...ring(0), ...ring(deep), ...mid(0), ...mid(deep)]), indices: Uint32Array.from(indices) };
}

/** Counts what is asked for: only the last one is shown. */
let asked = 0;
/** Shows a joint as it was made. */
async function showMade(of: string): Promise<void> {
  const s = get(), joint = jointOf(s, of), joined = s.joined, mine = ++asked;
  if (!joint?.made || !joined) return;
  const soon = cutOf(of).catch(() => null), first = await Promise.race([soon, new Promise<undefined>((r) => setTimeout(r, 100))]), still = (): boolean => mine === asked && get().joined === joined && get().pegPick === of;
  // The connector at once; its cut face, which takes longer on a large figure, when it is there.
  if (still()) drawMade(of, joint, joined, first ?? null);
  if (first !== undefined) return;
  const cut = await soon;
  if (still()) drawMade(of, joint, joined, cut);
}
function drawMade(of: string, joint: Joined['joints'][number], joined: Joined, cut: Cut | null): void {
  if (!joint.made) return;
  const s = get(), here = <T extends { between: [string, string] }>(list: readonly T[]): T[] => list.filter((x) => jointKey(...x.between) === of);
  const { between, made: { ask, way, reach }, why } = joint, near = [...between], magnets = here(joined.magnets), seat = why === 'seated' ? near.find((k) => joined.now.parts.find((p) => p.key === k)?.clean?.connectors.length) ?? near[0]! : null, plain = seat === null || magnets.some((m) => m.hold);
  const shapes = [
    ...(plain ? facesOf(cut) : (cut?.faces ?? []).map((f, i) => { const k = i ? cut!.into! : cut!.on; return shapeOf(k === seat ? 'plug' : 'hole', [k], f); })),
    ...here(joined.pegs).map((p) => shapeOf('plug', p.between, p.shape)), ...here(joined.inner).map((p) => shapeOf('plug', [p.on], p.shape)), ...here(joined.holes).map((h) => shapeOf('hole', [h.into], h.shape)),
    ...here(joined.discs).filter((d) => !d.mark).map((d) => shapeOf('plug', [d.part], d.shape)),
    ...magnets.flatMap((m) => m.pairs.flatMap((p, i) => p.pockets.map((q, k) => shapeOf('hole', [m.parts[i]![k]!], drum(q.at, q.way, q.diameterMm / 2, q.depthMm))))),
  ].filter((f) => f.indices.length);
  const slides = !(ask.kind === 'peg' && ask.also);
  set({ joinShown: { of, near, shapes, ask, live: false, stopped: false, on: cut?.shown ?? null, ...(way && slides && ask.kind !== 'none' && !isMagnet(s.pegs.joints?.[of]) && { grab: { at: joint.at, way }, ...(reach && !drilled(ask) && { handle: { ...reach, parts: ask.kind === 'peg' && ask.loose ? between : [joint.made.on] } }) }) } });
}

/** A round pin of its own: it goes straight in, as its bit does. */
const drilled = (ask: JoinAsk): boolean => ask.kind === 'peg' && !!ask.drill;
/** Whether the numbers are those of a connector of this kind. */
export const isOf = (ask: JoinAsk, kind: JoinKind): boolean => (kind === 'dowel' ? drilled(ask) : ask.kind === kind && !drilled(ask));
let waits: { of: string | number; ask: JoinAsk; known: JoinAsk | null; done: ((v: JoinView | null) => void)[] } | null = null, running = false;
/** Shows a joint, or a cut of the plan, with these numbers. While one is worked out only the last one asked for waits. `known`: numbers that fit. */
export function showJoin(of: string | number, ask: JoinAsk, known: JoinAsk | null = null): Promise<JoinView | null> {
  asked++;
  return new Promise((done) => {
    waits = { of, ask, known, done: [...(waits?.done ?? []), done] };
    if (!running) void run();
  });
}
async function run(): Promise<void> {
  running = true;
  while (waits) {
    const { of, ask, known, done } = waits, mine = asked;
    waits = null;
    let view: JoinView | null = null;
    try {
      const cut = await cutOf(of), on = cut?.shown;
      if (cut && on) {
        const r = await askModel((a) => a.joinShown(on.face, ask, cut.apartMm, known)), loose = ask.kind === 'peg' && !!ask.loose && !!cut.into, both = cut.into ? [cut.on, cut.into] : [cut.on];
        view = { of, near: both, ask: r.got, live: true, stopped: r.stopped, on, ...(r.plug && !(ask.kind === 'peg' && ask.also) && { grab: { at: on.face.middle, way: on.face.way }, ...(r.reach && !drilled(ask) && { handle: { ...r.reach, parts: loose ? both : [cut.on] } }) }), shapes: [
          ...(cut.faces ? facesOf(cut) : [shapeOf('face', [cut.on], r.face)]), ...(r.hole ? [shapeOf('hole', [loose ? cut.on : (cut.into ?? cut.on)], r.hole)] : []), ...(r.plug ? [shapeOf('plug', loose ? both : [cut.on], r.plug)] : []),
        ] };
        // Not once something else was asked for, or the joint was left.
        if (mine === asked && (typeof of === 'number' ? !!get().plan : isTool(of) ? toolCut.of === of : get().pegPick === of)) set({ joinShown: view });
      }
    } catch (e) {
      console.warn('The connector could not be shown:', e);
    }
    done.forEach((d) => d(view));
  }
  running = false;
}
/** Shows none, or none of `of`. */
export function hideJoin(of?: string | number): void {
  if (of !== undefined && get().joinShown?.of !== of) return;
  asked++;
  if (get().joinShown) set({ joinShown: null });
}

/** Something else is being done with the model, which needs it solid. */
export const otherTool = (s: ModelState, of: string | number): boolean => !isTool(of) && (s.onPlate || !!(s.plane || s.places || s.drawing || s.dots || s.choosing || s.choice || s.base || s.mend || s.spots || s.around || s.dividing || s.marking) || (typeof of === 'number' ? !s.plan || !!s.plan.edit : !!s.plan));
// A joint is shown as long as it is chosen, again when its parts were worked out anew, and again after another tool.
useModel.subscribe((s, was) => {
  const of = s.pegPick;
  if (of !== was.pegPick && typeof s.joinShown?.of === 'string') hideJoin();
  if (!of || !s.joined || s.joined.now !== s.now || otherTool(s, of)) return;
  if (of !== was.pegPick || s.joined !== was.joined || otherTool(was, of)) void showMade(of);
});

/** What a connector of this kind gets there by itself, about: until it is made. */
export async function joinStartOf(of: string | number, kind: TunedKind): Promise<JoinAsk | null> {
  const cut = await cutOf(of).catch(() => null), on = cut?.shown;
  return on ? askModel((a) => a.joinStart(on.face, kind, get().pegs.gapMm) as Promise<JoinAsk>).catch(() => null) : null;
}

/** Keeps numbers chosen for a joint or a planned cut; undefined: back to what the app picks. */
export function keepTune(of: string | number, kind: JoinKind, change: { [K in keyof Tune]: Tune[K] | undefined }): void {
  if (typeof of === 'number') {
    const item = get().plan?.items[of];
    if (!item) return;
    const tune = clean({ ...(planJoin(item, get().pegs.all) === kind ? item.tune : {}), ...change });
    return setPlanItem(of, { ...(kind !== 'none' && { connector: kind }), tune });
  }
  if (isTool(of)) return void toolCut.keep?.(change);
  // A peg that nothing was chosen for stays the automatic one, with this number.
  setPegJoint(of, { ...(kind !== 'peg' && { mode: kind === 'none' ? 'off' as const : kind }), ...change } as HandChoice);
}
const clean = (t: { [K in keyof Tune]: Tune[K] | undefined }): Tune => Object.fromEntries(Object.entries(t).filter(([, v]) => v !== undefined)) as Tune;
export const round2 = (v: number): number => Math.round(v * 100) / 100;

const { every, near } = D.hand.tiltSnapDeg;
/** Stays a little at 0 and at every 15 degrees. */
export const snap = (deg: number): number => { const at = every * Math.round(deg / every); return Math.abs(deg - at) <= near ? at : Math.round(deg); };
let leaning: { of: string | number; ask: JoinAsk; handle: NonNullable<Focus['handle']>; way: Vec3 } | null = null;
/** The end of the connector is dragged: `to` is where it is held now, in the model's own place. */
export function tiltJoin(to: Vec3, done: boolean): void {
  const s = get(), view = s.joinShown, on = view?.on, dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (!view?.handle || !view.grab || !on || s.busy || view.ask.kind === 'none') { leaning = null; return; }
  if (leaning?.of !== view.of) leaning = { of: view.of, ask: view.ask, handle: view.handle, way: view.grab.way };
  const { of, ask, handle, way } = leaning, d = to.map((v, k) => v - handle.base[k]!) as Vec3, x = dot(d, on.right), y = dot(d, on.up), most = D.hand.tiltDeg[1];
  const tiltDeg = Math.min(most, snap((Math.atan2(Math.hypot(x, y), Math.max(1e-6, dot(d, way))) * 180) / Math.PI)), towardDeg = tiltDeg ? (snap((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360 : 0;
  const shown = showJoin(of, { ...ask, tiltDeg, towardDeg }, ask);
  if (!done) return;
  leaning = null;
  const { tiltDeg: was = 0, towardDeg: toward = 0 } = ask;
  if (tiltDeg === was && (!tiltDeg || towardDeg === toward)) return;
  void shown.then((v) => { if (v && ask.kind !== 'none') keepTune(of, ask.kind, tiltDeg ? { tiltDeg, towardDeg } : { tiltDeg: undefined, towardDeg: undefined }); });
}

/* Dragged over its cut in the view. */
let from: { of: string | number; ask: JoinAsk } | null = null;
export function dragJoin(by: Vec3, done: boolean): void {
  const s = get(), view = s.joinShown, on = view?.on, dot = (a: Vec3): number => a[0] * by[0] + a[1] * by[1] + a[2] * by[2];
  if (!view || !on || s.busy || view.ask.kind === 'none') { from = null; return; }
  if (from?.of !== view.of) from = { of: view.of, ask: view.ask };
  const { of, ask } = from, [least, most] = D.hand.placeMm, within = (v: number): number => Math.min(most, Math.max(least, round2(v))), at: [number, number] = [within(ask.at[0] + dot(on.right)), within(ask.at[1] + dot(on.up))];
  const shown = showJoin(of, { ...ask, at }, ask);
  if (!done) return;
  from = null;
  // A press that did not move it changes nothing.
  if (Math.hypot(...by) < 0.05) return;
  void shown.then((v) => { if (v && ask.kind !== 'none') keepTune(of, drilled(ask) ? 'dowel' : ask.kind, { at: [round2(v.ask.at[0]), round2(v.ask.at[1])] }); });
}
