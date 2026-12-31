/** The made-up figure of the bending tests as a file, 100 mm tall, each colour on triangles of its own. */
import Module from 'manifold-3d';
import { poseFigure } from '../../../packages/mesh/test/poseFigure';

export async function poseObj(edgeMm = 2, stuck = false): Promise<string> {
  const wasm = await Module();
  wasm.setup();
  const { positions: p, indices: x, colours } = poseFigure(wasm, edgeMm, stuck), v: string[] = [], f: string[] = [];
  for (let t = 0; t < x.length; t += 3) {
    const k = v.length, c = colours[x[t]!]!.join(' ');
    // In most files the height is along y.
    for (let i = 0; i < 3; i++) { const a = 3 * x[t + i]!; v.push(`v ${p[a]!.toFixed(4)} ${p[a + 2]!.toFixed(4)} ${(-p[a + 1]!).toFixed(4)} ${c}`); }
    f.push(`f ${k + 1} ${k + 2} ${k + 3}`);
  }
  return [...v, ...f].join('\n');
}
