/** Looks a part over and tells what a click on it takes (CX-56), beside the model's own worker, so that nothing else has to wait for it. */
import * as Comlink from 'comlink';
import type { Hand, TriMesh, Vec3 } from '@charm-studio/mesh';
import { PickJob, type PickAsk, type PickName, type PickShape, type PickShown, type PickStroke, type PickTouch } from './pickJob';

let job: PickJob | null = null;
const now = (): PickJob => { if (!job) throw new Error('The part was not looked over yet.'); return job; };
const buffers = (s: PickShape | null): Transferable[] => (s ? [s.positions, s.indices, s.edge].map((a) => a.buffer as ArrayBuffer) : []);
const api = {
  /** Some seconds on a large part. */
  prepare(mesh: TriMesh, colours: Uint8Array | null): PickName[] { return (job = new PickJob(mesh, colours)).names(); },
  touch: (from: Vec3, way: Vec3): PickTouch | null => now().touch(from, way),
  under(from: Vec3, way: Vec3, had: number): { thing: number; shape: PickShape | null } { const r = now().under(from, way, had); return Comlink.transfer(r, buffers(r.shape)); },
  inPlan(objects: string[] | null): void { now().inPlan(objects); },
  stroke: (ask: PickAsk, stroke: PickStroke): Hand | null => now().stroke(ask, stroke),
  object: (ask: PickAsk): string => now().object(ask),
  pick(ask: PickAsk): PickShown { const r = now().pick(ask); return Comlink.transfer(r, buffers(r.shape)); },
};
export type PickWorkerApi = typeof api;
Comlink.expose(api);
