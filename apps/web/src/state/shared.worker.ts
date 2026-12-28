/** The heavy half of `sharedModel.ts`: parts of the 3D Splitter as parts of a design, and parts of a design as one file for the 3D Splitter. */
import * as Comlink from 'comlink';
import { createProject, meshSize, triangles, type MeshNode, type Project } from '@charm-studio/document';
import { writeGlb, type ColouredBody } from '@charm-studio/io';
import type { OwnedFilament } from '../printing/ownedFilaments';
import type { Body } from '../split/worker';
import { addMeshNodes } from './meshNodes';
import { matchPaint, paintAs, type Chosen } from './meshPaint';
import { trianglesMark } from './sameShape';
import type { Shape } from './read3mf';

/** A part as the 3D Editor has it. `matrix`: where it stands (column-major). A mesh goes by its node, so that its stored triangles and colours count. */
export type Given = { matrix: number[]; colour: string } & ({ node: MeshNode } | { positions: Float32Array; indices: Uint32Array });

const rgbOf = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0) as [number, number, number];

const api = {
  /** One part of a design for each, in the order given. `filaments`: what the design already prints with. `chosen`: what the parts are painted with in the 3D Splitter, by `Body.of`. */
  async nodes(bodies: Body[], names: string[], title: string, filaments: Project['printing']['filaments'], owned: OwnedFilament[], chosen: Chosen | null = null) {
    const project = createProject(title.slice(0, 200)), shapes = bodies.map((b, i): Shape => ({ name: names[i]!, positions: b.positions, indices: b.indices, ...(b.rgb && { rgb: b.rgb }) }));
    project.printing.filaments = [...filaments];
    const made = addMeshNodes(project, shapes, shapes, title, 1, (chosen && paintAs(project, bodies, shapes, chosen)) ?? (await matchPaint(project, shapes, owned)));
    return { project, ids: made.map(({ node }) => node.id), read: made.map(({ node }) => ({ mark: trianglesMark(node), size: meshSize(node) })) };
  },
  file(parts: Given[]): Uint8Array {
    const bytes = writeGlb(parts.map((p): ColouredBody => {
      const { positions, indices } = 'node' in p ? triangles(p.node) : { positions: p.positions, indices: p.indices.slice() }, m = p.matrix, out = new Float32Array(positions.length), n = indices.length / 3;
      for (let i = 0; i < out.length; i += 3) for (let k = 0; k < 3; k++) out[i + k] = m[k]! * positions[i]! + m[4 + k]! * positions[i + 1]! + m[8 + k]! * positions[i + 2]! + m[12 + k]!;
      const det = m[0]! * (m[5]! * m[10]! - m[9]! * m[6]!) - m[4]! * (m[1]! * m[10]! - m[9]! * m[2]!) + m[8]! * (m[1]! * m[6]! - m[5]! * m[2]!);
      if (det < 0) for (let t = 0; t < n; t++) [indices[3 * t + 1], indices[3 * t + 2]] = [indices[3 * t + 2]!, indices[3 * t + 1]!];
      const paint = 'node' in p ? p.node.paint : undefined, colours = (paint?.colours ?? [{ hex: p.colour }]).map((c) => rgbOf(c.hex)), rgb = new Uint8Array(3 * n);
      for (let t = 0; t < n; t++) rgb.set(colours[paint ? parseInt(paint.of[t]!, 16) : 0]!, 3 * t);
      return { positions: out, indices, rgb };
    }));
    return Comlink.transfer(bytes, [bytes.buffer as ArrayBuffer]);
  },
};
export type SharedApi = typeof api;
Comlink.expose(api);
