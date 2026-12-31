import { modelTextDefaults } from '@charm-studio/defaults';
import { transformToMatrix, triangles, type MeshNode } from '@charm-studio/document';
import type { Aabb } from '@charm-studio/core';
import type { MeshData } from '../types';

function boundsOf(p: Float32Array, m?: number[]): Aabb {
  const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3) {
    for (let d = 0; d < 3; d++) {
      const x = m ? m[d]! * p[i]! + m[d + 4]! * p[i + 1]! + m[d + 8]! * p[i + 2]! + m[d + 12]! : p[i + d]!;
      min[d] = Math.min(min[d]!, x);
      max[d] = Math.max(max[d]!, x);
    }
  }
  return { min, max };
}

// Normals are averaged where triangles share a point (files with welded points look smooth). Never make a B-rep or face IDs for these triangles.
function display(n: MeshNode): MeshData {
  const { positions, indices } = triangles(n);
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]! * 3, b = indices[i+1]! * 3, c = indices[i+2]! * 3;
    const x = positions[b]! - positions[a]!, y = positions[b+1]! - positions[a+1]!, z = positions[b+2]! - positions[a+2]!;
    const u = positions[c]! - positions[a]!, v = positions[c+1]! - positions[a+1]!, w = positions[c+2]! - positions[a+2]!;
    for (let j = i; j < i + 3; j++) {
      const offset = indices[j]! * 3;
      normals[offset]! += y*w-z*v;
      normals[offset+1]! += z*u-x*w;
      normals[offset+2]! += x*v-y*u;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i]!, normals[i+1]!, normals[i+2]!) || 1;
    for (let j = i; j < i+3; j++) normals[j]! /= length;
  }
  // Letters and holes have crisp edges; the points of what was put on first come first.
  if (n.texts || n.holes) return { ...crisp(positions, indices, normals, Math.min(n.texts ? n.texts.plain.was ? 0 : n.texts.plain.points : Infinity, n.holes?.plain.points ?? Infinity)), edges: new Float32Array(), faceGroups: new Uint32Array() };
  return { positions, indices, normals, edges: new Float32Array(), faceGroups: new Uint32Array() };
}

/**
 * The letters of a text on a model have crisp edges: a point of theirs has a normal of its own for each side of an edge. Where the triangles
 * round `from`-th points and later turn more than the crease, the point is doubled, in what is shown only.
 */
function crisp(positions: Float32Array, indices: Uint32Array, normals: Float32Array, from: number): Pick<MeshData, 'positions' | 'indices' | 'normals'> {
  const count = positions.length / 3, many = indices.length / 3, near = new Uint8Array(count), least = Math.cos((modelTextDefaults.creaseDeg * Math.PI) / 180);
  // Points of the model beside a letter are on its edge too.
  for (let i = 0; i < indices.length; i += 3) if (indices[i]! >= from || indices[i + 1]! >= from || indices[i + 2]! >= from) for (let k = 0; k < 3; k++) near[indices[i + k]!] = 1;
  const way = (t: number): [number, number, number] => {
    const a = 3 * indices[3 * t]!, b = 3 * indices[3 * t + 1]!, c = 3 * indices[3 * t + 2]!, x = positions[b]! - positions[a]!, y = positions[b + 1]! - positions[a + 1]!, z = positions[b + 2]! - positions[a + 2]!, u = positions[c]! - positions[a]!, v = positions[c + 1]! - positions[a + 1]!, w = positions[c + 2]! - positions[a + 2]!;
    return [y * w - z * v, z * u - x * w, x * v - y * u];
  };
  const round = new Map<number, number[]>();
  for (let t = 0; t < many; t++) for (let k = 0; k < 3; k++) { const v = indices[3 * t + k]!; if (near[v]) { const l = round.get(v); if (l) l.push(3 * t + k); else round.set(v, [3 * t + k]); } }
  const moreP: number[] = [], moreN: number[] = [], put = normals.slice(), next = indices.slice();
  for (const [v, corners] of round) {
    const ways = corners.map((c) => way(Math.floor(c / 3))), size = ways.map((w) => Math.hypot(...w) || 1), group: { sum: [number, number, number]; corners: number[] }[] = [];
    // The largest first: they say which way a side looks.
    for (const i of corners.map((_, i) => i).sort((a, b) => size[b]! - size[a]!)) {
      const w = ways[i]!, g = group.find(({ sum }) => (sum[0] * w[0] + sum[1] * w[1] + sum[2] * w[2]) > least * size[i]! * Math.hypot(...sum));
      if (g) { for (let d = 0; d < 3; d++) g.sum[d]! += w[d]!; g.corners.push(corners[i]!); } else group.push({ sum: [...w], corners: [corners[i]!] });
    }
    group.forEach(({ sum, corners }, i) => {
      const l = Math.hypot(...sum) || 1;
      if (!i) { for (let d = 0; d < 3; d++) put[3 * v + d] = sum[d]! / l; return; }
      const own = count + moreP.length / 3;
      for (let d = 0; d < 3; d++) { moreP.push(positions[3 * v + d]!); moreN.push(sum[d]! / l); }
      for (const c of corners) next[c] = own;
    });
  }
  const P = new Float32Array(positions.length + moreP.length), N = new Float32Array(P.length);
  P.set(positions); P.set(moreP, positions.length); N.set(put); N.set(moreN, positions.length);
  return { positions: P, indices: next, normals: N };
}

// Duplicate only points on a colour seam, leaving the document and exported triangles alone.
function painted(mesh: MeshData, of: string, palette: string[]) {
  const masks = new Uint16Array(mesh.positions.length / 3);
  const starts = new Uint32Array(masks.length);
  const count = new Uint8Array(65536);
  for (let i = 1; i < count.length; i++) count[i] = count[i >> 1]! + (i & 1);
  const { indices } = mesh;
  const inks = new Uint8Array(indices.length / 3);
  for (let i = 0; i < indices.length; i += 3) {
    const ink = parseInt(of[i/3]!,16), bit = 1 << ink;
    inks[i / 3] = ink;
    for (let j = i; j < i+3; j++) masks[indices[j]!]! |= bit;
  }
  let size = 0;
  for (let v = 0; v < masks.length; v++) {
    starts[v] = size;
    size += count[masks[v]!]!;
  }
  const positions = new Float32Array(size*3), normals = new Float32Array(size*3), colours = new Uint8Array(size*3);
  const linear = palette.map(hex => [1,3,5].map(k => {
    const s = parseInt(hex.slice(k,k+2),16)/255;
    return Math.round(255 * (s <= .04045 ? s/12.92 : ((s+.055)/1.055)**2.4));
  }));
  // Write each point once per color, in the same order as its mask bits.
  for (let v = 0; v < masks.length; v++) {
    let next = starts[v]!;
    for (let bits = masks[v]!; bits; bits &= bits - 1) {
      const ink = 31 - Math.clz32(bits & -bits);
      for (let k = 0; k < 3; k++) {
        positions[next*3+k] = mesh.positions[v*3+k]!;
        normals[next*3+k] = mesh.normals[v*3+k]!;
        colours[next*3+k] = linear[ink]![k]!;
      }
      next++;
    }
  }
  for (let i = 0; i < indices.length; i += 3) {
    const lower = (1 << inks[i/3]!)-1;
    for (let j = i; j < i+3; j++) {
      const v = indices[j]!, next = starts[v]! + count[masks[v]! & lower]!;
      indices[j] = next;
    }
  }
  return { ...mesh, positions, normals, colours };
}

export function importedDisplay(n: MeshNode, cached?: MeshData, palette?: string[]) {
  const mesh = cached ?? (n.paint && palette ? painted(display(n), n.paint.of, palette) : display(n));
  return { mesh, localBounds: boundsOf(mesh.positions), bounds: boundsOf(mesh.positions, transformToMatrix(n.transform)) };
}
