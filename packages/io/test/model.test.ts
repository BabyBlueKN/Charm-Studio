import { describe, expect, it } from 'vitest';
import { modelFormat, ModelFileError, readModel, writeBinaryStl } from '../src/index';

const text = (s: string): Uint8Array => new TextEncoder().encode(s);
/** A GLB file from its description and numbers. */
function glb(json: object, bin: Uint8Array = new Uint8Array()): Uint8Array {
  const pad = (b: Uint8Array, by: number): Uint8Array => Uint8Array.from([...b, ...Array.from({ length: (4 - (b.length % 4)) % 4 }, () => by)]);
  const j = pad(text(JSON.stringify(json)), 32), b = pad(bin, 0), out = new Uint8Array(12 + 8 + j.length + 8 + b.length), v = new DataView(out.buffer);
  [0x46546c67, 2, out.length, j.length, 0x4e4f534a].forEach((n, i) => v.setUint32(4 * i, n, true));
  out.set(j, 20);
  v.setUint32(20 + j.length, b.length, true);
  v.setUint32(24 + j.length, 0x004e4942, true);
  out.set(b, 28 + j.length);
  return out;
}
const bytesOf = (a: ArrayBufferView): number[] => [...new Uint8Array(a.buffer, a.byteOffset, a.byteLength)];
const POINTS = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), INDEX = new Uint16Array([0, 1, 2]);
/** One triangle; `more` is laid over the description. */
const triangle = (more: object = {}): Uint8Array => glb({
  asset: { version: '2.0' }, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
  accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }, { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' }],
  bufferViews: [{ buffer: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 6 }], ...more,
}, Uint8Array.from([...bytesOf(POINTS), ...bytesOf(INDEX)]));

describe('GLB', () => {
  it('a triangle, in metres and with y up', () => {
    const m = readModel('a.GLB', triangle());
    expect([...m.positions]).toEqual([...POINTS]);
    expect([...m.indices]).toEqual([0, 1, 2]);
    expect(m).toMatchObject({ up: 'y', unitMm: 1000, coloured: false });
  });
  it('places of nodes inside nodes, and mirrored ones keep their outside', () => {
    const m = readModel('a.glb', triangle({ nodes: [{ children: [1], translation: [10, 0, 0] }, { mesh: 0, scale: [-2, 2, 2] }] }));
    expect([...m.positions]).toEqual([10, 0, 0, 8, 0, 0, 10, 2, 0]);
    expect([...m.indices]).toEqual([0, 2, 1]);
  });
  it('a quarter turn', () => {
    const s = Math.SQRT1_2, m = readModel('a.glb', triangle({ nodes: [{ mesh: 0, rotation: [0, 0, s, s] }] }));
    [0, 0, 0, 0, 1, 0, -1, 0, 0].forEach((v, i) => expect(m.positions[i]).toBeCloseTo(v, 6));
  });
  it('a used twice mesh comes twice; one outside the scene does not come', () => {
    expect(readModel('a.glb', triangle({ scenes: [{ nodes: [0, 1] }], nodes: [{ mesh: 0 }, { mesh: 0, translation: [0, 0, 5] }, { mesh: 0 }] })).indices).toHaveLength(6);
  });
  it('colour of the material', () => {
    const m = readModel('a.glb', triangle({ meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }], materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 0.5, 0, 1] } }] }));
    expect(m.materials).toEqual([{ colour: [1, 0.5, 0] }]);
    expect(m.coloured).toBe(true);
  });
  it('strips and fans', () => {
    for (const mode of [5, 6]) expect([...readModel('a.glb', triangle({ meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode }] }] })).indices]).toEqual([0, 1, 2]);
  });
  it('broken and hostile files are refused in plain words', () => {
    const cases: Uint8Array[] = [
      text('hello, this is no model'), triangle().subarray(0, 60), glb({ meshes: [] }),
      triangle({ nodes: [{ mesh: 0, children: [0] }] }), // a node inside itself
      triangle({ bufferViews: [{ buffer: 0, byteLength: 36e6 }, { buffer: 0, byteOffset: 36, byteLength: 6 }] }),
      triangle({ accessors: [{ bufferView: 0, componentType: 5126, count: 3e9, type: 'VEC3' }, { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' }] }),
      triangle({ accessors: [{ bufferView: 0, componentType: 5126, count: 2, type: 'VEC3' }, { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' }] }), // a triangle without its third point
      triangle({ nodes: [{ mesh: 0, translation: [null, 0, 'x'] }] }),
      triangle({ extensionsRequired: ['KHR_draco_mesh_compression'] }),
    ];
    for (const [i, c] of cases.entries()) expect(() => readModel('a.glb', c), `case ${i}`).toThrow(ModelFileError);
  });
});

describe('OBJ', () => {
  it('faces of four, numbers from the end, and texture numbers', () => {
    const m = readModel('a.obj', text('# x\nv 0 0 0\nv 1 0 0\r\nv 1 1 0\nv 0 1 0\nvt 0 0\nvn 0 0 1\nf 1/1/1 2/1/1 3//1 4\nf -4 -3 -2\n'));
    expect([...m.indices]).toEqual([0, 1, 2, 0, 2, 3, 0, 1, 2]);
    expect(m.coloured).toBe(false);
  });
  it('colours beside the points', () => {
    const m = readModel('a.obj', text('v 0 0 0 1 0 0\nv 1 0 0 0 1 0\nv 0 1 0 0 0 1\nf 1 2 3'));
    expect([...m.colours!]).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  });
  it('a face with a point that does not exist', () => {
    expect(() => readModel('a.obj', text('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 9'))).toThrow(ModelFileError);
    expect(() => readModel('a.obj', text('v 0 0 0\nf 1 x 2'))).toThrow(ModelFileError);
  });
});

describe('STL', () => {
  it('both kinds', () => {
    const body = { positions: POINTS, indices: Uint32Array.from(INDEX) };
    expect([...readModel('a.stl', writeBinaryStl([body], 'solid but with numbers')).positions]).toEqual([...POINTS]);
    const words = 'solid a\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1e0 0\nendloop\nendfacet\nendsolid';
    expect([...readModel('a.stl', text(words)).positions]).toEqual([...POINTS]);
    expect(() => readModel('a.stl', text('solid nothing'))).toThrow(ModelFileError);
  });
});

it('knows files by their ending', () => {
  expect([modelFormat('x.Glb'), modelFormat('my.figure.obj'), modelFormat('a.3mf'), modelFormat('stl')]).toEqual(['glb', 'obj', null, null]);
});
