/** The cutter's sloping wall was made quicker (2026-12-24); its faces must stay the ones it had before. */
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { cookieShape, silhouetteCutter, type Region } from '../src/index';
import { defaultCutterSettings } from '@charm-studio/document';

const wavy = (r: number, n: number, waves: number, deep: number): Region[] => [{
  outer: Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n, d = r * (1 + deep * Math.sin(waves * a)); return [d * Math.cos(a), d * Math.sin(a)] as [number, number]; }),
  holes: [],
}];

/** Number of faces and a short name of them all, in their order, to a millionth of a millimetre; made with the code of before. */
const before: [string, Region[], number, string][] = [
  ['star', cookieShape('star', 60, 58), 1008, '3b1d675650ab13bb'],
  ['heart', cookieShape('heart', 60, 58), 4170, '2c5804410451e014'],
  ['round bays', wavy(28, 240, 5, 0.25), 7219, '190d06f9780a2538'],
  ['narrow bays', wavy(26, 420, 9, 0.3), 36008, 'd19a8567670104ae'],
  ['few points', wavy(30, 23, 4, 0.35), 1066, '302358e9685e8cfb'],
];

it.each(before)('a cutter around a %s has the faces it had before', (_, outline, count, name) => {
  const { solids } = silhouetteCutter(outline, defaultCutterSettings()), faces = solids.flatMap((s) => s.faces);
  const text = JSON.stringify(faces, (_k, v: unknown) => (typeof v === 'number' ? Math.round(v * 1e6) + 0 : v));
  expect([faces.length, createHash('sha256').update(text).digest('hex').slice(0, 16)]).toEqual([count, name]);
});
