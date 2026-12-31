/** The first size of small made-up files, read as the app reads them: one rule for the 3D Splitter and the 3D Editor. */
import { readModel, writeBinaryStl } from '@charm-studio/io';
import { expect, it } from 'vitest';
import { defaultRecipe, sizeGuessWords, type FileSize } from './recipe';

type P = [number, number, number];
/** A box of these sides on its base; the last one is its height in the way of the file. */
function box([x, y, z]: P): { positions: Float32Array; indices: Uint32Array } {
  const positions = Float32Array.from([0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? x : 0, i & 2 ? y : 0, i & 4 ? z : 0]));
  return { positions, indices: Uint32Array.from([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]) };
}
function glb(sides: P): Uint8Array {
  const { positions, indices } = box(sides), bin = new Uint8Array(positions.byteLength + indices.byteLength);
  bin.set(new Uint8Array(positions.buffer));
  bin.set(new Uint8Array(indices.buffer), positions.byteLength);
  const json = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [0, 0, 0], max: sides }, { bufferView: 1, componentType: 5125, count: indices.length, type: 'SCALAR' }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.byteLength }, { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength }], buffers: [{ byteLength: bin.length }] });
  const text = new TextEncoder().encode(json.padEnd(4 * Math.ceil(json.length / 4))), out = new Uint8Array(28 + text.length + bin.length), v = new DataView(out.buffer);
  [0x46546c67, 2, out.length, text.length, 0x4e4f534a].forEach((n, i) => v.setUint32(4 * i, n, true));
  out.set(text, 20);
  v.setUint32(20 + text.length, bin.length, true);
  v.setUint32(24 + text.length, 0x004e4942, true);
  out.set(bin, 28 + text.length);
  return out;
}
function obj(sides: P): Uint8Array {
  const { positions: p, indices: x } = box(sides), lines: string[] = [];
  for (let i = 0; i < p.length; i += 3) lines.push(`v ${p[i]} ${p[i + 1]} ${p[i + 2]}`);
  for (let i = 0; i < x.length; i += 3) lines.push(`f ${x[i]! + 1} ${x[i + 1]! + 1} ${x[i + 2]! + 1}`);
  return new TextEncoder().encode(lines.join('\n'));
}
function sizeOf(name: string, bytes: Uint8Array): FileSize {
  const m = readModel(name, bytes), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  m.positions.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3]!, v); hi[i % 3] = Math.max(hi[i % 3]!, v); });
  return { size: hi.map((v, k) => v - lo[k]!) as P, up: m.up, unitMm: m.unitMm };
}

it.each([
  ['a GLB 2 units tall, from an AI model site', 'a.glb', glb([1, 2, 1]), 150, true],
  ['a GLB 0.1 units tall: 0.1 m', 'a.glb', glb([0.05, 0.1, 0.05]), 100, false],
  ['a GLB with its numbers in millimeters', 'a.glb', glb([40, 80, 30]), 80, true],
  ['an STL in millimeters', 'a.stl', writeBinaryStl([box([30, 20, 60])]), 60, false],
  ['an OBJ in millimeters', 'a.obj', obj([30, 60, 20]), 60, false],
  ['an OBJ 1.9 units tall', 'a.obj', obj([1, 1.9, 1]), 150, true],
])('%s', (_, name, bytes, mm, guessed) => {
  const size = sizeOf(name, bytes);
  expect(defaultRecipe(size).tallMm).toBeCloseTo(mm, 3);
  expect(sizeGuessWords(size, (v) => `${+v.toFixed(1)} mm`)).toBe(guessed ? `Opened at ${mm} mm tall.` : null);
});
