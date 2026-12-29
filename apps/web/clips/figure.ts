/** The figure in the clips: a little bear in a shirt and shoes, made of balls for this app and nobody else's. About 125 mm tall, the height along y as in most files, each colour on triangles of its own. */
import Module from 'manifold-3d';

type P = [number, number, number];
export const COLOURS = { fur: '0.93 0.66 0.36', shirt: '0.28 0.55 0.86', shoes: '0.86 0.29 0.33', pale: '0.98 0.91 0.78', dark: '0.13 0.11 0.13' } as const;
type Colour = keyof typeof COLOURS;

/** What is wrong with it, for the tools that mend: a patch of another colour on the shirt, a lump on the forehead, or a hand that sticks to the shirt. */
export type Fault = 'patch' | 'lump' | 'stuck';
/** `edge`: mm from point to point. */
export async function bear({ edge = 2, fault }: { edge?: number; fault?: Fault | undefined } = {}): Promise<string> {
  const wasm = await Module();
  wasm.setup();
  const { Manifold: M } = wasm, kinds = new Map<number, Colour>();
  type Solid = ReturnType<typeof M.sphere>;
  const of = (colour: Colour, solid: Solid): Solid => { const own = solid.asOriginal(); kinds.set(own.originalID(), colour); return own; };
  const ball = (at: P, r: number): Solid => M.sphere(r, 64).translate(at), bar = (a: P, b: P, r: number, end = r): Solid => M.hull([ball(a, r), ball(b, end)]), both = (make: (s: 1 | -1) => Solid[]): Solid[] => [...make(1), ...make(-1)];
  // The shirt is a band of the body itself, so that its lines are clean.
  const [neck, below] = ball([0, 0, 0], 31).splitByPlane([0, 0, 1], 20) as [Solid, Solid], [shirt, hips] = below.splitByPlane([0, 0, 1], -14) as [Solid, Solid];
  const solids = [
    of('fur', neck), of('shirt', shirt), of('fur', hips), of('fur', ball([0, -2, 40], 24)),
    ...both((s) => [
      of('fur', ball([s * 18, 0, 60], 8)), of('fur', fault === 'stuck' && s === 1 ? M.union([bar([25, 0, 10], [50, -4, 6], 7, 6), bar([50, -4, 6], [35, -6, -7], 6, 6)]) : bar([s * 24, 0, 7], [s * 55, -3, 18], 8, 9)), of('fur', bar([s * 14, -3, -18], [s * 20, -8, -44], 11, 10)),
      of('shoes', bar([s * 20, -8, -50], [s * 22, -18, -51], 11, 10)), of('dark', ball([s * 9, -22.5, 45], 3.6)),
    ]),
    of('pale', ball([0, -20, 35], 9)), of('dark', ball([0, -28, 38], 3.4)), of('fur', ball([0, 32, -8], 9)), ...(fault === 'lump' ? [of('fur', ball([0, -16, 58], 5))] : []),
  ];
  // Without the slivers where two balls meet, which would be seen as teeth.
  const mesh = M.union(solids).simplify(0.2).refineToLength(edge).getMesh(), { vertProperties: v, triVerts: t, numProp: n, runIndex, runOriginalID } = mesh, out: string[] = [], faces: string[] = [];
  for (let run = 0; run < runOriginalID.length; run++) {
    const colour = COLOURS[kinds.get(runOriginalID[run]!)!];
    for (let i = runIndex[run]!; i < runIndex[run + 1]!; i += 3) {
      const corners = [0, 1, 2].map((k) => [0, 1, 2].map((q) => v[n * t[i + k]! + q]!) as P), mid = [0, 1, 2].map((q) => corners.reduce((sum, c) => sum + c[q]!, 0) / 3) as P;
      const wrong = fault === 'patch' && colour === COLOURS.shirt && Math.hypot(mid[0] - 7, mid[1] + 29, mid[2] - 6) < 6.5, k = out.length;
      for (const [x, y, z] of corners) out.push(`v ${x.toFixed(4)} ${z.toFixed(4)} ${(-y).toFixed(4)} ${wrong ? COLOURS.pale : colour}`);
      faces.push(`f ${k + 1} ${k + 2} ${k + 3}`);
    }
  }
  return [...out, ...faces].join('\n');
}
