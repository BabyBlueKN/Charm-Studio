/**
 * What the splitting tools ask of the model's worker (CX-56): the part under a click, worked out in a worker of its own (`pick.worker.ts`), and a cut
 * along any closed line: planned, shown and made with the engine of `loopPlug` in packages/mesh. Part of the worker's own API (`worker.ts`).
 */
import * as Comlink from 'comlink';
import { splitterDefaults } from '@charm-studio/defaults';
import { lineFace, type GivenLine } from '@charm-studio/mesh';
import { givenOf } from './givenLine';
import { acrossOf, choiceShape, CLEANUP, CURVE_CUT_SIZES, cutAlongLoop, cutLoopPlug, cutTaper, taperShown, type TaperCut, insideLine, isFatal, loopPlan, MeshError, neighboursOf, packChoice, plugPreview, reachOf, readyForLoops, taperFace, TriTree, withMiddle, type WholeFigure, type Engine, type LoopPlan, type LoopPlugSizes, type LoopPlugWhy, type PlugShape, type PlugSide, type CurveCut, type CurveCutSizes, type LoopPlugCut, type TriMesh, type Vec3, type Hand, type LineBy, sideBehind, unpackChoice } from '@charm-studio/mesh';
import { facingOf, PickJob, type PickName, type PickShape, type PickShown, type PickTouch, type PickAsk, type PickStroke } from './pickJob';
import type { PickWorkerApi } from './pick.worker';
import type { Joint, Touching } from './freeJob';
import { outlineSizes, taperSizes, type OutlineStep, type Plane, type TaperStep } from './recipe';
import type { FaceShown, SeamCutData } from './worker';

type Mesh = TriMesh & { source: Int32Array };
/** `standsMm3`: the support the part needs standing on that face, an estimate; null when it is not known. `on`: the face as each of the two has it, for a connector on it. */
export interface CutLine { ok: true; /** Of a line that is not flat: `on` is the face as the cut makes it (`cutTry`), no longer about. */ exact?: true; /** The line without the small rings in it that were taken out; it is cut along this one. */ line?: Vec3[]; flat: boolean; /** Of a line that is nearly flat: where its plane meets the skin. */ level?: Vec3[]; unevenMm: number; areaMm2: number; partMm3: number; way: Vec3; plane: Plane; standsMm3: number | null; on: { part: FaceShown; body: FaceShown } }
export interface CutLineFailed { ok: false; why: LoopPlugWhy }
/** The plug as it will be. `needsMm3`: the support the part needs with the plug on it or on the body, an estimate; null where none fits. */
export interface PlugShown { ok: true; face: TriMesh; plug: TriMesh | null; hole: TriMesh | null; on: 'part' | 'body' | null; best: 'part' | 'body'; plugMm: number; widthMm: number; coverShare: number; needsMm3: { part: number | null; body: number | null } }

/**
 * The flat face behind a line that is not flat, about as `cutAlongLoop` makes it: a little below the lowest point of the line, and smaller than
 * what the line goes round, as its wall leans inward. It lies at the right height and looks the right way, but its edge is up to 3.5 mm
 * beside the one that is cut and its middle up to 1 mm (measured on two figures of 150 mm). So it is only what `cutLine` hands on at
 * once; before a connector is shown on it, `cutTry` gives the face as it is cut.
 */
function floorOf(line: readonly Vec3[], way: Vec3): { ring: Vec3[]; point: Vec3 } {
  const { marginMm, wallDeg, mostIn } = { ...CURVE_CUT_SIZES, ...splitterDefaults.curveCut }, up = (q: Vec3): number => q[0] * way[0] + q[1] * way[1] + q[2] * way[2], floor = Math.min(...line.map(up)) - marginMm, flat = line.map((q) => { const h = up(q) - floor; return { q: q.map((v, k) => v - h * way[k]!) as Vec3, h }; });
  const point = [0, 1, 2].map((k) => flat.reduce((s, { q }) => s + q[k]!, 0) / flat.length) as Vec3, lean = Math.tan((wallDeg * Math.PI) / 180);
  return { point, ring: flat.map(({ q, h }) => { const d = Math.hypot(...q.map((v, k) => v - point[k]!)), keep = Math.max(1 - mostIn, 1 - (h * lean) / Math.max(d, 1e-6)); return q.map((v, k) => point[k]! + keep * (v - point[k]!)) as Vec3; }) };
}
/** How far these edges, given as pairs of points, go away from a closed line, mm: looked at from end to end, as a long one can cross the line. */
function fromLine(edges: Float32Array, line: readonly Vec3[]): number {
  let most = 0;
  for (let i = 0; i < edges.length; i += 6) {
    const p = edges.subarray(i, i + 3), q = edges.subarray(i + 3, i + 6), steps = Math.max(1, Math.ceil(Math.hypot(q[0]! - p[0]!, q[1]! - p[1]!, q[2]! - p[2]!)));
    for (let s = 0; s <= steps; s++) most = Math.max(most, away([0, 1, 2].map((c) => p[c]! + (s / steps) * (q[c]! - p[c]!)) as Vec3, line));
  }
  return most;
}
function away(at: Vec3, line: readonly Vec3[]): number {
  let near = Infinity;
  line.forEach((a, k) => {
    const b = line[(k + 1) % line.length]!, u = b.map((v, c) => v - a[c]!), long = u.reduce((t, v) => t + v * v, 0) || 1, h = Math.max(0, Math.min(1, u.reduce((t, v, c) => t + v * (at[c]! - a[c]!), 0) / long));
    near = Math.min(near, Math.hypot(...u.map((v, c) => a[c]! + h * v - at[c]!)));
  });
  return near;
}
/** What `cutTry` is asked: the cut as `outlineCut` makes it, or the one along a line that is not flat, with a flat floor for a peg or a pin (`loopCut` of the worker). */
/** `why`: nothing stands in the way; what does could not be told from the part; or a side would be in pieces. */
export type AreaBehind = { ok: true; text: string; shape: PickShape; front: { text: string; shape: PickShape }; /** The line where it lies on the skin, for the cut to follow. */ given: GivenLine[] } | { ok: false; why: 'nothing'; front: null; /** Over the skin all the way. */ line: Vec3[] } | { ok: false; why: 'front' | 'pieces'; front: { text: string; shape: PickShape } | null };
export type CutAsked = { outline: OutlineStep['outline'] } | { taper: TaperStep['taper']; /** Where the raised side has no room, the other one may have it. */ either?: true } | { loop: Vec3[]; way: Vec3 };
/** `on`: of a cut with a flat floor, that floor as it was cut. */
export type CutTried = { ok: true; on?: CutLine['on']; /** Of a taper: which side it is on, how deep it is, and the face of the cut as it is made. */ taper?: { on: 'part' | 'body'; deepMm: number; face: TriMesh; flatMm2: number } } | { ok: false; message: string; stretch: { from: number; to: number } | null; /** The piece itself is too thin to print: no other way of cutting helps. */ thin?: true };
/**
 * A cut that was tried before Cut was pressed (`cutTry`), so that what is in its way is said before, and not after. It is kept until the
 * same cut is asked for, which then is not worked out again, or until another is tried or the tools are closed. One for the whole worker.
 */
let tried: { mesh: Mesh; about: string; outline?: Extract<LoopPlugCut, { ok: true }>; loop?: CurveCut; taper?: TaperCut } | null = null;
/** Share a completed preview with the disposable cutter. Its usual mesh and line checks still apply. */
export const triedOn = (mesh: Mesh): typeof tried => tried?.mesh === mesh ? tried : null;
export function loadTried(previous: typeof tried): void { tried = previous; }
const aboutLoop = (points: readonly Vec3[], way: Vec3): string => JSON.stringify(['loop', points, way]);
/** The cut along this line with a flat floor as it was tried just before, or null: for `loopCut` of the worker, a new cut whose seams are fixed. It is handed out once. */
export function loopTried(mesh: TriMesh, points: readonly Vec3[], way: Vec3): CurveCut | null {
  const had = tried;
  if (!had?.loop || had.mesh !== mesh || had.about !== aboutLoop(points, way)) return null;
  tried = null;
  return had.loop;
}
/**
 * The flat floor of the recess that a cut along a line leaves in the rest, read off the rest itself: the edge of its triangles that lie in
 * the plane through `point` across `way` and look along `way`. It lies the end gap under the floor of the piece and is smaller than that,
 * as the wall leans. Null where the rest has no such floor.
 */
function recessFloor({ positions: p, indices: x }: TriMesh, point: Vec3, way: Vec3): Vec3[] | null {
  const high = (v: number): number => (p[3 * v]! - point[0]) * way[0] + (p[3 * v + 1]! - point[1]) * way[1] + (p[3 * v + 2]! - point[2]) * way[2];
  // Corners are told apart by where they are: a mesh may have one corner twice.
  const name = (v: number): string => `${Math.round(p[3 * v]! * 1e4)} ${Math.round(p[3 * v + 1]! * 1e4)} ${Math.round(p[3 * v + 2]! * 1e4)}`, next = new Map<string, string>(), sides = new Set<string>(), at = new Map<string, Vec3>();
  for (let t = 0; t < x.length; t += 3) {
    const [a, b, c] = [x[t]!, x[t + 1]!, x[t + 2]!];
    if (![a, b, c].every((v) => Math.abs(high(v)) < FLOOR_NEAR_MM)) continue;
    const e = [0, 1, 2].map((k) => p[3 * b + k]! - p[3 * a + k]!), f = [0, 1, 2].map((k) => p[3 * c + k]! - p[3 * a + k]!), n = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!];
    if (!(n[0]! * way[0] + n[1]! * way[1] + n[2]! * way[2] > 0)) continue;
    const names = [a, b, c].map((v) => { const k = name(v); at.set(k, [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!]); return k; });
    for (let k = 0; k < 3; k++) if (names[k] !== names[(k + 1) % 3]) sides.add(`${names[k]!}|${names[(k + 1) % 3]!}`);
  }
  for (const side of sides) { const [from, to] = side.split('|') as [string, string]; if (!sides.has(`${to}|${from}`)) next.set(from, to); }
  let ring: string[] = [];
  const seen = new Set<string>();
  for (const first of next.keys()) {
    const round: string[] = [];
    for (let k: string | undefined = first; k !== undefined && !seen.has(k); k = next.get(k)) { seen.add(k); round.push(k); }
    if (round.length > ring.length) ring = round;
  }
  return ring.length < 3 ? null : ring.map((k) => at.get(k)!);
}
/** The faces a cut made, of one of its parts: they lie on no triangle of the model. */
function cutFaces({ mesh: { positions: p, indices: x, source } }: { mesh: Mesh }): TriMesh {
  const own = Array.from(source, (s, t) => (s < 0 ? t : -1)).filter((t) => t >= 0), positions = new Float32Array(9 * own.length);
  own.forEach((t, i) => { for (let k = 0; k < 9; k++) positions[9 * i + k] = p[3 * x[3 * t + Math.floor(k / 3)]! + (k % 3)]!; });
  return { positions, indices: Uint32Array.from({ length: 3 * own.length }, (_, i) => i) };
}
const buffersOf = (m: TriMesh): ArrayBuffer[] => [m.positions, m.indices].map((a) => a.buffer as ArrayBuffer);
const aboutTaper = (t: TaperStep['taper']): string => JSON.stringify(['taper', t.line, t.way, t.on, t.shape, t.sizes]);
/** How far a part reaches along a way, mm. */
function reachAlong({ positions: p }: TriMesh, way: Vec3): number {
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < p.length; i += 3) { const h = p[i]! * way[0] + p[i + 1]! * way[1] + p[i + 2]! * way[2]; if (h < low) low = h; if (h > high) high = h; }
  return high - low;
}
/** Said where one of the two parts of a new cut would be a film (`cutTools.leastThickMm`): the piece first, as it is the one that is looked at. */
function tooThin(piece: TriMesh, rest: TriMesh, way: Vec3): string | null {
  const least = splitterDefaults.cutTools.leastThickMm, [mine, yours] = [reachAlong(piece, way), reachAlong(rest, way)], said = (mm: number): string => (mm < 0.1 ? 'less than 0.1' : mm.toFixed(1));
  if (mine < least) return `The piece would be only ${said(mine)} mm thick: too thin to print. Move the line further in.`;
  return yours < least ? `What is left behind this line would be only ${said(yours)} mm thick: too thin to print. Move the line.` : null;
}
/** A piece cut with a flat floor that still shows this much of the lid over its line, against its floor, did not come off whole (see `lidMm2` of `cutAlongLoop`). */
const LID_SHARE = 0.5;
/** Corners this near the plane of a floor lie on it, mm: more than the rounding of a corner, far less than any gap. */
const FLOOR_NEAR_MM = 1e-3;
const NOT_ROUND = 'What is inside this line does not come free along it: the line does not go all the way round it. Draw the line on the skin all round the part.';
const STOPPED = 'The part could not be looked over, perhaps because that needs more memory than this browser gives. Draw around it instead.';

interface Given {
  part(key: string): Mesh;
  /** The whole model that a part was cut from, or undefined for one that is whole or when it is not known any more. */
  whole(key: string): Promise<WholeFigure | undefined>;
  /** Told which way a whole model faces, for the parts that are cut from it. */
  faces(mesh: Mesh, front: Vec3): void;
  /** The colour of each triangle of a part, or null. */
  colours(mesh: Mesh): Promise<Uint8Array | null>;
  engine(): Promise<Engine>;
  /** Keeps the two parts of a cut, largest first, and hands them on. */
  keep(key: string, list: { mesh: Mesh; side: 1 | -1 }[], fix: number, way: Vec3, /** The line that was asked for: the check after the cut measures against it. */ line: Vec3[], /** It has a taper and then a flat face. */ flat?: true): Promise<{ cutCheck?: SeamCutData['cutCheck']; parts: NonNullable<SeamCutData['parts']>; seams?: SeamCutData['seams']; seats?: SeamCutData['seats'] }>;
  /** The numbers a new cut along a line is made with (`loopCut` of the worker), by the cleanup its seams are put right with. */
  loopSizes(fix: number): CurveCutSizes;
  /** Builds what dots on a part need; it is kept with the part. */
  skin(key: string): void;
  /**
   * The closed line through dots, behind what stands in the way of these of its legs: `by`: where it goes by the skin, `tops`: where that stands out most, `covered`: places on
   * it, `beside`: the dots at both sides of it.
   */
  behindLine(key: string, dots: Vec3[], legs: number[]): { line: Vec3[]; by: (LineBy | null)[]; tops: Vec3[]; covered: Vec3[]; beside: Vec3[] };
  /** The line round the place a plane goes through a part. */
  around(key: string, plane: Plane): Vec3[] | undefined;
}

export function toolDesk({ part, whole, faces, colours, engine, keep, around, skin, loopSizes, behindLine }: Given) {
  let picker: { mesh: Mesh; api: Comlink.Remote<PickWorkerApi>; ready: Promise<PickName[]>; lost: Promise<never>; end(): void } | null = null;
  const noPick = (): void => { picker?.end(); picker = null; };
  const pickerOf = (key: string): NonNullable<typeof picker> => {
    const mesh = part(key);
    if (picker?.mesh === mesh) return picker;
    noPick();
    const worker = new Worker(new URL('./pick.worker.ts', import.meta.url), { type: 'module', name: 'pick' }), api = Comlink.wrap<PickWorkerApi>(worker);
    let fails!: (e: Error) => void;
    const lost = new Promise<never>((_, reject) => { fails = reject; });
    lost.catch(() => undefined);
    worker.onerror = () => { fails(new Error(STOPPED)); if (picker === mine) picker = null; worker.terminate(); };
    const mine = { mesh, api, lost, ready: Promise.race([Promise.all([colours(mesh), whole(key)]).then(async ([c, from]) => { const names = await api.prepare({ positions: mesh.positions, indices: mesh.indices, source: mesh.source }, c, from); if (!from) faces(mesh, await api.front()); return names; }), lost]), end: () => { worker.terminate(); fails(new Error('This part is no longer looked over.')); } };
    mine.ready.catch(() => undefined);
    return (picker = mine);
  };
  const asked = async <T>(key: string, job: (api: Comlink.Remote<PickWorkerApi>) => Promise<T>): Promise<T> => { const p = pickerOf(key); await p.ready; return Promise.race([job(p.api), p.lost]); };

  let last: { mesh: Mesh; about: string; plan: LoopPlan } | null = null;
  const planOf = (key: string, line: readonly Vec3[], way: Vec3 | null, sizes: LoopPlugSizes): LoopPlan | { ok: false; why: LoopPlugWhy } => {
    const mesh = part(key), about = JSON.stringify([line, way, sizes]);
    if (last?.mesh === mesh && last.about === about) return last.plan;
    last = null;
    const plan = loopPlan(mesh, line, sizes, way ? { toward: way } : {});
    if (plan.ok) last = { mesh, about, plan };
    return plan;
  };
  const needs = (s: PlugSide): number | null => s.part?.supportMm3 ?? null;
  return {
    /** What a line on a part needs is built before there is one: a second or two each on a large part, so other work gets its turn between the two. */
    async lineReady(key: string): Promise<void> {
      skin(key);
      await new Promise((go) => setTimeout(go, 0));
      readyForLoops(part(key));
    },
    /** Looks a part over for `pickUnder`, `pickTouch` and `pickParts`, which wait for it. What was found that has a name. */
    pickReady: (key: string): Promise<PickName[]> => pickerOf(key).ready,
    async pickUnder(key: string, from: Vec3, way: Vec3, had: number): Promise<{ thing: number; shape: PickShape | null }> {
      const r = await asked(key, (a) => a.under(from, way, had) as Promise<{ thing: number; shape: PickShape | null }>);
      return Comlink.transfer(r, r.shape ? [r.shape.positions, r.shape.indices, r.shape.edge].map((a) => a.buffer as ArrayBuffer) : []);
    },
    /** Free what touches (`freeJob.ts`), on the same looked-over part. */
    freeFind: (key: string): Promise<Touching[]> => asked(key, (a) => a.touching() as Promise<Touching[]>),
    freeAt: (key: string, from: Vec3, way: Vec3): Promise<Touching | null> => asked(key, (a) => a.touchingAt(from, way) as Promise<Touching | null>),
    freeJoin: (key: string, object: string, from: Vec3, way: Vec3): Promise<Joint | null> => asked(key, (a) => a.joinAt(object, from, way) as Promise<Joint | null>),
    pickTouch: (key: string, from: Vec3, way: Vec3): Promise<PickTouch | null> => asked(key, (a) => a.touch(from, way)),
    /** The way a whole model faces that was cut before anything looked it over, as one that is opened again: up to 40 s on the largest, beside this worker. By the Front view where it could not be looked over. */
    async facing(mesh: Mesh): Promise<Vec3> {
      const rgb = await colours(mesh);
      if (typeof Worker === 'undefined') return facingOf(mesh, rgb);
      const worker = new Worker(new URL('./pick.worker.ts', import.meta.url), { type: 'module', name: 'pick' });
      try {
        return await Promise.race([Comlink.wrap<PickWorkerApi>(worker).facing({ positions: mesh.positions, indices: mesh.indices, source: mesh.source }, rgb), new Promise<never>((_, reject) => { worker.onerror = () => reject(new Error(STOPPED)); })]);
      } catch {
        return [0, -1, 0];
      } finally {
        worker.terminate();
      }
    },
    /**
     * The names that Click a part gives, for a plan of the same part: one name for one thing. It is looked over beside this worker, from this call
     * on, while the plan is made. The names are null where it could not be looked over; what was started only for them ends with them.
     */
    pickNames(key: string): { of(objects: string[]): Promise<(string | null)[] | null>; end(): void } {
      if (typeof Worker === 'undefined') { const mesh = part(key); return { of: async (objects) => new PickJob(mesh, await colours(mesh), await whole(key)).namesOf(objects), end: () => undefined }; }
      const had = picker?.mesh === part(key), mine = pickerOf(key);
      return {
        of: (objects) => mine.ready.then(() => Promise.race([mine.api.namesOf(objects), mine.lost])).catch(() => null),
        end: () => { if (!had && picker === mine) noPick(); },
      };
    },
    /** The middle of a triangle: where a thing chosen by its name is marked. */
    pickMiddle(key: string, triangle: number): Vec3 { const { positions: p, indices: x } = part(key); return [0, 1, 2].map((i) => (p[3 * x[3 * triangle]! + i]! + p[3 * x[3 * triangle + 1]! + i]! + p[3 * x[3 * triangle + 2]! + i]!) / 3) as Vec3; },
    /** Only the skin of one part of a plan can be taken from now on; null: there is no plan. */
    pickInPlan: (key: string, objects: string[] | null): Promise<void> => asked(key, (a) => a.inPlan(objects)),
    pickStroke: (key: string, ask: PickAsk, stroke: PickStroke): Promise<Hand | null> => asked(key, (a) => a.stroke(ask, stroke) as Promise<Hand | null>),
    /** What is chosen as a plan keeps it. */
    pickObject: (key: string, ask: PickAsk): Promise<string> => asked(key, (a) => a.object(ask)),
    async pickParts(key: string, ask: PickAsk): Promise<PickShown> {
      const r = await asked(key, (a) => a.pick(ask) as Promise<PickShown>);
      return Comlink.transfer(r, r.shape ? [r.shape.positions, r.shape.indices, r.shape.edge].map((a) => a.buffer as ArrayBuffer) : []);
    },
    /** The tools are closed: what was worked out for them goes. */
    noPick(): void { noPick(); last = null; tried = null; },

    /**
     * What lies inside a closed line on the skin, its smaller side, as the text a choice is kept with, and its shape to show. Null where the
     * line does not part the skin in two: something inside it goes on elsewhere, a tail that comes out of a belly.
     */
    areaInside(key: string, line: Vec3[]): { text: string; shape: PickShape } | null {
      const mesh = part(key), near = neighboursOf(mesh.indices, mesh.positions.length / 3), tree = new TriTree(mesh.positions, mesh.indices);
      // Beside a thin rim a wide strip along the line reaches over to its other side: then once more with a narrow one.
      let on: Uint8Array | null = null;
      for (const bandMm of splitterDefaults.cutTools.besideLineMm) if ((on = insideLine(mesh, near, tree, line, null, { ...splitterDefaults.planFix.line, bandMm }))) break;
      if (!on) return null;
      const shape = choiceShape(mesh, near, on);
      // Large triangles cannot follow the line: then this is not what was drawn.
      if (fromLine(shape.edge, line) > splitterDefaults.cutTools.edgeFromLineMm) return null;
      return Comlink.transfer({ text: packChoice(mesh, on), shape }, [shape.positions, shape.indices, shape.edge].map((a) => a.buffer as ArrayBuffer));
    },

    /**
     * The skin that comes off along a closed line through dots, some of whose legs go behind something that is grown together with the part:
     * all of that stays whole. `front`: what stands in the way, where it was found, to take it off first.
     */
    async areaBehind(key: string, dots: Vec3[], legs: number[]): Promise<AreaBehind> {
      const mesh = part(key), { line, by, tops, covered, beside } = behindLine(key, dots, legs), near = neighboursOf(mesh.indices, mesh.positions.length / 3), tree = new TriTree(mesh.positions, mesh.indices), at = (q: Vec3): number => tree.nearestTriangle(...q);
      if (!tops.length) return { ok: false, why: 'nothing', front: null, line };
      const add = tops.map(at), sides = beside.map(at), out = sides.map((triangle) => ({ triangle, out: true }));
      let front: Uint8Array | null = null, shown: PickShown | null = null;
      // What a click there takes, and once more where the line is covered by something else as well: a hand on an arm.
      for (let i = 0; i < 6; i++) {
        const r = await asked(key, (a) => a.pick({ points: [...add.map((triangle) => ({ triangle, out: false })), ...out], strokes: [] }) as Promise<PickShown>);
        if (!r.text) break;
        const on = unpackChoice(mesh, r.text);
        if (sides.some((t) => on[t])) break;
        [front, shown] = [on, r];
        const more = covered.map(at).find((t) => !on[t]);
        if (more === undefined || add.includes(more)) break;
        add.push(more);
      }
      if (!front || !shown?.shape) return { ok: false, why: 'front', front: null };
      const own = { text: shown.text!, shape: shown.shape }, buffers = (s: PickShape): ArrayBuffer[] => [s.positions, s.indices, s.edge].map((a) => a.buffer as ArrayBuffer);
      const side = sideBehind(mesh, near, line, by, front, splitterDefaults.goesBehind, splitterDefaults.cutTools.besideLineMm.map((bandMm) => ({ ...splitterDefaults.planFix.line, bandMm })));
      if (!side) return Comlink.transfer({ ok: false, why: 'pieces', front: own }, buffers(own.shape));
      const shape = choiceShape(mesh, near, side.on);
      return Comlink.transfer({ ok: true, text: packChoice(mesh, side.on), shape, front: own, given: givenOf(line, by.map((b) => b !== null)) }, [...buffers(shape), ...buffers(own.shape)]);
    },

    /** The line of a straight cut, for `cutLine`. */
    planeLine: (key: string, plane: Plane): Vec3[] | null => around(key, plane) ?? null,
    /** The face of a line that is being pulled. */
    lineFace: (line: Float32Array): { positions: Float32Array; indices: Uint32Array } => { const f = lineFace(Array.from({ length: line.length / 3 }, (_, i) => [line[3 * i]!, line[3 * i + 1]!, line[3 * i + 2]!] as Vec3)); return Comlink.transfer(f, [f.positions.buffer, f.indices.buffer]); },
    /** A cut along a closed line, before anything is cut: its face, and how the part prints on it. `way`: the way the part comes off, about; null: the smaller of the two does. */
    cutLine(key: string, line: Vec3[], way: Vec3 | null): CutLine | CutLineFailed {
      const plan = planOf(key, line, way, outlineSizes());
      if (!plan.ok) return { ok: false, why: plan.why };
      const plain = plugPreview(plan, null, undefined, splitterDefaults.layWay.overhangDeg), { normal } = plan.plane, { ring, point } = plan.flat ? { ring: plan.seam, point: plan.plane.point } : floorOf(line, normal);
      const face = (n: Vec3): FaceShown => { const f = withMiddle(taperFace(ring, point, n)); return { face: f, ...acrossOf(f.way), reach: reachOf(f) }; };
      return { ok: true, ...(plan.tidied && !plan.flat && { line: plan.seam.map((q) => q.map((v) => Math.round(1000 * v) / 1000) as Vec3) }), flat: plan.flat, ...(plan.flat && { level: plan.seam.map((q) => q.map((v) => Math.round(1000 * v) / 1000) as Vec3) }), unevenMm: plan.unevenMm, areaMm2: plan.areaMm2, partMm3: plan.partMm3, way: plan.way, plane: plan.plane, standsMm3: plain.ok ? needs(plain.sides.part) : null, on: { body: face(normal), part: face(normal.map((v) => -v) as Vec3) } };
    },
    /**
     * Makes the cut without keeping it, to learn what is in its way before Cut is pressed: the same call with the same numbers as `outlineCut`,
     * or as `loopCut` of the worker for a new cut. The two parts wait for that cut (see `tried`). Of a cut with a flat floor behind a line
     * that is not flat, also that floor as it was cut, for the peg or the pin on it.
     */
    async cutTry(key: string, ask: CutAsked): Promise<CutTried> {
      const e = await engine(), mesh = part(key);
      tried = null;
      if ('outline' in ask) {
        const { line, way, sizes, shape, on } = ask.outline, plan = planOf(key, line, way ?? null, sizes);
        if (!plan.ok) return { ok: false, message: plan.why.message, stretch: plan.why.stretch ?? null };
        const cut = cutLoopPlug(e, plan, shape, on ?? undefined);
        if (!cut.ok) return { ok: false, message: cut.why.message, stretch: cut.why.stretch ?? null };
        const thin = tooThin(cut.parts.find((q) => q.side === 1)!.mesh, cut.parts.find((q) => q.side === -1)!.mesh, cut.way);
        if (thin) return { ok: false, message: thin, stretch: null, thin: true };
        tried = { mesh, about: JSON.stringify(['outline', line, way ?? null, sizes, shape, on ?? null]), outline: cut };
        return { ok: true };
      }
      if ('taper' in ask) {
        let first: MeshError | null = null;
        for (const on of ask.either ? [ask.taper.on, ask.taper.on === 'part' ? 'body' : 'part'] as const : [ask.taper.on]) {
          const asked = { ...ask.taper, on };
          try {
            const cut = cutTaper(e, mesh, asked.line, asked.way, on, asked.shape, asked.sizes);
            if (cut.lidMm2 > LID_SHARE * cut.floorMm2) throw new MeshError('cut-failed', NOT_ROUND);
            const thin = tooThin(cut.parts[0].mesh, cut.parts[1].mesh, asked.way);
            if (thin) return { ok: false, message: thin, stretch: null, thin: true };
            tried = { mesh, about: aboutTaper(asked), taper: cut };
            const face = cutFaces(cut.parts[on === 'part' ? 0 : 1]);
            return Comlink.transfer({ ok: true, taper: { on, deepMm: cut.deepMm, face, flatMm2: cut.floorMm2 } }, buffersOf(face));
          } catch (error) {
            if (!(error instanceof MeshError) || isFatal(error)) throw error;
            first ??= error;
          }
        }
        return { ok: false, message: first!.message, stretch: null, ...(!ask.either && first!.code === 'too-deep' && { thin: true as const }) };
      }
      let cut: CurveCut;
      try {
        cut = cutAlongLoop(e, mesh, ask.loop, loopSizes(CLEANUP), ask.way, true);
      } catch (error) {
        if (!(error instanceof MeshError) || isFatal(error)) throw error;
        return { ok: false, message: error.message, stretch: null };
      }
      // Only the layer between the floor and the lid, cut out of something thin whose rest stays where it is: not a piece that came off.
      if (cut.lidMm2 > LID_SHARE * cut.floorMm2) return { ok: false, message: NOT_ROUND, stretch: null };
      const thin = tooThin(cut.parts[0].mesh, cut.parts[1].mesh, cut.plane.normal);
      if (thin) return { ok: false, message: thin, stretch: null, thin: true };
      tried = { mesh, about: aboutLoop(ask.loop, ask.way), loop: cut };
      // The piece stands on its floor; the rest has the floor of its recess, which lies the end gap under that and is smaller.
      const { normal, point } = cut.plane, face = (ring: Vec3[], at: Vec3, n: Vec3): FaceShown => { const f = withMiddle(taperFace(ring, at, n)); return { face: f, ...acrossOf(f.way), reach: reachOf(f) }; };
      const under = point.map((v, k) => v - cut.floorGapMm * normal[k]!) as Vec3, recess = cut.floorGapMm > 0 ? recessFloor(cut.parts[1].mesh, under, normal) : null;
      return { ok: true, on: { body: recess ? face(recess, under, normal) : face(cut.floor, point, normal), part: face(cut.floor, point, normal.map((v) => -v) as Vec3) } };
    },
    /** The plug that has the outline of the cut, for the line `cutLine` was asked last; `shape` null: only the cut face. `on` null: where the part prints best. */
    cutPlug(key: string, line: Vec3[], way: Vec3 | null, shape: PlugShape | null, on: 'part' | 'body' | null): PlugShown | CutLineFailed {
      const plan = planOf(key, line, way, outlineSizes());
      if (!plan.ok) return { ok: false, why: plan.why };
      const r = plugPreview(plan, shape, on ?? undefined, splitterDefaults.layWay.overhangDeg);
      if (!r.ok) return { ok: false, why: r.why };
      return { ok: true, face: r.face, plug: r.plug, hole: r.hole, on: r.on, best: r.sides.best, plugMm: r.plugMm, widthMm: r.widthMm, coverShare: r.coverShare, needsMm3: { part: needs(r.sides.part), body: needs(r.sides.body) } };
    },
    /** The taper from the line inward and its flat face, about as they will be cut, as `cutPlug` shows a plug. */
    cutTaperShown(key: string, line: Vec3[], way: Vec3 | null, shape: TaperStep['taper']['shape'], on: 'part' | 'body'): PlugShown | CutLineFailed {
      const plan = planOf(key, line, way, outlineSizes());
      if (!plan.ok) return { ok: false, why: plan.why };
      const s = taperShown(line, way ?? plan.way, on, shape, taperSizes()), r = plugPreview(plan, null, undefined, splitterDefaults.layWay.overhangDeg);
      if (!r.ok) return { ok: false, why: r.why };
      // The raised side goes down to one flat face, at a slope that prints. The hollow one stands on its edge, and what is over the hollow is held up.
      const stands = r.sides.part ? needs(r.sides.part) : null;
      return { ok: true, face: r.face, plug: { positions: s.positions, indices: s.indices }, hole: null, on, best: 'part', plugMm: shape.deepMm, widthMm: r.widthMm, coverShare: s.flatMm2 / Math.max(1e-6, plan.areaMm2), needsMm3: { part: 0, body: stands === null ? null : stands + s.mm3 } };
    },
    /** Cuts along the line with a taper and a flat face (`cutTaper`). The new parts are named as after any cut. */
    async taperCut(key: string, taper: TaperStep['taper'], fix = 0): Promise<Pick<SeamCutData, 'parts' | 'seams' | 'seats' | 'cutCheck' | 'piece' | 'plane'> & { floorMm2: number; deepMm: number }> {
      const e = await engine(), had = tried, made = had?.taper && had.mesh === part(key) && had.about === aboutTaper(taper) ? had.taper : null;
      tried = null;
      const cut = made ?? cutTaper(e, part(key), taper.line, taper.way, taper.on, taper.shape, taper.sizes);
      last = null;
      const { parts, seams, seats, cutCheck } = await keep(key, [...cut.parts].sort((a, b) => b.volumeMm3 - a.volumeMm3).map(({ mesh, side }) => ({ mesh, side })), fix, taper.way, taper.line, true);
      return { ...(cutCheck && { cutCheck }), parts, ...(seats && { seats }), ...(seams && { seams }), piece: parts.find((p) => p.side === 1)!.key, plane: cut.plane, floorMm2: cut.floorMm2, deepMm: cut.deepMm };
    },
    /** Cuts along the line, as `cutPlug` showed it. The new parts are named as after any cut. */
    async outlineCut(key: string, { line, way, sizes, shape, on }: OutlineStep['outline'], fix = 0): Promise<Pick<SeamCutData, 'parts' | 'seams' | 'seats' | 'cutCheck' | 'piece' | 'plane'> & { way: Vec3 }> {
      // As it was tried just before, where it was: not worked out twice.
      const e = await engine(), had = tried, made = had?.outline && had.mesh === part(key) && had.about === JSON.stringify(['outline', line, way ?? null, sizes, shape, on ?? null]) ? had.outline : null;
      tried = null;
      const plan = made ? null : planOf(key, line, way ?? null, sizes);
      if (plan && !plan.ok) throw new Error(plan.why.message);
      const cut = made ?? cutLoopPlug(e, plan as LoopPlan, shape, on ?? undefined);
      last = null;
      if (!cut.ok) throw new Error(cut.why.message);
      const { parts, seams, seats, cutCheck } = await keep(key, [...cut.parts].sort((a, b) => b.volumeMm3 - a.volumeMm3).map(({ mesh, side }) => ({ mesh, side })), fix, cut.way, line);
      return { cutCheck, parts, ...(seats && { seats }), ...(seams && { seams }), piece: parts.find((p) => p.side === 1)!.key, plane: cut.plane, way: cut.way };
    },
  };
}
