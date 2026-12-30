/** Looks a part over and tells what a click on it takes (CX-56), beside the model's own worker, so that nothing else has to wait for it. */
import * as Comlink from 'comlink';
import type { TriMesh, Vec3, Hand, WholeFigure } from '@charm-studio/mesh';
import { TouchFinder, type Touching } from './freeJob';
import { facingOf, PickJob, type PickName, type PickShape, type PickShown, type PickTouch, type PickAsk, type PickStroke } from './pickJob';

let job: PickJob | null = null, finder: TouchFinder | null = null;
const now = (): PickJob => { if (!job) throw new Error('The part was not looked over yet.'); return job; };
const buffers = (s: PickShape | null): Transferable[] => (s ? [s.positions, s.indices, s.edge].map((a) => a.buffer as ArrayBuffer) : []);
const api = {
  /** Some seconds on a large part. */
  prepare(mesh: TriMesh, colours: Uint8Array | null, whole?: WholeFigure): PickName[] { finder = null; return (job = new PickJob(mesh, colours, whole)).names(); },
  /** The names here of what a plan found, null for what is not the same thing here. */
  namesOf: (objects: string[]): (string | null)[] => now().namesOf(objects),
  /** The way a whole figure faces, without the rest. */
  facing: facingOf,
  /** The way the figure faces. */
  front: (): Vec3 => now().front,
  /** Free what touches: all that lies against something else, what a click takes, and where a thing is to stay joined. */
  touching: (): Touching[] => (finder ??= new TouchFinder(now())).all(),
  touchingAt: (from: Vec3, way: Vec3): Touching | null => (finder ??= new TouchFinder(now())).click(from, way),
  joinAt: (object: string, from: Vec3, way: Vec3): { joined: string; at: Vec3 } | null => (finder ??= new TouchFinder(now())).joinAt(object, from, way),
  touch: (from: Vec3, way: Vec3): PickTouch | null => now().touch(from, way),
  under(from: Vec3, way: Vec3, had: number): { thing: number; shape: PickShape | null } { const r = now().under(from, way, had); return Comlink.transfer(r, buffers(r.shape)); },
  inPlan(objects: string[] | null): void { now().inPlan(objects); },
  stroke: (ask: PickAsk, stroke: PickStroke): Hand | null => now().stroke(ask, stroke),
  object: (ask: PickAsk): string => now().object(ask),
  pick(ask: PickAsk): PickShown { const r = now().pick(ask); return Comlink.transfer(r, buffers(r.shape)); },
};
export type PickWorkerApi = typeof api;
Comlink.expose(api);
