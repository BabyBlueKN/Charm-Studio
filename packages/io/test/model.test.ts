import { describe, expect, it } from 'vitest';
import { modelFormat, ModelFileError, readModel, safeFileName, writeBinaryStl } from '../src/index';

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
  it('whole numbers that stand for -1 to 1: the lowest one is -1 too, not a little less', () => {
    // Bytes (to 4 bytes a point) and shorts (8 bytes a point): -128 and -32768 lie one step below -1 and stand for -1 (glTF 2.0, 3.6.2.5).
    const file = (type: 5120 | 5122, low: number, high: number): Uint8Array => {
      const each = type === 5120 ? 1 : 2, stride = type === 5120 ? 4 : 8, points = new DataView(new ArrayBuffer(3 * stride));
      [low, low, 0, high, low, 0, low, high, 0].forEach((v, i) => (type === 5120 ? points.setInt8(Math.floor(i / 3) * stride + (i % 3), v) : points.setInt16(Math.floor(i / 3) * stride + (i % 3) * each, v, true)));
      return glb({
        asset: { version: '2.0' }, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, scale: [20, 20, 20] }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }], extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'],
        accessors: [{ bufferView: 0, componentType: type, normalized: true, count: 3, type: 'VEC3' }, { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' }],
        bufferViews: [{ buffer: 0, byteLength: 3 * stride, byteStride: stride }, { buffer: 0, byteOffset: 3 * stride, byteLength: 6 }],
      }, Uint8Array.from([...bytesOf(points), ...bytesOf(INDEX)]));
    };
    for (const [type, low, high] of [[5120, -127, 127], [5120, -128, 127], [5122, -32767, 32767], [5122, -32768, 32767]] as const) expect([...readModel('a.glb', file(type, low, high)).positions]).toEqual([-20, -20, 0, 20, -20, 0, -20, 20, 0]);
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

/** A triangle with extra numbers behind it: `parts` become the accessors 2, 3 and so on. */
function more(parts: { data: ArrayBufferView; type: string; componentType: number; count: number }[], json: object): Uint8Array {
  let at = 44;
  const bin = [...bytesOf(POINTS), ...bytesOf(INDEX), 0, 0], views: object[] = [{ buffer: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 6 }];
  for (const { data } of parts) {
    views.push({ buffer: 0, byteOffset: at, byteLength: data.byteLength });
    bin.push(...bytesOf(data), ...Array.from({ length: (4 - (data.byteLength % 4)) % 4 }, () => 0));
    at = bin.length;
  }
  return glb({
    scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], bufferViews: views,
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }, { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' }, ...parts.map(({ type, componentType, count }, i) => ({ bufferView: i + 2, componentType, count, type }))],
    ...json,
  }, Uint8Array.from(bin));
}

describe('GLB, less usual files', () => {
  it('a skeleton says where the points are, not the node of the mesh', () => {
    const still = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -1, 0, 0, 1]);
    const m = readModel('a.glb', more([
      { data: new Uint8Array(12), type: 'VEC4', componentType: 5121, count: 3 }, { data: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), type: 'VEC4', componentType: 5126, count: 3 },
      { data: still, type: 'MAT4', componentType: 5126, count: 1 },
    ], {
      scenes: [{ nodes: [0, 1] }], nodes: [{ mesh: 0, skin: 0, scale: [5, 5, 5] }, { scale: [2, 2, 2], translation: [0, 0, 3] }], skins: [{ joints: [1], inverseBindMatrices: 4 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 2, WEIGHTS_0: 3 }, indices: 1 }] }],
    }));
    expect([...m.positions]).toEqual([-2, 0, 3, 0, 0, 3, -2, 2, 3]);
  });
  it('a mirrored skeleton does not turn the surface inside out', () => {
    const m = readModel('a.glb', more([
      { data: new Uint8Array(12), type: 'VEC4', componentType: 5121, count: 3 }, { data: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), type: 'VEC4', componentType: 5126, count: 3 },
    ], { scenes: [{ nodes: [0, 1] }], nodes: [{ mesh: 0, skin: 0 }, { scale: [-1, 1, 1] }], skins: [{ joints: [1] }], meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 2, WEIGHTS_0: 3 }, indices: 1 }] }] }));
    const corner = [...m.indices].map((v) => [m.positions[3 * v]!, m.positions[3 * v + 1]!]), [a, b, c] = corner as [number[], number[], number[]];
    expect((b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!)).toBe(1);
    expect(corner).toContainEqual([-1, 0]);
  });
  it('the order of the bones does not open a seam', () => {
    const bones = [0.1, 0.7, 0.2], at = [[3.3, 1.7, 0.9], [-2.1, 5.3, 0.4], [7.7, -1.9, 2.2]];
    const m = readModel('a.glb', more([
      { data: new Float32Array([1, 2, 3, 1, 2, 3, 1, 2, 3]), type: 'VEC3', componentType: 5126, count: 3 }, { data: new Uint8Array([0, 1, 2, 0, 2, 1, 0, 0, 1, 0, 2, 0]), type: 'VEC4', componentType: 5121, count: 3 },
      { data: new Float32Array([bones[0]!, bones[1]!, bones[2]!, 0, bones[2]!, bones[1]!, bones[0]!, 0, bones[1]!, bones[0]!, bones[2]!, 0]), type: 'VEC4', componentType: 5126, count: 3 },
    ], { scenes: [{ nodes: [0, 1, 2, 3] }], nodes: [{ mesh: 0, skin: 0 }, ...at.map((translation) => ({ translation }))], skins: [{ joints: [1, 2, 3] }], meshes: [{ primitives: [{ attributes: { POSITION: 2, JOINTS_0: 3, WEIGHTS_0: 4 }, indices: 1 }] }] }));
    expect([...m.positions.subarray(3, 6)]).toEqual([...m.positions.subarray(0, 3)]);
    expect([...m.positions.subarray(6, 9)]).toEqual([...m.positions.subarray(0, 3)]);
  });
  it('pieces that share one list of points take only their own', () => {
    const points = new Float32Array(3 * 2000);
    points.set(POINTS);
    const m = readModel('a.glb', more([{ data: points, type: 'VEC3', componentType: 5126, count: 2000 }], { meshes: [{ primitives: Array.from({ length: 18 }, () => ({ attributes: { POSITION: 2 }, indices: 1 })) }] }));
    expect([m.indices.length, m.positions.length]).toEqual([54, 162]);
  });
  it('a form that is on at rest', () => {
    const m = readModel('a.glb', more([{ data: new Float32Array([0, 0, 4, 0, 0, 0, 0, 0, 0]), type: 'VEC3', componentType: 5126, count: 3 }], { meshes: [{ weights: [0.5], primitives: [{ attributes: { POSITION: 0 }, targets: [{ POSITION: 2 }], indices: 1 }] }] }));
    expect([...m.positions]).toEqual([0, 0, 2, 1, 0, 0, 0, 1, 0]);
  });
  it('without a scene the nodes still count', () => {
    expect([...readModel('a.glb', triangle({ scenes: undefined, nodes: [{ children: [1], scale: [2, 2, 2] }, { mesh: 0, translation: [5, 0, 0] }] })).positions]).toEqual([10, 0, 0, 12, 0, 0, 10, 2, 0]);
  });
  it('moved and sized places in the picture, and the older kind of material', () => {
    const use = { index: 0, extensions: { KHR_texture_transform: { offset: [0.5, 0], scale: [1 / 4096, 1 / 4096] } } }, uv = { data: new Uint16Array([0, 0, 1024, 0, 0, 2048]), type: 'VEC2', componentType: 5123, count: 3 };
    for (const look of [{ pbrMetallicRoughness: { baseColorTexture: use } }, { extensions: { KHR_materials_pbrSpecularGlossiness: { diffuseTexture: use } } }]) {
      const m = readModel('a.glb', more([uv], { extensionsRequired: ['KHR_texture_transform'], materials: [look], meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 2 }, indices: 1, material: 0 }] }] }));
      expect([...m.uv!]).toEqual([0.5, 0, 0.75, 0, 0.5, 0.5]);
      expect(m.coloured).toBe(true);
    }
  });
  it('nodes that would multiply without end, and copies made by an extension, are refused', () => {
    const doubling = Array.from({ length: 24 }, (_, i) => ({ children: [i + 1, i + 1] }));
    expect(() => readModel('a.glb', triangle({ nodes: [...doubling, { mesh: 0 }] }))).toThrow(ModelFileError);
    expect(() => readModel('a.glb', triangle({ nodes: [{ mesh: 0, extensions: { EXT_mesh_gpu_instancing: {} } }] }))).toThrow(/copies/);
  });
});

describe('OBJ', () => {
  it('lines that go on, comments and indents', () => {
    const m = readModel('a.obj', text('  v 0 0 0 # one two three\n\tv 1 0 0\nv 1 1 0\nv 0 1 0\nusemtl skin\nf 1 2 3\\\n 4 # a face\n'));
    expect([...m.indices]).toEqual([0, 1, 2, 0, 2, 3]);
    expect(m).toMatchObject({ coloured: false, coloursElsewhere: true });
  });
  it('a comment or a name that ends in a backslash does not take the next line with it', () => {
    const m = readModel('a.obj', text('# from C:\\models\\\r\nv 0 0 0\r\nv 1 0 0\r\nv 1 1 0\r\ng a\\\r\nf 1 \\\r\n2 \\\r\n3\r\n'));
    expect([m.positions.length, [...m.indices]]).toEqual([9, [0, 1, 2]]);
  });
  it('a face with a notch does not fold over itself, from any first corner and either side', () => {
    const u = [[0, 0], [30, 0], [30, 30], [20, 30], [20, 10], [10, 10], [10, 30], [0, 30]];
    for (const back of [false, true]) for (let first = 0; first < 8; first++) {
      const order = u.map((_, i) => ((first + i) % 8) + 1), m = readModel('a.obj', text(`${u.map(([x, y]) => `v 5 ${x} ${y}`).join('\n')}\nf ${(back ? order.reverse() : order).join(' ')}`));
      let area = 0, all = 0;
      for (let t = 0; t < m.indices.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => u[m.indices[t + k]!]!) as [number[], number[], number[]], s = ((b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!)) / 2;
        area += s;
        all += Math.abs(s);
      }
      expect([area, all]).toEqual([back ? -700 : 700, 700]);
    }
  });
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
    expect(readModel('a.stl', text(words.toUpperCase())).indices).toHaveLength(3);
    expect(() => readModel('a.stl', text('solid nothing'))).toThrow(ModelFileError);
    // A few bytes more at the end do no harm; another number of triangles than the file says does.
    const file = writeBinaryStl([body], 'solid but with numbers');
    expect(readModel('a.stl', Uint8Array.from([...file, 0, 0])).indices).toHaveLength(3);
    expect(() => readModel('a.stl', Uint8Array.from([...file, ...file.subarray(84)]))).toThrow(ModelFileError);
    expect(() => readModel('a.stl', file.subarray(0, 120))).toThrow(ModelFileError);
  });
});

describe('a file that is only partly there opens with what it has, and says what is missing', () => {
  const facet = (z: number, points = 3): string => `facet normal 0 0 1\nouter loop\n${[`vertex 0 0 ${z}`, `vertex 1 0 ${z}`, `vertex 0 1 ${z}`].slice(0, points).join('\n')}\n`, end = 'endloop\nendfacet\n';
  const stl = (words: string) => readModel('a.stl', text(words));
  it('an STL in words that stops too early', () => {
    const whole = stl(`solid a\n${facet(0)}${end}${facet(1)}${end}endsolid a\n`);
    expect([whole.indices.length, whole.leftOut]).toEqual([6, undefined]);
    for (const cut of [`solid a\n${facet(0)}${end}`, `solid a\n${facet(0)}${end}${facet(1, 2)}`, `solid a\n${facet(0)}${end}facet normal 0 0 1\nouter loop\nvertex 0 0 1\nvertex 1 0`]) {
      const m = stl(cut);
      expect([...m.positions], cut).toEqual([...POINTS]);
      expect(m.leftOut, cut).toEqual(['This file stops too early, so some of its shape may be missing.']);
    }
  });
  it('a triangle that lost a point does not take points of the next one', () => {
    const m = stl(`solid a\n${facet(0, 2)}${end}${facet(5)}${end}${facet(6, 1)}${end}endsolid`);
    expect([...m.positions]).toEqual([0, 0, 5, 1, 0, 5, 0, 1, 5]);
    expect(m.leftOut).toEqual(['2 triangles in this file are damaged. They are left out, so the shape may have holes.']);
    expect(() => stl(`solid a\n${facet(0, 2)}${end}endsolid`)).toThrow(ModelFileError);
  });
  it('a face of an OBJ with too few corners, and curved surfaces', () => {
    const points = 'v 0 0 0\nv 1 0 0\nv 0 1 0\n';
    expect(readModel('a.obj', text(`${points}f 1 2 3\nl 1 2\n`)).leftOut).toBeUndefined();
    const m = readModel('a.obj', text(`${points}f 1 2 3\nf 1 2\n`));
    expect([m.indices.length, m.leftOut]).toEqual([3, ['1 triangle in this file is damaged. It is left out, so the shape may have holes.']]);
    expect(readModel('a.obj', text(`${points}f 1 2 3\ncstype bezier\nsurf 0 1 0 1 1 2 3\nend\n`)).leftOut).toEqual(['Curved surfaces in this file cannot be read and are left out. Save it as triangles to get them too.']);
  });
  it('a GLB whose list of triangles ends in the middle of one', () => {
    const numbers = (count: number) => [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }, { bufferView: 1, componentType: 5123, count, type: 'SCALAR' }];
    const bin = Uint8Array.from([...bytesOf(POINTS), ...bytesOf(new Uint16Array([0, 1, 2, 0, 1]))]);
    const m = readModel('a.glb', glb({ scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }], bufferViews: [{ buffer: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 10 }], accessors: numbers(5) }, bin));
    expect([m.indices.length, m.leftOut]).toEqual([3, ['1 triangle in this file is damaged. It is left out, so the shape may have holes.']]);
    expect(readModel('a.glb', triangle()).leftOut).toBeUndefined();
  });
});

describe('the pictures of a GLB', () => {
  const textured = (sampler: object | undefined, image: object) => readModel('a.glb', triangle({
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }], textures: [{ source: 0, ...(sampler && { sampler: 0 }) }], images: [image], ...(sampler && { samplers: [sampler] }),
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 0 }, indices: 1, material: 0 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }, { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' }],
  }));
  it('what the picture does past its edges', () => {
    expect(textured({ wrapS: 33071, wrapT: 33648 }, {}).materials[0]!.edges).toEqual(['clamp', 'mirror']);
    expect(textured({ wrapS: 33071 }, {}).materials[0]!.edges).toEqual(['clamp', 'repeat']);
    // The usual way is not told, so that nothing changes for it.
    for (const s of [undefined, {}, { wrapS: 10497, wrapT: 10497 }]) expect(textured(s, {}).materials[0]).not.toHaveProperty('edges');
  });
  it('one that is written into the file as text', () => {
    const { mime, bytes } = textured(undefined, { uri: 'data:image/jpeg;base64,/9j/AP8=' }).pictures[0]!;
    expect([mime, ...bytes]).toEqual(['image/jpeg', 0xff, 0xd8, 0xff, 0, 0xff]);
    // One in another file, or broken text: none, and the shape is still there.
    for (const uri of ['skin.png', 'data:image/png;base64,***']) expect(textured(undefined, { uri }).pictures[0]!.bytes).toHaveLength(0);
  });
});

it('a long name is not cut in the middle of a sign, and stays the same when it is short', () => {
  expect(safeFileName(`${'a'.repeat(99)}\u{1F600}b`, '.stl')).toBe(`${'a'.repeat(99)}.stl`);
  expect(safeFileName(`${'a'.repeat(98)}\u{1F600}b`, '.stl')).toBe(`${'a'.repeat(98)}\u{1F600}.stl`);
  expect(safeFileName('Café 😀/Größe', '.3mf')).toBe('Café 😀_Größe.3mf');
});

it('knows files by their ending', () => {
  expect([modelFormat('x.Glb'), modelFormat('my.figure.obj'), modelFormat('a.3mf'), modelFormat('stl')]).toEqual(['glb', 'obj', null, null]);
});

describe('numbers in a GLB that say where something is', () => {
  const [POINT, CORNER] = [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }, { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' }];
  const views = (first: object): object => ({ bufferViews: [{ buffer: 0, byteLength: 36, ...first }, { buffer: 0, byteOffset: 36, byteLength: 6 }] });
  /** The most that is asked for at once while a file is read, in numbers. */
  const most = (work: () => unknown): number => {
    let n = 0;
    const { Float32Array: F, Uint32Array: U } = globalThis, seen = <T extends object>(T: T): T => new Proxy(T, { construct: (t, a: unknown[]) => { if (typeof a[0] === 'number') { n = Math.max(n, a[0]); if (a[0] > 1e6) throw new RangeError('too much'); } return Reflect.construct(t as never, a) as object; } });
    Object.assign(globalThis, { Float32Array: seen(F), Uint32Array: seen(U) });
    try { work(); } catch { /* It may be refused. */ } finally { Object.assign(globalThis, { Float32Array: F, Uint32Array: U }); }
    return n;
  };
  it('a small file cannot ask for gigabytes', () => {
    const steps = [{ byteStride: -12 }, { byteStride: 1e-9 }, { byteStride: 0.5 }, { byteStride: 4 }];
    for (const step of steps) {
      const file = triangle({ ...views(step), accessors: [{ ...POINT, count: 300_000_000 }, CORNER] });
      expect(file.length).toBeLessThan(900);
      expect(most(() => readModel('a.glb', file)), JSON.stringify(step)).toBeLessThan(1000);
      expect(() => readModel('a.glb', file)).toThrow(ModelFileError);
    }
  });
  it('places and counts have to be whole numbers from 0 on', () => {
    const wrong: object[] = [
      ...[-1, 1.5, '3', null, 1e300].map((count) => ({ accessors: [{ ...POINT, count }, CORNER] })),
      ...[-4, 0.5, '0', 1e300].map((byteOffset) => ({ accessors: [{ ...POINT, byteOffset }, CORNER] })),
      ...[-4, 0.5, '0'].map((byteOffset) => views({ byteOffset })), ...[-36, 35.5, '36', null].map((byteLength) => views({ byteLength })),
    ];
    for (const more of wrong) expect(() => readModel('a.glb', triangle(more)), JSON.stringify(more)).toThrow(ModelFileError);
    // One that is 0 says nothing, as before.
    expect(readModel('a.glb', triangle(views({ byteStride: 0 }))).indices).toHaveLength(3);
  });
});

describe('colors in a binary STL', () => {
  /** One triangle for each value, beside one another. `head`: what the file begins with. */
  const stl = (values: number[], head: number[] = []): Uint8Array => {
    const out = new Uint8Array(84 + 50 * values.length), v = new DataView(out.buffer);
    out.set(head);
    v.setUint32(80, values.length, true);
    values.forEach((value, i) => { [i, 0, 0, i + 1, 0, 0, i, 1, 0].forEach((n, k) => v.setFloat32(84 + 50 * i + 12 + 4 * k, n, true)); v.setUint16(84 + 50 * i + 48, value, true); });
    return out;
  };
  const colors = (m: ReturnType<typeof readModel>): number[][] => [...m.material].map((n) => m.materials[n]!.colour.map((c) => Math.round(100 * c) / 100));
  it('as VisCAM and SolidView write them: blue in the lowest places, and a sign that they count', () => {
    const m = readModel('a.stl', stl([0xfc00, 0x8000 | (31 << 5), 0x801f, 0xfc00]));
    expect(m.coloured).toBe(true);
    expect(colors(m)).toEqual([[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 0]]);
    expect(m.materials.length).toBeLessThanOrEqual(4);
    // In linear light, as all colors of a model are.
    expect(readModel('a.stl', stl([0x8000 | (16 << 10)])).materials.at(-1)!.colour[0]).toBeCloseTo(((16 / 31 + 0.055) / 1.055) ** 2.4, 5);
  });
  it('as Magics writes them: red in the lowest places, and one color for the rest', () => {
    const head = [...text('Made here COLOR='), 0, 0, 255, 255], m = readModel('a.stl', stl([31, 0xffff, 31 << 10], head));
    expect(m.coloured).toBe(true);
    expect(colors(m)).toEqual([[1, 0, 0], [0, 0, 1], [0, 0, 1]]);
    // With nothing behind any triangle all have the one color, and are not black.
    expect(colors(readModel('a.stl', stl([0, 0], head)))).toEqual([[0, 0, 1], [0, 0, 1]]);
  });
  it('a triangle without one stays plain, and a file without any is as before', () => {
    expect(colors(readModel('a.stl', stl([0xfc00, 0])))).toEqual([[1, 0, 0], [0.6, 0.6, 0.6]]);
    const plain = readModel('a.stl', stl([0, 0]));
    expect(plain).toMatchObject({ coloured: false, materials: [{ colour: [1, 1, 1] }] });
    expect(plain.leftOut).toBeUndefined();
  });
  it('numbers there that are no colors are not taken for them', () => {
    for (const values of [[1, 2, 3], [0xfc00, 7], [0x7c00]]) expect(readModel('a.stl', stl(values)).coloured, String(values)).toBe(false);
    // Only where some look like colors it is said.
    expect(readModel('a.stl', stl([1, 2, 3])).leftOut).toBeUndefined();
    expect(readModel('a.stl', stl([0xfc00, 7])).leftOut).toEqual([expect.stringContaining('opens without them')]);
  });
});
