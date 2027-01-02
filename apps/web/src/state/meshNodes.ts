/** Opened shapes as parts of a project, each standing on its own origin. Used by the shape worker, and by the tests that open files the same way. */
import { newId } from '@charm-studio/core';
import { shortened } from '@charm-studio/io';
import { identityTransform, packed, PALETTE, type MeshNode, type Project } from '@charm-studio/document';
import { connect, placesOf } from '@charm-studio/mesh';
import { isHelper, type Shape } from './read3mf';

export interface PlacedShape {
  shape: Shape;
  /** The shape as it was read, before any repair. */
  source: Shape;
  node: MeshNode;
  /** The point its node stands on, where the shape was in the file. */
  middle: number[];
}

export function bounds(shapes: readonly Shape[]) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const { positions: p, indices, origin = [0, 0, 0] } of shapes) {
    for (let j = 0; j < indices.length; j++) {
      const i = 3 * indices[j]!;
      const x = p[i]! + origin[0]!, y = p[i + 1]! + origin[1]!, z = p[i + 2]! + origin[2]!;
      lo[0] = Math.min(x, lo[0]!); lo[1] = Math.min(y, lo[1]!); lo[2] = Math.min(z, lo[2]!);
      hi[0] = Math.max(x, hi[0]!); hi[1] = Math.max(y, hi[1]!); hi[2] = Math.max(z, hi[2]!);
    }
  }
  const width = Math.max(...hi.map((v,i) => v-lo[i]!));
  if (!Number.isFinite(width) || width <= 0) throw Error('This file has no measurable shape.');
  return { width, size: hi.map((v, i) => v - lo[i]!) as [number, number, number], origin: [(hi[0]!+lo[0]!)/2, (hi[1]!+lo[1]!)/2, lo[2]!] };
}

/** Adds a part for every shape. `original`: the same shapes before any repair. */
export function addMeshNodes(project: Project, shapes: readonly Shape[], original: readonly Shape[], fileName: string, unit: number, paints: ReadonlyMap<Shape, MeshNode['paint']>): PlacedShape[] {
  const { origin } = bounds(shapes), made: PlacedShape[] = [];
  for (const [i, shape] of shapes.entries()) {
    const id = newId();
    // Place each local origin at its own base, so rotation keeps the part in place.
    const local = shapes.length === 1 ? origin : bounds([shape]).origin, own = shape.origin ?? [0, 0, 0], base = local.map((v, d) => v - own[d]!);
    const transform = identityTransform();
    for (let d = 0; d < 3; d++) transform.position[d] = (local[d]! - origin[d]!) * unit;
    const positions = new Float32Array(shape.positions.length);
    for (let j = 0; j < positions.length; j++) {
      positions[j] = (shape.positions[j]! - base[j % 3]!) * unit;
      if (!Number.isFinite(positions[j])) throw Error('The shape is too large.');
    }
    // Check after rounding to local float32 coordinates. With distinct points
    // welding is the identity, and we always keep triangles that would collapse.
    const raw = { positions, indices: shape.indices };
    const mesh = placesOf(positions).first.length * 3 === positions.length ? raw : connect(raw);
    const data = mesh.indices.length === shape.indices.length ? mesh : raw;
    const paint = paints.get(shape);
    const node: MeshNode = { id, kind: 'mesh', name: shortened(shape.name || fileName, 200), parentId: null, transform,
      ...(original[i]?.hadPicture && { hadPicture: true }),
      ...(paint && { paint, filamentId: paint.colours[0]!.filamentId }), visible: shape.from?.printable !== false && !isHelper(shape), locked: false, role: 'solid', color: PALETTE[i%PALETTE.length]!, positions: packed(data.positions), indices: packed(data.indices) };
    project.nodes[id] = node;
    project.rootIds.push(id);
    made.push({ shape, source: original[i]!, node, middle: local });
  }
  return made;
}
