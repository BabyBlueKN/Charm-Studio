/**
 * Brushes on the shape, in the worker: the model that is brushed is kept here while the tool is open, so that each move of the pointer only sends
 * back the points that moved. Done makes one step of it (`SculptStep` in recipe.ts), which is made again from its strokes. Part of the worker's own
 * API (`worker.ts`); the brushes are in packages/mesh/src/brush.ts and brushSession.ts.
 */
import * as Comlink from 'comlink';
import { splitterDefaults } from '@charm-studio/defaults';
import { BrushSession, checkMesh, fineWithin, furthestMoved, madeFine, Sculptor, type BrushHow, type BrushStroke, type BrushWhy, type Engine, type HealPaint, type PartPicture, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import { cornersOf, type KeptDesk, type Spared } from './keptDesk';
import type { SculptStep } from './recipe';
import { linesOf } from './shapeWork';
import type { PartData } from './worker';

type Mesh = TriMesh & { source: Int32Array };
/** Points of the picture of the model, where they are now and the way the surface faces there. */
export interface MovedPoints { at: Uint32Array; positions: Float32Array; normals: Float32Array; /** A 1 for each that is protected, and whether any point of the model is. */ kept: Uint8Array; some: boolean; back: number; forth: number; /** Why the stroke was taken back or cut short. */ why?: BrushWhy | 'failed' }
export interface SculptMade { part: PartData; movedMm: number }
interface Tools {
  part: (key: string) => Mesh;
  engine: () => Promise<Engine>;
  paint: () => Promise<HealPaint | null>;
  picture: (mesh: Mesh) => PartPicture;
  /** Keeps the part and gives it as it is shown. */
  keep: (name: string, mesh: Mesh, from: Mesh) => PartData;
  buffers: (d: PartData) => Transferable[];
  kept: KeptDesk;
}

export function sculptDesk({ part, engine, paint, picture, keep, buffers, kept: guards }: Tools) {
  let open: { key: string; of: Mesh; mesh: Mesh; fineMm: number | null; session: BrushSession; /** What was protected when it was opened, for the step. */ protect: Spared | undefined; /** The points of the picture for each point of the model, one after the other. */ first: Uint32Array; to: Uint32Array } | null = null;
  const fineOf = (mesh: Mesh, mm: number | null | undefined): Mesh => (mm ? madeFine(mesh, mm) as Mesh : mesh);
  /** What is on the screen of these points and those beside them, whose light changes too. */
  function shown(moved: readonly number[], why?: MovedPoints['why']): MovedPoints {
    const { session, first, to, mesh } = open!, { sculptor, steps } = session, { net } = linesOf(mesh, null, splitterDefaults.folds, true), points = new Set(moved);
    for (const v of moved) for (let j = net.first[v]!; j < net.first[v + 1]!; j++) points.add(net.to[j]!);
    const list: [number, number][] = [];
    for (const v of points) for (let j = first[v]!; j < first[v + 1]!; j++) list.push([to[j]!, v]);
    // In order, so that they are sent on in as few pieces as can be.
    list.sort((a, b) => a[0] - b[0]);
    const at = new Uint32Array(list.length), positions = new Float32Array(3 * list.length), normals = new Float32Array(3 * list.length), kept = new Uint8Array(list.length);
    list.forEach(([i, v], n) => {
      const w = sculptor.pointWay(v), l = Math.sqrt(w[0] * w[0] + w[1] * w[1] + w[2] * w[2]) || 1;
      at[n] = i;
      kept[n] = sculptor.kept[v]!;
      for (let k = 0; k < 3; k++) { positions[3 * n + k] = sculptor.positions[3 * v + k]!; normals[3 * n + k] = w[k]! / l; }
    });
    return Comlink.transfer({ at, positions, normals, kept, some: sculptor.kept.includes(1), ...steps, ...(why && { why }) }, [at.buffer, positions.buffer, normals.buffer, kept.buffer]);
  }
  function stepsNow(): SculptStep['sculpt'] | null {
    if (!open?.session.strokes.some(({ kind }) => kind !== 'protect' && kind !== 'clear')) return null;
    return { strokes: open.session.strokes as BrushStroke[], folds: { ...splitterDefaults.folds }, sizes: { ...splitterDefaults.brush.sizes }, ...(open.fineMm !== null && { fineMm: open.fineMm }), ...(open.protect && { protect: open.protect }) };
  }
  return {
    /** Gets a part ready to be brushed. The picture is one of its own, that may be changed. */
    async sculptOpen(key: string): Promise<{ picture: PartPicture; some: boolean }> {
      const of = part(key), { folds: foldSizes, brush } = splitterDefaults, { mesh, mm: fineMm } = fineWithin(of, brush) ?? { mesh: of, mm: null }, colours = await paint(), { net, folds } = linesOf(mesh, colours, foldSizes), shape = picture(mesh);
      // Corner after corner the picture has the triangles of the model, but without faces of a cut.
      const n = mesh.positions.length / 3, of1 = new Int32Array(shape.positions.length / 3).fill(-1), first = new Uint32Array(n + 1);
      let i = 0;
      for (let t = 0; t < mesh.source.length; t++) if (mesh.source[t] !== -1) for (let k = 0; k < 3; k++) of1[shape.indices[i++]!] = mesh.indices[3 * t + k]!;
      for (const v of of1) if (v >= 0) first[v + 1]!++;
      for (let v = 0; v < n; v++) first[v + 1]! += first[v]!;
      const put = first.slice(0, n), to = new Uint32Array(of1.length);
      of1.forEach((v, q) => { if (v >= 0) to[put[v]!++] = q; });
      const now = guards.on(of), protect = now ? { faces: now.faces, ...(now.fineMm && { fineMm: now.fineMm }) } : undefined;
      open = { key, of, mesh: mesh as Mesh, fineMm, session: new BrushSession(mesh, net, folds, brush.sizes, brush, guards.of(of, protect)?.points(mesh)), protect, first, to };
      return Comlink.transfer({ picture: shape, some: open.session.sculptor.kept.includes(1) }, [shape.positions, shape.normals, shape.indices, shape.cut.positions, shape.cut.indices, ...(shape.colours ? [shape.colours] : []), ...(shape.uv ? [shape.uv] : [])].map((a) => a.buffer as ArrayBuffer));
    },
    /** The brush goes on: `how` begins a stroke, `end` ends it, `drop` gives it up. */
    sculptGo(how: BrushHow | null, eye: Vec3, ways: Vec3[], after: 'end' | 'drop' | null): MovedPoints | null {
      if (!open) return null;
      const { session } = open;
      try {
        if (how?.kind === 'clear') return shown(session.clear(how));
        if (how) session.begin(how);
        const moved = session.to(eye, ways);
        if (after === 'drop') return shown(moved.concat(session.drop()));
        // All of the stroke, not only its last way: it may be taken back.
        const all = after === 'end' ? [...session.sculptor.strokeWas.keys()] : [];
        return shown(after === 'end' && !session.end() ? moved.concat(all) : moved, session.why ?? undefined);
      } catch (e) {
        console.warn('A stroke could not be made:', e);
        const all = [...session.sculptor.strokeWas.keys()];
        session.drop();
        return shown(all, 'failed');
      }
    },
    sculptBack: (way: 'back' | 'forth'): MovedPoints | null => open && shown(open.session.step(way)),
    /** All that was done since it was opened, as a step; null when that is nothing. */
    sculptSteps: stepsNow,
    /** What is protected stays so for the other tools. */
    sculptClose(): void {
      if (open) {
        const { fineMm, mesh: { indices: x, source }, session: { sculptor: { kept, positions } } } = open;
        guards.set({ positions: positions.slice(), indices: x, source }, source.map((_, t) => (kept[x[3 * t]!] && kept[x[3 * t + 1]!] && kept[x[3 * t + 2]!] ? 1 : 0)), fineMm ?? undefined);
      }
      open = null;
    },
    keptOn: (key: string): (Spared & { id: number }) | null => guards.on(part(key)),
    /** What was saved with the design. False when it does not fit the part. */
    keptPut: (key: string, spared: Spared): boolean => guards.put(part(key), spared),
    keptClear: (): void => guards.clear(),
    /** For the picture of a part on the screen: a 1 for each corner that is protected, null when none is. While it is brushed: as it is there now. */
    keptShown(key: string): Uint8Array | null {
      const mesh = open?.key === key ? open.mesh : part(key), points = open?.key === key ? open.session.sculptor.kept : guards.guard?.points(mesh);
      if (!points?.includes(1)) return null;
      const { indices, positions } = picture(mesh);
      return cornersOf(mesh, indices, positions.length / 3, points);
    },
    /** The step. It is called like the first part of a cut. */
    async sculpt(key: string, step: SculptStep['sculpt']): Promise<SculptMade> {
      const from = part(key);
      let mesh: Mesh, positions: Float32Array;
      if (open && open.key === key && open.of === from && JSON.stringify(step) === JSON.stringify(stepsNow())) ({ mesh, session: { sculptor: { positions } } } = open);
      else {
        mesh = fineOf(from, step.fineMm);
        const { net, folds } = linesOf(mesh, await paint(), step.folds), hand = new Sculptor(mesh, net, folds, step.sizes, guards.of(from, step.protect)?.points(mesh));
        for (const s of step.strokes) { if (s.dabs.some(([t]) => t >= mesh.source.length)) throw new Error('These brush strokes were made on another model, so nothing was changed.'); hand.stroke(s); }
        ({ positions } = hand);
      }
      const made: Mesh = { positions: positions.slice(), indices: mesh.indices, source: mesh.source }, x = mesh.indices, was = mesh.positions, point = (v: number): boolean => was[3 * v] !== positions[3 * v] || was[3 * v + 1] !== positions[3 * v + 1] || was[3 * v + 2] !== positions[3 * v + 2];
      // Only what moved can go through itself where it did not before.
      const mark = Int32Array.from(mesh.source, (_, t) => (point(x[3 * t]!) || point(x[3 * t + 1]!) || point(x[3 * t + 2]!) ? -2 : 0)), e = await engine(), crossings = (p: Float32Array): number => checkMesh(e, { positions: p, indices: x, source: mark } as TriMesh, (s) => s === -2).issues.find((i) => i.kind === 'self-intersecting')?.count ?? 0, now = crossings(made.positions);
      // Each stroke was looked at as it was made, so this is for a step that was saved, and for what adds up.
      if (now > crossings(was)) throw new Error('The surface would go through itself, so nothing was changed. Undo the last stroke, then press Done again.');
      const d = keep(`${key}.1`, made, from);
      return Comlink.transfer({ part: d, movedMm: furthestMoved(mesh, made) }, buffers(d));
    },
  };
}
