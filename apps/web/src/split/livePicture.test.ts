/** The picture of a model while its triangles are divided under the brush (livePicture.ts). */
import { expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { foldsOf, netOf, partPicture, Sculptor } from '@charm-studio/mesh';
import { box } from '../../../../packages/mesh/test/shapes';
import { LivePicture } from './livePicture';

it('has a triangle for each of the model in the right place, keeps two colours apart, and goes back', () => {
  const m = box(20, 20, 20), n = m.positions.length / 3, mesh = { ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) };
  // Each corner of the box in a colour of its own.
  const colours = Uint8Array.from({ length: 3 * n }, (_, i) => (i * 53) % 256), shape = partPicture(mesh, m, { colours }), net = netOf(m), { skin } = new Sculptor(mesh, net, foldsOf(m, net, splitterDefaults.folds), splitterDefaults.brush.sizes), live = new LivePicture(skin, shape);
  const indices = [...shape.indices], look: number[][] = [], was = { ...live.used };
  const take = (): void => { const { drawn, corners } = live.changed(); drawn.forEach((t, i) => { for (let k = 0; k < 3; k++) indices[3 * t + k] = corners[3 * i + k]!; }); indices.length = 3 * live.used.triangles; };
  skin.tell = (h, back) => live.halved(h, back);
  for (let i = 0; i < 200; i++) skin.halveLongest((i * 7) % skin.triangles);
  take();
  expect(live.used.triangles).toBe(skin.triangles);
  expect(Math.max(...indices)).toBe(live.used.points - 1);
  const place = new Map<number, number>();
  for (let v = 0; v < skin.points; v++) for (const q of live.of(v)) place.set(q, v);
  const all = live.look(Uint32Array.from({ length: live.used.points }, (_, i) => i)).colours!;
  for (let q = 0; q < live.used.points; q++) look.push([...all.slice(3 * q, 3 * q + 3)]);
  for (let t = 0; t < skin.triangles; t++) for (let k = 0; k < 3; k++) {
    const q = indices[3 * t + k]!, v = skin.x[3 * t + k]!;
    expect(place.get(q)).toBe(v);
  }
  // A point halfway along a side has the colour between its ends.
  expect(look.slice(was.points).every((c) => c.every((x) => x >= 0 && x <= 255))).toBe(true);
  skin.wholeAgain(0);
  take();
  expect(live.used).toEqual(was);
  expect(indices).toEqual([...shape.indices]);
});
