/**
 * What the splitting tools ask of the model's worker (CX-56): the part under a click, worked out in a worker of its own (`pick.worker.ts`), and a cut
 * along any closed line: planned, shown and made with the engine of `loopPlug` in packages/mesh. Part of the worker's own API (`worker.ts`).
 */
import * as Comlink from 'comlink';
import { splitterDefaults } from '@charm-studio/defaults';
import { acrossOf, CURVE_CUT_SIZES, cutLoopPlug, loopPlan, plugPreview, reachOf, readyForLoops, taperFace, withMiddle, type Engine, type LoopPlan, type LoopPlugSizes, type LoopPlugWhy, type PlugShape, type PlugSide, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import type { PickName, PickShape, PickShown, PickTouch } from './pickJob';
import type { PickWorkerApi } from './pick.worker';
import { outlineSizes, type OutlineStep, type Plane } from './recipe';
import type { FaceShown, SeamCutData } from './worker';

type Mesh = TriMesh & { source: Int32Array };
/** `standsMm3`: the support the part needs standing on that face, an estimate; null when it is not known. `on`: the face as each of the two has it, for a connector on it. */
export interface CutLine { ok: true; flat: boolean; unevenMm: number; areaMm2: number; partMm3: number; way: Vec3; plane: Plane; standsMm3: number | null; on: { part: FaceShown; body: FaceShown } }
export interface CutLineFailed { ok: false; why: LoopPlugWhy }
/** The plug as it will be. `needsMm3`: the support the part needs with the plug on it or on the body, an estimate; null where none fits. */
export interface PlugShown { ok: true; face: TriMesh; plug: TriMesh | null; hole: TriMesh | null; on: 'part' | 'body' | null; best: 'part' | 'body'; plugMm: number; widthMm: number; coverShare: number; needsMm3: { part: number | null; body: number | null } }

/**
 * The flat face behind a line that is not flat, as `cutAlongLoop` makes it: a little below the lowest point of the line, and smaller than what the
 * line goes round, as its wall leans inward. Close enough to choose a connector on; the cut itself makes the exact one.
 */
function floorOf(line: readonly Vec3[], way: Vec3): { ring: Vec3[]; point: Vec3 } {
  const { marginMm, wallDeg, mostIn } = { ...CURVE_CUT_SIZES, ...splitterDefaults.curveCut }, up = (q: Vec3): number => q[0] * way[0] + q[1] * way[1] + q[2] * way[2], floor = Math.min(...line.map(up)) - marginMm, flat = line.map((q) => { const h = up(q) - floor; return { q: q.map((v, k) => v - h * way[k]!) as Vec3, h }; });
  const point = [0, 1, 2].map((k) => flat.reduce((s, { q }) => s + q[k]!, 0) / flat.length) as Vec3, lean = Math.tan((wallDeg * Math.PI) / 180);
  return { point, ring: flat.map(({ q, h }) => { const d = Math.hypot(...q.map((v, k) => v - point[k]!)), keep = Math.max(1 - mostIn, 1 - (h * lean) / Math.max(d, 1e-6)); return q.map((v, k) => point[k]! + keep * (v - point[k]!)) as Vec3; }) };
}
const STOPPED = 'The part could not be looked over, perhaps because that needs more memory than this browser gives. Draw around it instead.';

interface Given {
  part(key: string): Mesh;
  /** The colour of each triangle of a part, or null. */
  colours(mesh: Mesh): Promise<Uint8Array | null>;
  engine(): Promise<Engine>;
  /** Keeps the two parts of a cut, largest first, and hands them on. */
  keep(key: string, list: { mesh: Mesh; side: 1 | -1 }[], fix: boolean): Promise<{ parts: NonNullable<SeamCutData['parts']>; seams?: SeamCutData['seams'] }>;
  /** Builds what dots on a part need; it is kept with the part. */
  skin(key: string): void;
  /** The line round the place a plane goes through a part. */
  around(key: string, plane: Plane): Vec3[] | undefined;
}

export function toolDesk({ part, colours, engine, keep, around, skin }: Given) {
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
    const mine = { mesh, api, lost, ready: Promise.race([colours(mesh).then((c) => api.prepare({ positions: mesh.positions, indices: mesh.indices, source: mesh.source }, c)), lost]), end: () => { worker.terminate(); fails(new Error('This part is no longer looked over.')); } };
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
    pickTouch: (key: string, from: Vec3, way: Vec3): Promise<PickTouch | null> => asked(key, (a) => a.touch(from, way)),
    /** The middle of a triangle: where a thing chosen by its name is marked. */
    pickMiddle(key: string, triangle: number): Vec3 { const { positions: p, indices: x } = part(key); return [0, 1, 2].map((i) => (p[3 * x[3 * triangle]! + i]! + p[3 * x[3 * triangle + 1]! + i]! + p[3 * x[3 * triangle + 2]! + i]!) / 3) as Vec3; },
    async pickParts(key: string, points: { triangle: number; out: boolean }[]): Promise<PickShown> {
      const r = await asked(key, (a) => a.pick(points) as Promise<PickShown>);
      return Comlink.transfer(r, r.shape ? [r.shape.positions, r.shape.indices, r.shape.edge].map((a) => a.buffer as ArrayBuffer) : []);
    },
    /** The tools are closed: what was worked out for them goes. */
    noPick(): void { noPick(); last = null; },

    /** The line of a straight cut, for `cutLine`. */
    planeLine: (key: string, plane: Plane): Vec3[] | null => around(key, plane) ?? null,
    /** A cut along a closed line, before anything is cut: its face, and how the part prints on it. `way`: the way the part comes off, about; null: the smaller of the two does. */
    cutLine(key: string, line: Vec3[], way: Vec3 | null): CutLine | CutLineFailed {
      const plan = planOf(key, line, way, outlineSizes());
      if (!plan.ok) return { ok: false, why: plan.why };
      const plain = plugPreview(plan, null), { normal } = plan.plane, { ring, point } = plan.flat ? { ring: plan.seam, point: plan.plane.point } : floorOf(line, normal);
      const face = (n: Vec3): FaceShown => { const f = withMiddle(taperFace(ring, point, n)); return { face: f, ...acrossOf(f.way), reach: reachOf(f) }; };
      return { ok: true, flat: plan.flat, unevenMm: plan.unevenMm, areaMm2: plan.areaMm2, partMm3: plan.partMm3, way: plan.way, plane: plan.plane, standsMm3: plain.ok ? needs(plain.sides.part) : null, on: { body: face(normal), part: face(normal.map((v) => -v) as Vec3) } };
    },
    /** The plug that has the outline of the cut, for the line `cutLine` was asked last; `shape` null: only the cut face. `on` null: where the part prints best. */
    cutPlug(key: string, line: Vec3[], way: Vec3 | null, shape: PlugShape | null, on: 'part' | 'body' | null): PlugShown | CutLineFailed {
      const plan = planOf(key, line, way, outlineSizes());
      if (!plan.ok) return { ok: false, why: plan.why };
      const r = plugPreview(plan, shape, on ?? undefined);
      if (!r.ok) return { ok: false, why: r.why };
      return { ok: true, face: r.face, plug: r.plug, hole: r.hole, on: r.on, best: r.sides.best, plugMm: r.plugMm, widthMm: r.widthMm, coverShare: r.coverShare, needsMm3: { part: needs(r.sides.part), body: needs(r.sides.body) } };
    },
    /** Cuts along the line, as `cutPlug` showed it. The new parts are named as after any cut. */
    async outlineCut(key: string, { line, way, sizes, shape, on }: OutlineStep['outline'], fix = false): Promise<Pick<SeamCutData, 'parts' | 'seams' | 'piece' | 'plane'> & { way: Vec3 }> {
      const e = await engine(), plan = planOf(key, line, way ?? null, sizes);
      if (!plan.ok) throw new Error(plan.why.message);
      const cut = cutLoopPlug(e, plan, shape, on ?? undefined);
      last = null;
      if (!cut.ok) throw new Error(cut.why.message);
      const { parts, seams } = await keep(key, [...cut.parts].sort((a, b) => b.volumeMm3 - a.volumeMm3).map(({ mesh, side }) => ({ mesh, side })), fix);
      return { parts, ...(seams && { seams }), piece: parts.find((p) => p.side === 1)!.key, plane: cut.plane, way: cut.way };
    },
  };
}
