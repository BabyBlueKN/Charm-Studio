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
  return { positions, indices, normals, edges: new Float32Array(), faceGroups: new Uint32Array() };
}

// Duplicate only points on a colour seam, leaving the document and exported triangles alone.
function painted(mesh: MeshData, of: string, palette: string[]) {
  const masks = new Uint16Array(mesh.positions.length / 3);
  const starts = new Uint32Array(masks.length);
  const count = new Uint8Array(65536);
  for (let i = 1; i < count.length; i++) count[i] = count[i >> 1]! + (i & 1);
  const { indices } = mesh;
  for (let i = 0; i < indices.length; i += 3) {
    const bit = 1 << parseInt(of[i/3]!,16);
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
  for (let i = 0; i < indices.length; i += 3) {
    const ink = parseInt(of[i/3]!,16), lower = (1 << ink)-1;
    for (let j = i; j < i+3; j++) {
      const v = indices[j]!, next = starts[v]! + count[masks[v]! & lower]!;
      indices[j] = next;
      for (let k = 0; k < 3; k++) {
        positions[next*3+k] = mesh.positions[v*3+k]!;
        normals[next*3+k] = mesh.normals[v*3+k]!;
        colours[next*3+k] = linear[ink]![k]!;
      }
    }
  }
  return { ...mesh, positions, normals, colours };
}

export function importedDisplay(n: MeshNode, cached?: MeshData, palette?: string[]) {
  const mesh = cached ?? (n.paint && palette ? painted(display(n), n.paint.of, palette) : display(n));
  return { mesh, localBounds: boundsOf(mesh.positions), bounds: boundsOf(mesh.positions, transformToMatrix(n.transform)) };
}
