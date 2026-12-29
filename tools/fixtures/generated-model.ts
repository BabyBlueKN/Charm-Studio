/** A model as a picture to 3D service gives it (W-74): GLB, y up, two units tall, its colors never quite even, and a small hole in it. Made from an OBJ with a color at each point. */
export function asGenerated(obj: string, holeTriangles = 12): Buffer {
  const at: number[] = [], colors: number[] = [], faces: number[] = [];
  for (const line of obj.split('\n')) {
    const [kind, ...n] = line.split(' '), v = n.map(Number);
    if (kind === 'v') { at.push(...v.slice(0, 3)); colors.push(...v.slice(3, 6)); } else if (kind === 'f') faces.push(...v.map((i) => i - 1));
  }
  const count = at.length / 3, ys = at.filter((_, i) => i % 3 === 1), low = ys.reduce((a, b) => Math.min(a, b)), high = ys.reduce((a, b) => Math.max(a, b)), scale = 2 / (high - low);
  const positions = Float32Array.from(at, (v, i) => (i % 3 === 1 ? (v - low) * scale - 1 : v * scale));
  // Uneven by up to 6 of 255, always the same.
  const paint = Float32Array.from(colors, (c, i) => Math.min(1, Math.max(0, c + (((i * 7919) % 13) - 6) / 255)));
  const indices = Uint32Array.from(faces.slice(3 * holeTriangles)), parts = [positions, paint, indices].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)), views: object[] = [];
  let from = 0;
  for (const p of parts) { views.push({ buffer: 0, byteOffset: from, byteLength: p.length }); from += p.length; }
  const json = JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0, COLOR_0: 1 }, indices: 2 }] }], buffers: [{ byteLength: from }], bufferViews: views,
    accessors: [{ bufferView: 0, componentType: 5126, count, type: 'VEC3' }, { bufferView: 1, componentType: 5126, count, type: 'VEC3' }, { bufferView: 2, componentType: 5125, count: indices.length, type: 'SCALAR' }],
  }), text = Buffer.from(json.padEnd(4 * Math.ceil(json.length / 4))), head = Buffer.alloc(20), mid = Buffer.alloc(8);
  [0x46546c67, 2, 28 + text.length + from, text.length, 0x4e4f534a].forEach((x, i) => head.writeUInt32LE(x, 4 * i));
  [from, 0x004e4942].forEach((x, i) => mid.writeUInt32LE(x, 4 * i));
  return Buffer.concat([head, text, mid, ...parts]);
}
