/**
 * A plain figure in code: trousers, shoes, a shirt, hands, a round head with ears, hair and a small painted mouth; the eyes have no color of their
 * own. One shape, so that the same figure can wear any colors: what a plan makes of it must not hang on which of its things are alike in color.
 */
import { connect, neighboursOf, triangleArea, type Engine, type TriMesh, type Vec3 } from '../src/index';

export const SIMPLE_PARTS = ['trousers', 'shoes', 'shirt', 'hands', 'face', 'hair', 'mouth'] as const;
export type SimplePart = (typeof SIMPLE_PARTS)[number];
export type Colors = Readonly<Record<SimplePart, readonly [number, number, number]>>;
export interface SimpleFigure { mesh: TriMesh & { source: Int32Array }; /** For each triangle, the index in SIMPLE_PARTS. */ truth: Uint8Array; near: Int32Array; area: Float64Array }

type Inside = (p: Vec3) => number;
const ball = (c: Vec3, r: Vec3): Inside => { const least = Math.min(...r); return (p) => least * (1 - Math.hypot((p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2])); };
const any = (...list: Inside[]): Inside => (p) => Math.max(...list.map((f) => f(p)));

/** 80 mm tall, looking to -y. `mouthMm`: half the width of the mouth. `tail`: both shoes in one block, one narrow leg above it and a tail on the trousers that hangs low and does not touch the shoes. */
export function makeSimple(engine: Engine, { edgeMm = 1, mouthMm = 4.5, tail = false } = {}): SimpleFigure {
  const head: Vec3 = [0, -2, 50], R = 19, pair = (f: (s: number) => Inside): Inside => any(f(-1), f(1));
  const shapes: { part: SimplePart; f: Inside }[] = [
    { part: 'trousers', f: tail ? any(ball([0, 0, 18], [16, 12, 8]), ball([0, 0, 10], [9, 8, 8]), ball([0, 15, 17], [9, 7, 5])) : any(ball([0, 0, 15], [16, 12, 9]), pair((s) => ball([s * 8, 0, 9], [7.5, 8, 9]))) },
    { part: 'shoes', f: tail ? (p) => Math.min(ball([0, -2, 2], [17, 13, 6])(p), p[2]) : pair((s) => (p) => Math.min(ball([s * 8, -3, 2], [8.6, 11, 6])(p), p[2])) },
    { part: 'shirt', f: any(ball([0, 0, 25], [16.5, 12.5, 11.5]), pair((s) => ball([s * 13, -5, 26], [6, 8, 6]))) },
    { part: 'hands', f: pair((s) => ball([s * 3.4, -14.5, 25], [4, 4, 4])) },
    { part: 'face', f: any(ball(head, [R, R * 0.9, R * 0.85]), pair((s) => ball([s * R, 0, 47], [3.5, 3, 4.5]))) },
    { part: 'hair', f: (p) => Math.min(ball([0, 1, 54], [R * 1.12, R * 1.08, R * 1.05])(p), -ball([0, -R * 1.02, 46], [R * 0.86, R, R * 0.8])(p), p[2] - 38) },
    { part: 'hair', f: ball([0, 8, 74], [8, 8, 7]) },
  ];
  const deepest = (p: Vec3): { part: SimplePart; f: number } => shapes.reduce((a, q) => { const f = q.f(p); return f > a.f ? { part: q.part, f } : a; }, { part: 'trousers' as SimplePart, f: -Infinity });
  const g = engine.Manifold.levelSet((p) => deepest(p as Vec3).f, { min: [-26, -25, -1.13], max: [26, 25, 83] }, edgeMm, 0).simplify(0.003).getMesh();
  const raw = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }), all = raw.indices.length / 3, side = neighboursOf(raw.indices, raw.positions.length / 3), of = new Int32Array(all).fill(-1), sizes: number[] = [];
  // Only the skin outside, not that of a hollow shut in between two shapes.
  for (let t = 0; t < all; t++) if (of[t]! < 0) { const list = [t]; of[t] = sizes.length; for (let i = 0; i < list.length; i++) for (let k = 0; k < 3; k++) { const o = side[3 * list[i]! + k]!; if (o >= 0 && of[o]! < 0) { of[o] = sizes.length; list.push(o); } } sizes.push(list.length); }
  const skin = sizes.indexOf(Math.max(...sizes)), whole = connect({ positions: raw.positions, indices: raw.indices.filter((_, i) => of[Math.floor(i / 3)] === skin) }), n = whole.indices.length / 3, mesh = { positions: whole.positions, indices: whole.indices, source: Int32Array.from({ length: n }, (_, i) => i) };
  const truth = Uint8Array.from({ length: n }, (_, t) => {
    const c = [0, 1, 2].map((k) => [0, 1, 2].reduce((s, j) => s + mesh.positions[3 * mesh.indices[3 * t + j]! + k]!, 0) / 3) as Vec3, { part } = deepest(c);
    return SIMPLE_PARTS.indexOf(part === 'face' && c[1] < -8 && Math.hypot(c[0] / mouthMm, (c[2] - 42) / (0.45 * mouthMm)) < 1 ? 'mouth' : part);
  });
  return { mesh, truth, near: Int32Array.from(neighboursOf(mesh.indices, mesh.positions.length / 3)), area: Float64Array.from({ length: n }, (_, t) => triangleArea(mesh.positions, mesh.indices, t)) };
}
/** The figure in these colors: red, green and blue of each triangle. */
export const inColors = ({ truth }: SimpleFigure, colors: Colors): Uint8Array => Uint8Array.from([...truth].flatMap((q) => colors[SIMPLE_PARTS[q]!]));

const CREAM = [232, 216, 196], SKIN = [250, 198, 176], RED = [222, 92, 112], MAUVE = [178, 116, 138], PLUM = [118, 94, 108], BLUE = [50, 90, 190], GREEN = [60, 150, 80], YELLOW = [245, 200, 50], BROWN = [110, 65, 40], DARK = [140, 90, 65], BLACK = [30, 30, 35], WHITE = [245, 245, 245];
const wear = (trousers: number[], shoes: number[], shirt: number[], face: number[], hair: number[], mouth = RED): Colors => ({ trousers, shoes, shirt, hands: face, face, hair, mouth }) as unknown as Colors;
/** Clothes in which two things or more are often of one color. */
export const SIMPLE_LOOKS: Readonly<Record<string, Colors>> = {
  'each thing its own color': wear(BLUE, BROWN, GREEN, SKIN, YELLOW),
  'hair and trousers of one cream, near to the skin': wear(CREAM, PLUM, MAUVE, SKIN, CREAM),
  'hair and shoes alike': wear(BLUE, BROWN, YELLOW, SKIN, BROWN),
  'hair, trousers and shoes alike': wear(BLACK, BLACK, RED, SKIN, BLACK),
  'hair and shirt alike': wear(BLUE, WHITE, BROWN, SKIN, BROWN),
  'shirt and trousers alike': wear(GREEN, BROWN, GREEN, SKIN, YELLOW),
  'shirt and shoes alike': wear(BLUE, RED, RED, SKIN, BROWN),
  'dark skin, white hair and trousers': wear(WHITE, BLACK, YELLOW, DARK, WHITE),
  'hair, shirt and shoes alike': wear(CREAM, BLUE, BLUE, SKIN, BLUE),
  'dark skin and dark hair': wear(YELLOW, WHITE, BLUE, DARK, BLACK),
};
