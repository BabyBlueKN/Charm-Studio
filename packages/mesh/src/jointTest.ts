import { pinSolids, type Pin } from './builtIn';
import { concat } from './cut';
import { withSolids, type Engine } from './engine';
import { keptSolids, pegsToPrint, pegTestPiece as squarePiece, type Peg, type PegShape, type PegSizes } from './pegs';
import type { TriMesh, Vec3 } from './types';

export interface JointTest { kind: 'peg' | 'pin'; widthMm: number; gapMm: number; shape?: PegShape }

/** Keep the original square coupon. For other sections use the solids of the finished joint. */
export function pegTestPiece(engine: Engine, gapsMm: readonly number[], sizes: PegSizes, like?: Omit<JointTest, 'gapMm'>): TriMesh {
  if (!like || (like.kind === 'peg' && (!like.shape || like.shape === 'square'))) return squarePiece(engine, gapsMm, sizes, like);
  const { widthMm, shape = 'square' } = like, pitch = widthMm + 9, depth = widthMm + 13, high = 12, length = 20;
  const peg = (at: Vec3): Peg => ({ at, way: [0, 0, 1], side: [1, 0, 0], widthMm, shape, lengthMm: 2 * high });
  return withSolids((own) => {
    const pin = (at: Vec3, gapMm: number) => {
      if (!sizes.pin) throw new Error('Pin sizes are needed for a pin test piece.');
      const p: Pin = { at, on: 0, into: 1, way: [0, 0, 1], widthMm, lengthMm: length - sizes.pin.rootMm, apartMm: 0 };
      return pinSolids(engine, own, p, sizes.pin, { ...sizes, gapMm });
    };
    const tools = gapsMm.flatMap((gapMm, i) => {
      const x = (i + 0.5) * pitch, centre: Vec3 = [x, pitch / 2, 0];
      const hole = like.kind === 'pin' ? pin(centre, gapMm).hole
        : keptSolids(engine, own, { parts: [0, 1], centre, areaMm2: 0, why: null, pegs: [peg(centre)], gapMm }, sizes, 0)[0]!.holes[0]!.solid;
      const dots = Array.from({ length: i + 1 }, (_, d) => own(own(engine.Manifold.cylinder(2, 0.6, 0.6, 24)).translate([x + (d - i / 2) * 2, depth - 3, high - 0.6])));
      return [hole, ...dots];
    });
    const block = own(own(engine.Manifold.cube([pitch * gapsMm.length, depth, high])).subtract(own(engine.Manifold.union(tools))));
    // Stand the pins on their roots so the full circle prints without a flat.
    if (like.kind === 'pin') {
      const samples = [0, 1].map((i) => pin([(i + 0.5) * pitch, -pitch / 2, sizes.pin!.rootMm], 0).add);
      const m = own(engine.Manifold.union([block, ...samples])).getMesh();
      return { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) };
    }
    const samples = pegsToPrint(engine, [0, 1].map(() => ({ ...peg([0, 0, 0]), lengthMm: length })), sizes);
    let back = 0;
    for (let i = 1; i < samples.positions.length; i += 3) back = Math.max(back, samples.positions[i]!);
    for (let i = 1; i < samples.positions.length; i += 3) samples.positions[i] = samples.positions[i]! - back - 5;
    const m = block.getMesh();
    return concat([{ positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) }, samples].map((part) => ({ ...part, source: new Int32Array(part.indices.length / 3).fill(-1) })));
  });
}
