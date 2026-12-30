/** The heavy half of `sharedModel.ts`: parts of the 3D Splitter as parts of a design, and parts of a design as one file for the 3D Splitter. */
import * as Comlink from 'comlink';
import { createProject, meshSize, triangles, type MeshNode, type Project } from '@charm-studio/document';
import { writeGlb, type ColouredBody, type SolidPlace } from '@charm-studio/io';
import type { OwnedFilament } from '../printing/ownedFilaments';
import type { Body } from '../split/worker';
import { addMeshNodes } from './meshNodes';
import { matchPaint, paintAs, type Chosen } from './meshPaint';
import { trianglesMark } from './sameShape';
import type { Shape } from './read3mf';

/** A part as the 3D Editor has it. `matrix`: where it stands (column-major). A mesh goes by its node, so that its stored triangles and colours count. */
export type Given = { matrix: number[]; colour: string; /** The filament of a part without painted triangles. */ filamentId: string | null } & ({ node: MeshNode } | { positions: Float32Array; indices: Uint32Array });

/** A colour of the file, with the filament it had in the design. */
export interface FileInk { hex: string; filamentId: string | null }

const rgbOf = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0) as [number, number, number];

const api = {
  /** One part of a design for each, in the order given. `filaments`: what the design already prints with. `chosen`: what the parts are painted with in the 3D Splitter, by `Body.of`. */
  async nodes(bodies: Body[], names: string[], title: string, filaments: Project['printing']['filaments'], owned: OwnedFilament[], chosen: Chosen | null = null) {
    const project = createProject(title.slice(0, 200)), shapes = bodies.map((b, i): Shape => ({ name: names[i]!, positions: b.positions, indices: b.indices, ...(b.rgb && { rgb: b.rgb }) }));
    project.printing.filaments = [...filaments];
    const made = addMeshNodes(project, shapes, shapes, title, 1, (chosen && (await paintAs(project, bodies, shapes, chosen, owned))) ?? (await matchPaint(project, shapes, owned)));
    // The points of a part are kept from the middle of its base.
    made.forEach(({ node, middle }, i) => { const { solid } = bodies[i]!; if (solid?.length) node.solid = solid.map((z) => ({ ...z, at: z.at.map((v, d) => v - middle[d]!) as typeof z.at })); });
    return { project, ids: made.map(({ node }) => node.id), read: made.map(({ node }) => ({ mark: trianglesMark(node), size: meshSize(node) })) };
  },
  /** `of`: which of the `inks` each triangle of the file has, in its order. */
  file(parts: Given[], solid: SolidPlace[] = []): { bytes: Uint8Array; of: Uint16Array; inks: FileInk[] } {
    const inks: FileInk[] = [], which: number[][] = [], placeOf = (ink: FileInk): number => { const i = inks.findIndex((x) => x.hex === ink.hex && x.filamentId === ink.filamentId); return i < 0 ? inks.push(ink) - 1 : i; };
    const bytes = writeGlb(parts.map((p): ColouredBody => {
      const { positions, indices } = 'node' in p ? triangles(p.node) : { positions: p.positions, indices: p.indices.slice() }, m = p.matrix, out = new Float32Array(positions.length), n = indices.length / 3;
      for (let i = 0; i < out.length; i += 3) for (let k = 0; k < 3; k++) out[i + k] = m[k]! * positions[i]! + m[4 + k]! * positions[i + 1]! + m[8 + k]! * positions[i + 2]! + m[12 + k]!;
      const det = m[0]! * (m[5]! * m[10]! - m[9]! * m[6]!) - m[4]! * (m[1]! * m[10]! - m[9]! * m[2]!) + m[8]! * (m[1]! * m[6]! - m[5]! * m[2]!);
      if (det < 0) for (let t = 0; t < n; t++) [indices[3 * t + 1], indices[3 * t + 2]] = [indices[3 * t + 2]!, indices[3 * t + 1]!];
      const paint = 'node' in p ? p.node.paint : undefined, colours = (paint?.colours ?? [{ hex: p.colour, filamentId: p.filamentId }]), places = colours.map((c) => placeOf({ hex: c.hex.toLowerCase(), filamentId: c.filamentId })), own = colours.map((c) => rgbOf(c.hex)), of: number[] = [], rgb = new Uint8Array(3 * n);
      for (let t = 0; t < n; t++) { const i = paint ? parseInt(paint.of[t]!, 16) : 0; rgb.set(own[i]!, 3 * t); of.push(places[i]!); }
      which.push(of);
      return { positions: out, indices, rgb };
    }), solid);
    const of = new Uint16Array(which.reduce((n, l) => n + l.length, 0));
    let at = 0;
    for (const l of which) { of.set(l, at); at += l.length; }
    return Comlink.transfer({ bytes, of, inks }, [bytes.buffer as ArrayBuffer, of.buffer]);
  },
};
export type SharedApi = typeof api;
Comlink.expose(api);
