import { expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { colourParts } from '../src/index';

// Revolved profiles, one colour per strip. The underside of the projecting hem starts at the arm radius.
function figure(band: number, above = 3, offset = 22, cleanup = 18, skin = 1, bleed = false, profile?: [number, number, number][]) {
  const positions: number[] = [], indices: number[] = [], paint: number[] = [];
  function turn(x: number, profile: [number, number, number][]) {
    const n = 32;
    for (const [i, [z, radius, colour]] of profile.entries()) {
      const base = positions.length / 3;
      for (let j = 0; j < n; j++) {
        const a = (2 * Math.PI * j) / n;
        positions.push(x + radius * Math.cos(a), radius * Math.sin(a), z);
        if (!i) continue;
        const u = base + j, v = base + (j + 1) % n;
        indices.push(u - n, v - n, u, u, v - n, v);
        paint.push(colour, colour);
      }
    }
  }
  turn(0, [[0, 36, 0], [60, 36, 0], [95, 12, 0], [120, 17, 1], [150, 18, 2]]);
  turn(offset, profile ?? [[54, 4, skin], [72, 4, skin], [78, 4, skin], [78, 6, bleed ? skin : band], [81, 6, band], [83, 9, above], [95, 9, above], [99, 6, above]]);
  const mesh = { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
  const parts = colourParts(mesh, Uint8Array.from(paint), D.manyColours, undefined, undefined, undefined, cleanup);
  const at = (strip: number) => parts.find((p) => p.triangles[(4 + strip) * 64]);
  return { parts, at };
}

it('keeps the whole contrasting ring with a plain sleeve, including the underside', () => {
  const { parts, at } = figure(4);
  expect(parts.indexOf(at(2)!)).toBe(parts.indexOf(at(4)!));
  expect(at(3) === at(4)).toBe(true);
  expect(at(1) === at(4)).toBe(false);
});

it('retains the previous plan under cleanup 17', () => {
  const { at } = figure(4, 3, 22, 17);
  expect(at(2) === at(4)).toBe(false);
  expect(at(1)?.openings).toBeUndefined();
});

it('recognises a plain sleeve with a matching ring and no extra part', () => {
  const { at, parts } = figure(3);
  expect(at(1)?.openings).toBe(1);
  expect(at(2) === at(4)).toBe(true);
  expect(parts).toHaveLength(5);
});

it.each([
  ['bracelet between two areas of skin', 4, 1, 22],
  ['bare shoulder', 1, 1, 22],
  ['central collar', 4, 3, 0],
  ['glove below skin', 4, 3, 22],
] as const)('does not mark a %s as a cuff', (what, band, above, offset) => {
  const { parts } = figure(band, above, offset, 18, what.startsWith('glove') ? 5 : 1);
  expect(parts.some((p) => p.openings)).toBe(false);
});

it('follows the recessed edge when skin paint runs across the underside', () => {
  const old = figure(3, 3, 22, 17, 1, true);
  expect(old.at(2) === old.at(1)).toBe(true);
  const { at } = figure(3, 3, 22, 18, 1, true);
  expect(at(2) === at(4)).toBe(true);
  expect(at(1) === at(4)).toBe(false);
});

it('looks past the deep puff crease for the narrower edge of a skin-painted band', () => {
  const profile: [number, number, number][] = [
    [54, 4, 1], [76, 4, 1], [77, 4, 1], [78, 4, 1], [78.5, 4.5, 1],
    [79, 4.5, 1], [79.5, 4.5, 1], [80, 4.5, 1], [80, 6, 3], [81, 7, 3], [95, 9, 3],
  ];
  const { at } = figure(3, 3, 22, 18, 1, false, profile);
  expect(at(3) === at(8)).toBe(true);
  expect(at(2) === at(8)).toBe(false);
});
