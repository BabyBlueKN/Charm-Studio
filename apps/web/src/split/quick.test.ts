/** The quick preview of a plan: only what changed is made again, where the pieces go, and what stands in the view while the plan is cut. */
import { expect, it, vi } from 'vitest';
import { connect, packChoice, type Vec3 } from '@charm-studio/mesh';
import { sphere } from '../../../../packages/mesh/test/shapes';
import { BODY, quickPieces } from './quickPieces';

vi.mock('../state/app', () => ({ toast: () => undefined }));
vi.stubGlobal('window', { setTimeout, clearTimeout });
const { placed, quickItems, quickShown } = await import('./quick');
const { makeProject, partsToPrint, sheetInput, useModel } = await import('./model');

const ball = connect(sphere(20, 40)), n = ball.indices.length / 3, mesh = { ...ball, source: Int32Array.from({ length: n }, (_, t) => t) };
const high = (t: number): number => [0, 1, 2].reduce((s, k) => s + ball.positions[3 * ball.indices[3 * t + k]! + 2]! / 3, 0);
const pick = (of: (z: number) => boolean): string => packChoice(mesh, Uint8Array.from({ length: n }, (_, t) => (of(high(t)) ? 1 : 0)));
const hat = pick((z) => z > 12), foot = pick((z) => z < -12), wide = pick((z) => z > 8);

it('makes every piece the first time, then only those a correction touched', () => {
  const first = quickPieces(mesh, [hat, foot], ['a', 'b'], null);
  expect(first.pieces.map((p) => p.id).sort()).toEqual(['a', 'b', BODY]);
  const next = quickPieces(mesh, [wide, foot], ['a', 'b'], first.held);
  expect(next.pieces.map((p) => p.id).sort()).toEqual(['a', BODY]);
  expect(next.ids.sort()).toEqual(['a', 'b', BODY]);
  expect(quickPieces(mesh, [wide, foot], ['a', 'b'], next.held).pieces).toEqual([]);
});
it('knows a part by its id: at another place in the plan it is the same, and one left out is on the body', () => {
  const first = quickPieces(mesh, [hat, foot], ['a', 'b'], null), turned = quickPieces(mesh, [foot, hat], ['b', 'a'], first.held);
  expect(turned.pieces).toEqual([]);
  const less = quickPieces(mesh, ['', hat], ['b', 'a'], turned.held);
  expect(less.pieces.map((p) => p.id)).toEqual([BODY]);
  expect(less.ids.sort()).toEqual(['a', BODY]);
});

const shape = { positions: new Float32Array(), normals: new Float32Array(), indices: new Uint32Array(), cut: { positions: new Float32Array(), indices: new Uint32Array() } };
const data = (key: string, min: Vec3, max: Vec3, out: Vec3 | null) => ({ key, volumeMm3: 1, min, max, picture: shape, out, open: 0 });
it('moves each piece the way it comes off and leaves the body', () => {
  const [body, up, side] = placed([data(BODY, [-10, -10, 0], [10, 10, 20], null), data('a', [-5, -5, 18], [5, 5, 26], [0, 0, 1]), data('b', [9, -2, 8], [15, 2, 12], null)]);
  expect(body!.way).toEqual([0, 0, 0]);
  expect(up!.way[2]).toBeGreaterThan(4);
  expect(side!.way[0]).toBeGreaterThan(4);
});
it('puts the exact parts in the place of a piece once they are ready, and gives nothing of it away', async () => {
  const s = useModel.getState(), piece = (id: string) => ({ id, shape, volumeMm3: 1, min: [0, 0, 0] as Vec3, max: [1, 1, 1] as Vec3, way: [0, 0, id === 'a' ? 5 : 0] as Vec3 }), part = (key: string) => ({ key, shape, volumeMm3: 1, min: [0, 0, 0] as Vec3, max: [1, 1, 1] as Vec3, way: [9, 9, 9] as Vec3, number: 1 });
  const quick = { part: '0', pieces: [piece(BODY), piece('a'), piece('b')], byPart: false, order: ['a', 'b'] };
  useModel.setState({ quick, splitting: 'on', cutSoFar: { ready: { a: ['0.1'] }, of: 2 }, now: { parts: [part('0.1.2'), part('0.3')], cuts: [] } });
  const shown = quickShown(useModel.getState()), items = quickItems(useModel.getState(), shown!);
  expect(items.map((i) => i.id)).toEqual([`quick ${BODY}`, '0.1.2', 'quick b']);
  expect(items[1]!.way).toEqual([0, 0, 5]);
  await expect(partsToPrint({} as never)).rejects.toThrow('quick preview');
  await expect(sheetInput()).rejects.toThrow('quick preview');
  expect(await makeProject({} as never)).toBeNull();
  useModel.setState(s, true);
  expect(quickShown(useModel.getState())).toBeNull();
});
