/**
 * Brushes on the shape, in the worker: the model that is brushed is kept here while the tool is open, so that each move of the pointer only sends
 * back the points that moved. Done makes one step of it (`SculptStep` in recipe.ts), which is made again from its strokes. Part of the worker's own
 * API (`worker.ts`); the brushes are in packages/mesh/src/brush.ts and brushSession.ts.
 */
import * as Comlink from 'comlink';
import { splitterDefaults } from '@charm-studio/defaults';
import { brushedThrough, BrushSession, fineWithin, fittedTo, furthestMoved, madeFine, pointsOf, Sculptor, type BrushHow, type BrushStroke, type CutAway, type BrushWhy, type HealPaint, type PartPicture, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import type { SkinMoved } from '@charm-studio/render';
import { cornersOf, type KeptDesk, type Spared } from './keptDesk';
import type { SculptStep } from './recipe';
import { LivePicture, withRoom } from './livePicture';
import { linesOf } from './shapeWork';
import type { PartData } from './worker';

type Mesh = TriMesh & { source: Int32Array };
/** Points of the picture of the model, where they are now and the way the surface faces there. */
export interface MovedPoints extends SkinMoved { kept: Uint8Array; /** Whether any point of the model is protected. */ some: boolean; back: number; forth: number; /** Why the stroke was taken back or cut short. */ why?: BrushWhy | 'failed' }
export interface SculptMade { part: PartData; movedMm: number }
interface Tools {
  part: (key: string) => Mesh;
  paint: () => Promise<HealPaint | null>;
  /** Of a part, or of the same surface in other triangles. */
  picture: (mesh: Mesh, key: string) => PartPicture;
  /** Keeps what was made of a part and gives it as it is shown. `was`: where its points were before. */
  keep: (key: string, mesh: Mesh, was: Float32Array) => PartData;
  /** Whether all of what was made is as sound as it was before. */
  sound: (made: Mesh, before: Mesh) => Promise<boolean>;
  buffers: (d: PartData) => Transferable[];
  kept: KeptDesk;
}

/** The model as it is under the brush now. */
const liveOf = ({ skin, positions, indices }: Sculptor): Mesh => ({ positions: positions.slice(), indices: indices.slice(), source: skin.of.slice(0, skin.triangles) });

export function sculptDesk({ part, paint, picture, keep, sound, buffers, kept: guards }: Tools) {
  let open: { key: string; of: Mesh; mesh: Mesh; fineMm: number | null; session: BrushSession; /** What was protected when it was opened, for the step. */ protect: Spared | undefined; live: LivePicture } | null = null;
  const fineOf = (mesh: Mesh, mm: number | null | undefined): Mesh => (mm ? madeFine(mesh, mm) as Mesh : mesh);
  /** What is on the screen of these points and those beside them, whose light changes too. */
  function shown(moved: readonly number[], why?: MovedPoints['why']): MovedPoints {
    const { session, live } = open!, { sculptor, steps } = session, { skin } = sculptor, points = new Set(moved.filter((v) => v < skin.points)), faces = live.changed();
    for (const v of live.pointsAt(faces.tris)) points.add(v);
    for (const v of [...points]) for (let j = skin.first[v]!; j < skin.last[v]!; j++) points.add(skin.to[j]!);
    const list: [number, number][] = [];
    for (const v of points) for (const q of live.of(v)) list.push([q, v]);
    // In order, so that they are sent on in as few pieces as can be.
    list.sort((a, b) => a[0] - b[0]);
    const at = new Uint32Array(list.length), positions = new Float32Array(3 * list.length), normals = new Float32Array(3 * list.length), kept = new Uint8Array(list.length);
    list.forEach(([i, v], n) => {
      const w = sculptor.pointWay(v), l = Math.sqrt(w[0] * w[0] + w[1] * w[1] + w[2] * w[2]) || 1;
      at[n] = i;
      kept[n] = sculptor.kept[v]!;
      for (let k = 0; k < 3; k++) { positions[3 * n + k] = sculptor.positions[3 * v + k]!; normals[3 * n + k] = w[k]! / l; }
    });
    const look = live.look(at), { drawn, corners } = faces;
    return Comlink.transfer({ at, positions, normals, kept, ...look, used: live.used, faces: { at: drawn, corners }, some: sculptor.kept.includes(1), ...steps, ...(why && { why }) }, [at, positions, normals, kept, drawn, corners, ...Object.values(look)].map((a) => a.buffer as ArrayBuffer));
  }
  function stepsNow(): SculptStep['sculpt'] | null {
    // A stroke that was not ended is none: it would be in the shape and not in the step.
    open?.session.drop();
    if (!open?.session.strokes.some(({ kind }) => kind !== 'protect' && kind !== 'clear')) return null;
    return { strokes: open.session.strokes as BrushStroke[], folds: { ...splitterDefaults.folds }, sizes: { ...splitterDefaults.brush.sizes }, ...(open.fineMm !== null && { fineMm: open.fineMm }), ...(open.protect && { protect: open.protect }) };
  }
  return {
    /** Gets a part ready to be brushed. The picture is one of its own, that may be changed. */
    async sculptOpen(key: string): Promise<{ picture: PartPicture; some: boolean }> {
      const of = part(key), { folds: foldSizes, brush } = splitterDefaults, { mesh: fine, mm: fineMm } = fineWithin(of, brush) ?? { mesh: of, mm: null }, colours = await paint();
      const now = guards.on(of), { id: _, ...protect } = now ?? { id: 0, faces: [] }, guard = now && guards.of(of, protect), mesh = fittedTo(fine, guard, brush.sizes.sideMm) as Mesh, { net, folds } = linesOf(mesh, colours, foldSizes), plain = picture(mesh, key);
      const session = new BrushSession(mesh, net, folds, brush.sizes, brush, guard?.points(mesh)), live = new LivePicture(session.sculptor.skin, plain), shape = withRoom(plain, brush.sizes.mostHalved);
      session.halved = (h, back) => live.halved(h, back);
      open = { key, of, mesh, fineMm, session, protect: now ? protect : undefined, live };
      return Comlink.transfer({ picture: shape, some: open.session.sculptor.kept.includes(1) }, [shape.positions, shape.normals, shape.indices, shape.cut.positions, shape.cut.indices, ...(shape.colours ? [shape.colours] : []), ...(shape.uv ? [shape.uv] : [])].map((a) => a.buffer as ArrayBuffer));
    },
    /** The brush goes on: `how` begins a stroke, `end` ends it, `drop` gives it up. */
    sculptGo(how: BrushHow | null, eye: Vec3, ways: Vec3[], after: 'end' | 'drop' | null, cut?: CutAway): MovedPoints | null {
      if (!open) return null;
      const { session } = open;
      try {
        if (how?.kind === 'clear') return shown(session.clear(how));
        if (how) session.begin(how);
        const moved = session.to(eye, ways, cut);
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
        open.session.drop();
        const { fineMm, session: { sculptor } } = open, { kept } = sculptor, mesh = liveOf(sculptor), { indices: x, source } = mesh;
        guards.set(mesh, source.map((_, t) => (kept[x[3 * t]!] && kept[x[3 * t + 1]!] && kept[x[3 * t + 2]!] ? 1 : 0)), fineMm ?? undefined);
      }
      open = null;
    },
    keptOn: (key: string): (Spared & { id: number }) | null => guards.on(part(key)),
    /** What was saved with the design. False when it does not fit the part. */
    keptPut: (key: string, spared: Spared): boolean => guards.put(part(key), spared),
    keptClear: (): void => guards.clear(),
    /**
     * For the picture of a part on the screen: a 1 for each corner that is protected, null when none is, and what is protected of larger triangles,
     * three points for each piece. While it is brushed: as it is there now.
     */
    keptShown(key: string): { corners: Uint8Array | null; pieces: Float32Array | null } {
      if (open?.key === key) return { corners: open.live.kept(open.session.sculptor.kept), pieces: null };
      const mesh = part(key), { guard } = guards;
      if (!guard) return { corners: null, pieces: null };
      const { indices, positions } = picture(mesh, key), own = guard.pieces(mesh);
      return { corners: cornersOf(mesh, indices, positions.length / 3, pointsOf(mesh, guard.within(mesh).map((t) => (t >= 0 ? 1 : 0)))), pieces: own && Float32Array.from(own.corners.flatMap((i) => own.points.slice(3 * i, 3 * i + 3))) };
    },
    /** The step. It is called like the first part of a cut. */
    async sculpt(key: string, step: SculptStep['sculpt']): Promise<SculptMade> {
      const from = part(key);
      let hand: Sculptor;
      const live = !!open;
      if (open && open.key === key && open.of === from && JSON.stringify(step) === JSON.stringify(stepsNow())) hand = open.session.sculptor;
      else {
        const guard = guards.of(from, step.protect), mesh = fittedTo(fineOf(from, step.fineMm), guard, step.sizes.sideMm) as Mesh, { net, folds } = linesOf(mesh, await paint(), step.folds);
        hand = new Sculptor(mesh, net, folds, step.sizes, guard?.points(mesh));
        try { for (const s of step.strokes) hand.stroke(s); } catch (e) { if (e instanceof RangeError) throw new Error('These brush strokes were made on another model, so nothing was changed.', { cause: e }); throw e; }
      }
      // Each stroke was looked at as it was made, so this is for a step that was saved, and for what adds up.
      const through = 'The surface would go through itself, so nothing was changed. Undo the last stroke, then press Done again.';
      if (brushedThrough(hand)) throw new Error(through);
      const made = liveOf(hand), before = { ...made, positions: hand.skin.rest.slice(0, 3 * hand.skin.points) };
      // Once more in another way, all of the model and not only where it was brushed: made for the first time nobody has looked at it yet.
      if (live && !(await sound(made, before))) throw new Error(through);
      const d = keep(key, made, before.positions);
      return Comlink.transfer({ part: d, movedMm: furthestMoved(before, made) }, buffers(d));
    },
  };
}
