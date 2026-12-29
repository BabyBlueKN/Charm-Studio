/**
 * The test of supports that are to let go: small samples with a number on top, a flat ceiling, a thin arm, a shell on its edge and a small light part that leans, each held in one of the ways. Here are
 * only the shapes and which faces a support may go to; the support itself is made with the project (packages/bambu3mf/src/fan.ts), or by the slicer.
 */
import type { Manifold } from 'manifold-3d';
import { withSolids, type Engine } from './engine';
import { strokes } from './fitPiece';
import type { TriMesh } from './types';

/** `tree`: the slicer's own. `gap`: thin ribs one empty layer below. `points`: the same with a few points that hold. */
export type LetGoWay = 'tree' | 'gap' | 'points';
export type LetGoShape = 'ceiling' | 'arm' | 'shell' | 'leaning';
/** The samples, number 1 first. */
export const LET_GO: readonly { shape: LetGoShape; way: LetGoWay }[] = [
  { shape: 'ceiling', way: 'tree' }, { shape: 'ceiling', way: 'gap' }, { shape: 'ceiling', way: 'points' }, { shape: 'arm', way: 'tree' }, { shape: 'arm', way: 'points' }, { shape: 'shell', way: 'gap' }, { shape: 'leaning', way: 'points' },
];
export interface LetGoSample extends TriMesh { number: number; shape: LetGoShape; way: LetGoWay; /** 1 for each triangle that looks down. */ hidden: Uint8Array }

const DIGIT = { wideMm: 4, tallMm: 7, lineMm: 1, deepMm: 0.6, apartMm: 1 };
export function letGoPiece(engine: Engine): LetGoSample[] {
  const M = engine.Manifold;
  return withSolids((own) => LET_GO.map(({ shape, way }, i) => {
    const box = (x: number, y: number, z: number, X: number, Y: number, Z: number): Manifold => own(own(M.cube([X - x, Y - y, Z - z])).translate([x, y, z])), ball = (r: number, x: number, z: number): Manifold => own(own(M.sphere(r, 32)).translate([x, 0, z]));
    const number = (x: number, y: number, z: number): Manifold[] => strokes(String(i + 1), DIGIT).map(([a, b, w, t]) => box(x + a, y + b, z - 0.2, x + a + w, y + b + t, z + DIGIT.deepMm));
    const solids = shape === 'ceiling' ? [box(0, -7, 0, 4, 7, 11.4), box(0, -7, 9, 20, 7, 11.4), ...number(12, 0, 11.4)]
      : shape === 'arm' ? [box(-9, -5, 0, 0, 5, 14), own(M.hull([ball(2.5, -1, 11), ball(1.8, 20, 9)])), ...number(-4.5, 0, 14)]
        : shape === 'leaning' ? [own(M.hull([box(0, -4, 0, 6, 4, 0.2), box(13, -4, 21.8, 19, 4, 22)])), ...number(14, 0, 22)]
        : [own(own(own(own(M.sphere(13, 64)).subtract(own(M.sphere(11, 64)))).trimByPlane([0, 1, 0], 0)).translate([0, 0, 7]).trimByPlane([0, 0, 1], 0)), box(-5, 10.5, 0, 5, 20, 1.2), ...number(0, 16, 1.2)];
    const g = own(M.union(solids)).getMesh(), positions = Float32Array.from(g.vertProperties), indices = Uint32Array.from(g.triVerts);
    const hidden = Uint8Array.from({ length: indices.length / 3 }, (_, q) => { const [a, b, c] = [0, 1, 2].map((k) => 3 * indices[3 * q + k]!) as [number, number, number]; return Number((positions[b]! - positions[a]!) * (positions[c + 1]! - positions[a + 1]!) < (positions[b + 1]! - positions[a + 1]!) * (positions[c]! - positions[a]!)); });
    return { number: i + 1, shape, way, positions, indices, hidden };
  }));
}
