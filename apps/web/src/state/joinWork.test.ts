import { beforeAll, expect, test } from 'vitest';
import { packed, triangles, type MeshNode } from '@charm-studio/document';
import { loadEngine, type Engine } from '@charm-studio/mesh';
import { box } from '../../../../packages/mesh/test/shapes';
import { joinWork, roomWork, type JoinPart } from './joinWork';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const at = (x: number, mirror = 1): number[] => [mirror, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
const model = (more: object = {}): JoinPart => { const b = box(20, 20, 20); return { name: 'Figure', hole: false, at: null, skin: { positions: packed(b.positions), indices: packed(b.indices) }, painted: { color: '#ffffff', filamentId: 'w', ...more } }; };
const other = (m: number[], size = 10): JoinPart => ({ name: 'Peg', hole: false, at: m, skin: box(size, 5, 5, 0, 5, 5), painted: { color: '#0000ff', filamentId: 'b' } });
const volume = (r: object): number => { const { positions: p, indices: x } = triangles(r as MeshNode); let v = 0; for (let t = 0; t < x.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => p.subarray(3 * x[t + k]!, 3 * x[t + k]! + 3)) as [Float32Array, Float32Array, Float32Array]; v += (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) - a[1]! * (b[0]! * c[2]! - b[2]! * c[0]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) / 6; } return v; };

test('the parts are joined where they stand, a mirrored one too, and each keeps its color and filament', () => {
  for (const [m, more] of [[at(15), 125], [at(25, -1), 125], [at(18), 200]] as const) {
    const r = joinWork(engine, [model(), other(m)], 'join', null);
    expect(volume(r)).toBeCloseTo(8000 + more, 2);
    expect(r).toMatchObject({ paint: { colours: [{ filamentId: 'w' }, { filamentId: 'b' }] } });
  }
});
test('when nothing of the skin of the model is left, what is left keeps the color and filament of the other part', () => {
  const r = joinWork(engine, [model(), other(at(5))], 'keep', null);
  expect(volume(r)).toBeCloseTo(250, 2);
  expect(r).toMatchObject({ colour: { hex: '#0000ff', filamentId: 'b' } });
  expect(r).not.toHaveProperty('paint');
});
test('what the user can put right is said in words', () => {
  expect(joinWork(engine, [model(), other(at(500))], 'keep', null)).toHaveProperty('why');
});
test('room for another part: that one gives none of its color, and a painted model keeps each of its own', () => {
  const plain = roomWork(engine, [model(), other(at(15))], null);
  expect(plain).toMatchObject({ gap: { rimMm: 0.15 }, why: null });
  expect(plain).not.toHaveProperty('paint');
  expect(plain).not.toHaveProperty('colour');
  // A bar of 5 by 5 mm, 5 mm deep into it, and its gap.
  expect(volume(plain)).toBeLessThan(8000 - 125);
  expect(volume(plain)).toBeGreaterThan(8000 - 125 - 30);
  const faces = triangles(model().skin as MeshNode).indices.length / 3, painted = roomWork(engine, [model({ paint: { of: '0'.repeat(faces - 2) + '11', colours: [{ hex: '#ffffff', filamentId: 'w' }, { hex: '#ff0000', filamentId: 'r' }] } }), other(at(15))], null);
  expect(painted).toMatchObject({ paint: { colours: expect.arrayContaining([expect.objectContaining({ filamentId: 'w' }), expect.objectContaining({ filamentId: 'r' })]) } });
  expect((painted as { paint: { colours: unknown[] } }).paint.colours).toHaveLength(2);
  expect(roomWork(engine, [model(), other(at(500))], null)).toMatchObject({ refused: true, why: expect.stringContaining('nothing to cut out') });
});
