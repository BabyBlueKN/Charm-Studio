import { newId } from '@charm-studio/core';
import { createProject, identityTransform, packed, PALETTE, type Project } from '@charm-studio/document';
import { MODEL_LIMITS, readModel } from '@charm-studio/io';
import { checkMesh, connect, loadEngine, volume, type Engine, type TriMesh } from '@charm-studio/mesh';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { read3mf, type Shape } from './read3mf';

export interface Preview { width: number; unit: number; fixed: boolean; ignored: boolean; repairs: number; broken: number; count: number; pending: boolean; followup?: boolean }
export type Reply = { preview: Preview } | { project: Project } | { error: string } | { checked: string };
let original: Shape[] = [], repaired: Shape[] = [], name = '', pending = false;
const send = (message: Reply) => self.postMessage(message);

function read(name: string, bytes: Uint8Array) {
  if (/\.3mf$/i.test(name)) return read3mf(bytes);
  const model = readModel(name, bytes);
  const objects = [{ name, start: 0 }, ...model.objects ?? []];
  if (objects.length > 10001) throw Error('Too many OBJ parts.');
  const shapes: Shape[] = [];
  for (const [i, obj] of objects.entries()) {
    const indices = model.indices.subarray(obj.start, objects[i+1]?.start);
    if (!indices.length) continue;
    if (indices.length === model.indices.length) shapes.push({ name: obj.name, positions: model.positions, indices });
    else {
      // OBJ indices are global, even for faces after an object declaration.
      const positions: number[] = [], ids = new Map<number, number>();
      const local = indices.map(id => {
        if (!ids.has(id)) {
          ids.set(id, ids.size);
          positions.push(model.positions[3*id]!, model.positions[3*id+1]!, model.positions[3*id+2]!);
        }
        return ids.get(id)!;
      });
      shapes.push({ name: obj.name, positions: Float32Array.from(positions), indices: local });
    }
  }
  return { shapes, ignored: !!(model.coloured || model.coloursElsewhere) };
}

function bounds(shapes: Shape[]) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const { positions: p, indices } of shapes) {
    for (const i of indices) for (let d = 0; d < 3; d++) {
      const v = p[3*i+d]!;
      lo[d] = Math.min(v, lo[d]!);
      hi[d] = Math.max(v, hi[d]!);
    }
  }
  const width = Math.max(...hi.map((v,i) => v-lo[i]!));
  if (!Number.isFinite(width) || width <= 0) throw Error('This file has no measurable shape.');
  return { width, origin: [(hi[0]!+lo[0]!)/2, (hi[1]!+lo[1]!)/2, lo[2]!] };
}

function repair(engine: Engine, mesh: TriMesh, duplicates: boolean): TriMesh {
  let indices = mesh.indices.slice();
  if (duplicates) {
    const seen = new Set<string>();
    let length = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const key = indices.slice(i,i+3).sort().join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      indices.copyWithin(length, i, i+3);
      length += 3;
    }
    indices = indices.slice(0,length);
  }
  if (volume({ positions: mesh.positions, indices }) < 0) indices.reverse();
  const input = new engine.Mesh({ numProp: 3, vertProperties: mesh.positions, triVerts: indices });
  const solid = new engine.Manifold(input.merge());
  try {
    const out = solid.getMesh();
    return { positions: out.vertProperties.slice(), indices: out.triVerts.slice() };
  } finally { solid.delete(); }
}

async function inspect() {
  const engine = await loadEngine(wasmUrl);
  let broken = 0, repairs = 0;
  repaired = original.map(shape => {
    try {
      const mesh = connect(shape);
      const issues = checkMesh(engine, mesh).issues;
      if (!issues.length && mesh.indices.length === shape.indices.length) return shape;
      const fixed = repair(engine, mesh, issues.some(i => i.kind === 'duplicates'));
      if (fixed.indices.length && !checkMesh(engine, fixed).issues.length) {
        repairs++;
        return { ...fixed, name: shape.name };
      }
    } catch { /* Keep the file's triangles if Manifold cannot make a solid. */ }
    broken++;
    return shape;
  });
  return { broken, repairs };
}

async function open(file: File) {
  if (file.size > MODEL_LIMITS.bytes) throw Error('This file is larger than 300 MB.');
  name = file.name;
  const { shapes, ignored } = read(name, new Uint8Array(await file.arrayBuffer()));
  original = shapes;
  const { width } = bounds(shapes);
  const fixed = /\.3mf$/i.test(name);
  const unit = fixed || width >= 12 ? 1 : width < .25 ? 1000 : width <= 4 ? 25.4 : 10;
  pending = shapes.reduce((sum,s) => sum+s.indices.length,0) > 900000;
  const health = pending ? { repairs: 0, broken: 0 } : await inspect();
  send({ preview: { width, unit, fixed, ignored, count: shapes.length, pending, ...health } });
}

async function place(unit: number, fix: boolean) {
  const shapes = fix ? repaired : original, { origin } = bounds(shapes);
  const project = createProject(name.slice(0,200));
  for (const [i, shape] of shapes.entries()) {
    const id = newId();
    // Place each local origin at its own base, so rotation keeps the part in place.
    const local = shapes.length === 1 ? origin : bounds([shape]).origin;
    const transform = identityTransform();
    for (let d = 0; d < 3; d++) transform.position[d] = (local[d]! - origin[d]!) * unit;
    const positions = shape.positions.map((v,j) => (v-local[j%3]!)*unit);
    if (!positions.every(Number.isFinite)) throw Error('The shape is too large.');
    const mesh = connect({ positions, indices: shape.indices });
    const data = mesh.indices.length === shape.indices.length ? mesh : { positions, indices: shape.indices };
    project.nodes[id] = { id, kind: 'mesh', name: (shape.name || name).slice(0,200), parentId: null, transform,
      visible: true, locked: false, role: 'solid', color: PALETTE[i%PALETTE.length]!, positions: packed(data.positions), indices: packed(data.indices) };
    project.rootIds.push(id);
  }
  send({ project });
  if (pending) {
    const { broken, repairs } = await inspect();
    pending = false;
    if (repairs) {
      send({ preview: { width: bounds(original).width, unit, count: shapes.length, fixed: true, ignored: false, repairs, broken, pending, followup: true } });
      return;
    }
    send({ checked: broken ? 'The original mesh has faults and may not print well.' : 'The mesh check found no open or crossing surfaces.' });
  }
}

self.onmessage = ({ data }: MessageEvent<File | { unit: number; fix: boolean }>) => {
  void (data instanceof File ? open(data) : place(data.unit, data.fix)).catch(e => send({ error: e instanceof Error ? e.message : String(e) }));
};
